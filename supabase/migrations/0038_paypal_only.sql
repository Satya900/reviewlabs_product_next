-- PayPal is the only payment partner. Razorpay (store checkout and plan
-- billing), RazorpayX payouts and the lifetime plan are gone. Every store sells
-- in USD, paid into the creator's PayPal (0037), and plans are PayPal
-- subscriptions in USD: Creator $9/month or $90/year, Pro $29/month or $290/year.
--
-- There were no real customers when this ran, so existing test stores are
-- switched to USD as they are (their numbers become cents). Old Razorpay rows
-- stay as history; their columns are nullable.

-- ---------------------------------------------------------------- stores: USD only
alter table public.profiles alter column store_currency set default 'USD';
update public.profiles set store_currency = 'USD' where store_currency <> 'USD';
update public.payment_pages set currency = 'USD' where currency <> 'USD';

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, name, trial_ends_at, store_currency)
  values (new.id, new.email, nullif(trim(new.raw_user_meta_data ->> 'name'), ''), now() + interval '7 days', 'USD')
  on conflict (id) do nothing;
  return new;
end $$;

drop function if exists public.set_store_currency(uuid, text);

-- ---------------------------------------------------------------- Razorpay functions
drop function if exists public.mark_order_paid(text, text, integer, integer, integer, text, jsonb, interval, integer);
drop function if exists public.record_refund(text, text, integer, text, text);
drop function if exists public.mark_order_attempted(text, boolean);
drop function if exists public.grant_lifetime(text, text, integer);

-- ---------------------------------------------------------------- plan billing ids
-- Provider-neutral names: these now hold PayPal subscription (I-…) and
-- transaction ids.
alter table public.profiles rename column razorpay_subscription_id to subscription_id;
alter table public.subscription_payments rename column razorpay_subscription_id to subscription_id;
alter table public.subscription_payments rename column razorpay_payment_id to payment_id;
alter table public.subscription_payments add column currency text not null default 'INR' check (currency in ('INR', 'USD'));
alter table public.subscription_payments alter column currency set default 'USD';
alter table public.invoices rename column razorpay_payment_id to payment_id;
alter table public.invoices add column currency text not null default 'INR' check (currency in ('INR', 'USD'));
alter table public.invoices alter column currency set default 'USD';

-- ---------------------------------------------------------------- invoices
-- The creator's country decides the tax: India gets 18% GST out of the price
-- (as before); anywhere else is an export of services, zero-rated under our
-- LUT, so the whole amount is the taxable value. Place of supply 96 is GST's
-- code for "other country".
-- Written by the server only, like the other billing fields.
alter table public.profiles add column billing_country text check (billing_country ~ '^[A-Z]{2}$');

create or replace function public.plan_invoice_description(p_subscription_id text, p_amount_paise integer)
returns text language sql immutable as $$
  select case
    when p_amount_paise = 900 then 'Reviewlabs Creator plan (monthly)'
    when p_amount_paise = 9000 then 'Reviewlabs Creator plan (yearly)'
    when p_amount_paise = 2900 then 'Reviewlabs Pro plan (monthly)'
    when p_amount_paise = 29000 then 'Reviewlabs Pro plan (yearly)'
    else 'Reviewlabs subscription'
  end;
$$;

create or replace function public.issue_plan_invoice(p_subscription_payment_id uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  sp public.subscription_payments%rowtype;
  s public.gst_settings%rowtype;
  pr public.profiles%rowtype;
  inv uuid;
  ist timestamp := now() at time zone 'Asia/Kolkata';
  fy_start integer;
  fy text;
  n integer;
  seller_state text;
  pos text;
  export boolean;
  taxable integer;
  tax integer;
  cgst integer := 0;
  sgst integer := 0;
  igst integer := 0;
begin
  -- Lock the payment so two callers can't both take a number for it.
  select * into sp from public.subscription_payments where id = p_subscription_payment_id for update;
  if not found or sp.status not in ('captured', 'authorized') then
    return null;
  end if;
  select id into inv from public.invoices where subscription_payment_id = sp.id;
  if found then
    return inv;
  end if;
  select * into s from public.gst_settings where id = 1;
  if s.gstin is null then
    return null;
  end if;
  select * into pr from public.profiles where id = sp.creator_id;

  fy_start := extract(year from ist)::integer - case when extract(month from ist) < 4 then 1 else 0 end;
  fy := lpad((fy_start % 100)::text, 2, '0') || '-' || lpad(((fy_start + 1) % 100)::text, 2, '0');
  insert into public.invoice_counters (financial_year, last_seq) values (fy, 1)
  on conflict (financial_year) do update set last_seq = public.invoice_counters.last_seq + 1
  returning last_seq into n;

  seller_state := left(s.gstin, 2);
  -- No country given: treated as India unless there's no Indian state either.
  export := coalesce(pr.billing_country, case when pr.billing_gstin is not null or pr.billing_state_code is not null then 'IN' end, 'XX') <> 'IN';
  if export then
    pos := '96';
    taxable := sp.amount_paise;
  else
    pos := coalesce(left(pr.billing_gstin, 2), pr.billing_state_code, seller_state);
    taxable := round(sp.amount_paise * 100.0 / 118);
    tax := sp.amount_paise - taxable;
    if pos = seller_state then
      cgst := tax / 2;
      sgst := tax - cgst;
    else
      igst := tax;
    end if;
  end if;

  insert into public.invoices (
    invoice_number, financial_year, seq, subscription_payment_id, creator_id, paid_at, payment_id, currency,
    seller_legal_name, seller_trade_name, seller_gstin, seller_address, seller_state_code,
    buyer_name, buyer_email, buyer_gstin, buyer_state_code, buyer_address, place_of_supply,
    description, sac, period_end, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise)
  values (
    'RL/' || fy || '/' || lpad(n::text, 5, '0'), fy, n, sp.id, sp.creator_id, sp.created_at, sp.payment_id, sp.currency,
    s.legal_name, s.trade_name, s.gstin, s.address, seller_state,
    coalesce(nullif(trim(pr.billing_name), ''), nullif(trim(pr.name), ''), pr.email), pr.email,
    case when export then null else pr.billing_gstin end,
    case when export then null else coalesce(left(pr.billing_gstin, 2), pr.billing_state_code) end,
    pr.billing_address, pos,
    coalesce(sp.description, public.plan_invoice_description(sp.subscription_id, sp.amount_paise)), s.sac, sp.period_end,
    taxable, cgst, sgst, igst, sp.amount_paise)
  returning id into inv;
  return inv;
end $$;

-- ---------------------------------------------------------------- lifetime plan
-- Lifetime Creator is no longer sold; downgrades apply to everyone.
create or replace function public.downgrade_to_free(p_creator_id uuid, p_status text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.profiles
     set plan = 'free', plan_status = p_status
   where id = p_creator_id
     and not is_admin;
end $$;

-- ---------------------------------------------------------------- payments list
-- The view's o.* was expanded when it was created, so it lacks the PayPal
-- columns from 0037. Recreated with the same definition.
drop view public.order_attempts;
create view public.order_attempts with (security_invoker = true) as
select
  o.*,
  p.slug as page_slug,
  regexp_replace(o.buyer_phone, '\D', '', 'g') as buyer_phone_digits,
  case
    when o.status in ('paid', 'partially_refunded') then 'paid'
    when o.status = 'refunded' then 'refunded'
    when exists (
      select 1 from public.orders later
       where later.page_id = o.page_id
         and lower(later.buyer_email) = lower(o.buyer_email)
         and later.status in ('paid', 'partially_refunded', 'refunded')
         and later.created_at > o.created_at
    ) then 'paid_later'
    when exists (
      select 1 from public.orders later
       where later.page_id = o.page_id
         and lower(later.buyer_email) = lower(o.buyer_email)
         and later.created_at > o.created_at
    ) then 'retried'
    when o.status = 'failed' then 'failed'
    else 'abandoned'
  end as stage
from public.orders o
join public.payment_pages p on p.id = o.page_id;

revoke all on public.order_attempts from anon;
grant select on public.order_attempts to authenticated;
