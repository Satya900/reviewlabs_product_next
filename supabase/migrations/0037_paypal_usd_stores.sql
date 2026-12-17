-- USD stores paid through PayPal. Buyers pay the creator's own PayPal account
-- directly (the order names the creator as payee), so Reviewlabs never holds
-- the money: no payouts, and nothing owed in the balance.
--
-- Each creator sells in one currency, profiles.store_currency. Existing
-- creators stay INR on Razorpay; new ones get the currency signup passes
-- (DEFAULT_STORE_CURRENCY). The *_paise columns hold minor units of the row's
-- currency: paise for INR, cents for USD.

-- ---------------------------------------------------------------- profiles
alter table public.profiles
  add column store_currency      text not null default 'INR' check (store_currency in ('INR', 'USD')),
  -- From "Log in with PayPal": the account's PayPal ID (payer_id), which is
  -- its merchant ID, and its verified email. Written by the server only.
  add column paypal_merchant_id  text unique check (paypal_merchant_id ~ '^[0-9A-Z]{13}$'),
  add column paypal_email        text,
  add column paypal_connected_at timestamptz;
-- profiles updates by creators are column-granted (0012); these columns are not.

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, name, trial_ends_at, store_currency)
  values (new.id, new.email, nullif(trim(new.raw_user_meta_data ->> 'name'), ''), now() + interval '7 days',
          case when new.raw_user_meta_data ->> 'store_currency' = 'USD' then 'USD' else 'INR' end)
  on conflict (id) do nothing;
  return new;
end $$;

-- ---------------------------------------------------------------- pages and orders
alter table public.payment_pages drop constraint if exists payment_pages_currency_check;
alter table public.payment_pages add constraint payment_pages_currency_check check (currency in ('INR', 'USD'));

-- A page always sells in its creator's currency, whatever the client sends.
create or replace function public.set_page_currency()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  select store_currency into new.currency from public.profiles where id = new.creator_id;
  return new;
end $$;

create trigger payment_pages_currency
  before insert or update of currency on public.payment_pages
  for each row execute function public.set_page_currency();

alter table public.orders
  add column provider         text not null default 'razorpay' check (provider in ('razorpay', 'paypal')),
  add column paypal_order_id  text unique,
  add column paypal_capture_id text;
alter table public.orders add constraint orders_currency_check check (currency in ('INR', 'USD'));

alter table public.payments alter column razorpay_payment_id drop not null;
alter table public.payments
  add column paypal_capture_id text unique,
  add constraint payments_provider_id check (num_nonnulls(razorpay_payment_id, paypal_capture_id) = 1);

alter table public.refunds alter column razorpay_refund_id drop not null;
alter table public.refunds alter column razorpay_payment_id drop not null;
alter table public.refunds
  add column paypal_refund_id text unique,
  add constraint refunds_provider_id check (num_nonnulls(razorpay_refund_id, paypal_refund_id) = 1);

-- ---------------------------------------------------------------- ledger
-- direct_settlement: money a buyer paid straight into the creator's PayPal.
-- It cancels the sale (net of PayPal's fee) so the balance only ever holds
-- money Reviewlabs actually owes.
alter table public.ledger_entries drop constraint ledger_entries_entry_type_check;
alter table public.ledger_entries add constraint ledger_entries_entry_type_check
  check (entry_type in ('sale', 'gateway_fee', 'platform_fee', 'refund', 'subscription_fee', 'payout', 'payout_reversal', 'adjustment', 'direct_settlement'));

create or replace view public.creator_balances with (security_invoker = true) as
select
  p.id as creator_id,
  coalesce(sum(l.amount_paise), 0)::bigint as balance_paise,
  coalesce(sum(l.amount_paise) filter (where l.entry_type = 'sale'), 0)::bigint as gross_sales_paise,
  coalesce(-sum(l.amount_paise) filter (where l.entry_type in ('payout', 'payout_reversal')), 0)::bigint as paid_out_paise,
  coalesce(sum(l.amount_paise) filter (
    where not (l.entry_type in ('sale', 'gateway_fee', 'platform_fee', 'direct_settlement') and l.created_at > now() - interval '24 hours')
  ), 0)::bigint as available_paise
from public.profiles p
left join public.ledger_entries l on l.creator_id = p.id
group by p.id;

-- ---------------------------------------------------------------- functions
-- Records a completed PayPal capture. Same guarantees as mark_order_paid:
-- idempotent, refuses a wrong amount or currency, issues the download grant once.
create or replace function public.mark_paypal_order_paid(
  p_paypal_order_id   text,
  p_capture_id        text,
  p_amount_minor      integer,
  p_currency          text,
  p_fee_minor         integer,
  p_raw               jsonb,
  p_grant_ttl         interval,
  p_max_downloads     integer
)
returns table (order_id uuid, newly_paid boolean)
language plpgsql security definer set search_path = public, extensions as $$
#variable_conflict use_column
declare
  o public.orders%rowtype;
  was_paid boolean;
  fee integer := greatest(coalesce(p_fee_minor, 0), 0);
begin
  select * into o from public.orders where paypal_order_id = p_paypal_order_id for update;
  if not found then
    return;
  end if;
  if p_amount_minor <> o.amount_paise or p_currency <> o.currency then
    raise exception 'amount mismatch for order %: expected % %, got % %', o.id, o.amount_paise, o.currency, p_amount_minor, p_currency;
  end if;

  insert into public.payments (order_id, paypal_capture_id, status, method, amount_paise, fee_paise, raw)
  values (o.id, p_capture_id, 'captured', 'paypal', p_amount_minor, fee, coalesce(p_raw, '{}'::jsonb))
  on conflict (paypal_capture_id) do update
    set status = 'captured',
        fee_paise = greatest(public.payments.fee_paise, excluded.fee_paise),
        raw = excluded.raw;

  was_paid := o.status in ('paid', 'refunded', 'partially_refunded');

  if not was_paid then
    update public.orders
       set status = 'paid', paid_at = now(), paypal_capture_id = p_capture_id
     where id = o.id;

    insert into public.download_grants (order_id, token, expires_at, max_downloads)
    values (o.id, encode(gen_random_bytes(24), 'hex'),
            case when p_grant_ttl is null then null else now() + p_grant_ttl end,
            p_max_downloads)
    on conflict on constraint download_grants_order_id_key do nothing;

    if o.coupon_id is not null then
      update public.coupons set used_count = used_count + 1 where id = o.coupon_id;
    end if;
  end if;

  insert into public.ledger_entries (creator_id, order_id, entry_type, amount_paise, description, idempotency_key)
  values (o.creator_id, o.id, 'sale', o.amount_paise,
          o.page_title
            || case when o.offer_title is not null then ' + ' || o.offer_title else '' end
            || case when o.coupon_code is not null then ' (coupon ' || o.coupon_code || ')' else '' end,
          'sale:' || p_capture_id)
  on conflict (idempotency_key) do nothing;

  -- PayPal takes its fee in the creator's account; recorded for their reports.
  if fee > 0 then
    insert into public.ledger_entries (creator_id, order_id, entry_type, amount_paise, description, idempotency_key)
    values (o.creator_id, o.id, 'gateway_fee', -fee, 'PayPal fee', 'gateway:' || p_capture_id)
    on conflict (idempotency_key) do nothing;
  end if;

  insert into public.ledger_entries (creator_id, order_id, entry_type, amount_paise, description, idempotency_key)
  values (o.creator_id, o.id, 'direct_settlement', -(o.amount_paise - fee), 'Paid to your PayPal', 'direct:' || p_capture_id)
  on conflict (idempotency_key) do nothing;

  return query select o.id, not was_paid;
end $$;

-- A refund the creator issued from their PayPal. The money left their PayPal,
-- not Reviewlabs, so the refund line is cancelled by a direct_settlement line.
create or replace function public.record_paypal_refund(
  p_refund_id   text,
  p_capture_id  text,
  p_amount_minor integer,
  p_status      text
)
returns void
language plpgsql security definer set search_path = public as $$
declare
  o public.orders%rowtype;
  refunded_total bigint;
  v_status text := case p_status when 'COMPLETED' then 'processed' when 'FAILED' then 'failed' when 'CANCELLED' then 'failed' else 'pending' end;
begin
  select ord.* into o
    from public.orders ord
    join public.payments pay on pay.order_id = ord.id
   where pay.paypal_capture_id = p_capture_id
   for update of ord;
  if not found then
    return;
  end if;

  insert into public.refunds (order_id, paypal_refund_id, amount_paise, status)
  values (o.id, p_refund_id, p_amount_minor, v_status)
  on conflict (paypal_refund_id) do update
    set status = case when public.refunds.status = 'processed' then 'processed' else excluded.status end;

  if v_status = 'processed' then
    insert into public.ledger_entries (creator_id, order_id, entry_type, amount_paise, description, idempotency_key)
    values (o.creator_id, o.id, 'refund', -p_amount_minor, 'Refund: ' || o.page_title, 'refund:' || p_refund_id),
           (o.creator_id, o.id, 'direct_settlement', p_amount_minor, 'Refunded from your PayPal', 'direct-refund:' || p_refund_id)
    on conflict (idempotency_key) do nothing;

    select coalesce(sum(amount_paise), 0) into refunded_total
      from public.refunds where order_id = o.id and status = 'processed';

    update public.orders
       set status = case when refunded_total >= o.amount_paise then 'refunded' else 'partially_refunded' end
     where id = o.id;

    if refunded_total >= o.amount_paise then
      update public.download_grants set expires_at = now() where order_id = o.id;
    end if;
  end if;
end $$;

create or replace function public.mark_paypal_order_attempted(p_paypal_order_id text, p_failed boolean)
returns void language sql security definer set search_path = public as $$
  update public.orders
     set status = case when p_failed then 'failed' else 'attempted' end
   where paypal_order_id = p_paypal_order_id
     and status in ('created', 'attempted', 'failed');
$$;

-- A creator with no pages or coupons yet can switch currency (pages follow it).
create or replace function public.set_store_currency(p_creator_id uuid, p_currency text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_currency not in ('INR', 'USD') then
    raise exception 'unsupported currency %', p_currency;
  end if;
  if exists (select 1 from public.orders where creator_id = p_creator_id)
     or exists (select 1 from public.coupons where creator_id = p_creator_id) then
    raise exception 'store_has_sales' using errcode = 'P0001',
      hint = 'The currency can only be changed before your first order and coupon.';
  end if;
  update public.profiles set store_currency = p_currency where id = p_creator_id;
  update public.payment_pages set currency = p_currency where creator_id = p_creator_id;
end $$;

revoke all on function public.mark_paypal_order_paid(text, text, integer, text, integer, jsonb, interval, integer) from public, anon, authenticated;
revoke all on function public.record_paypal_refund(text, text, integer, text) from public, anon, authenticated;
revoke all on function public.set_store_currency(uuid, text) from public, anon, authenticated;
revoke all on function public.mark_paypal_order_attempted(text, boolean) from public, anon, authenticated;
grant execute on function public.mark_paypal_order_attempted(text, boolean) to service_role;
grant execute on function public.mark_paypal_order_paid(text, text, integer, text, integer, jsonb, interval, integer) to service_role;
grant execute on function public.record_paypal_refund(text, text, integer, text) to service_role;
grant execute on function public.set_store_currency(uuid, text) to service_role;
