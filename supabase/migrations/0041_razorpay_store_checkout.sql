-- Gumroad-style: buyers pay Reviewlabs through Razorpay, into our account, and
-- each sale's share is owed to the creator on the ledger (sale, gateway fee,
-- platform fee) until it is paid out. Every store sells in US dollars: buyers
-- pay by card (international or Indian) or PayPal in Razorpay Checkout.
-- Razorpay converts each payment to rupees (the payment's base_amount) and
-- settles that to us, so the ledger is in rupees: a creator is owed what
-- actually reached us, and is paid in rupees.
--
-- Restores the Razorpay order functions 0038 dropped (mark_order_paid,
-- mark_order_attempted, record_refund), as they were in 0027 and 0011.
-- PayPal orders and their ledger lines stay as history.

-- ---------------------------------------------------------------- stores in dollars
-- 0038 already moved every store to USD; this keeps it that way.
alter table public.profiles alter column store_currency set default 'USD';
update public.profiles set store_currency = 'USD' where store_currency <> 'USD';
-- set_page_currency (0037) copies the creator's currency onto each page.
update public.payment_pages set currency = 'USD' where currency <> 'USD';

-- The rupees Razorpay credited us for the order (its base_amount), which is
-- what the creator's sale is worth on the ledger.
alter table public.orders add column settled_paise integer check (settled_paise > 0);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_name text := nullif(trim(meta ->> 'name'), '');
  v_handle text := lower(nullif(trim(meta ->> 'handle'), ''));
  v_country text := upper(nullif(trim(meta ->> 'country'), ''));
  v_phone text := nullif(trim(meta ->> 'phone'), '');
begin
  if v_handle is not null and v_handle !~ '^[a-z0-9](?:[a-z0-9_.]{1,28}[a-z0-9])$' then
    v_handle := null;
  end if;
  if v_country is not null and v_country !~ '^[A-Z]{2}$' then
    v_country := null;
  end if;
  if v_phone is not null and v_phone !~ '^\+[1-9][0-9]{6,14}$' then
    v_phone := null;
  end if;
  begin
    insert into public.profiles (id, email, name, trial_ends_at, store_currency, residence_country, billing_country, phone, handle)
    values (new.id, new.email, v_name, now() + interval '7 days', 'USD', v_country, v_country, v_phone, v_handle)
    on conflict (id) do nothing;
  exception when unique_violation then
    -- The handle was taken in the meantime.
    insert into public.profiles (id, email, name, trial_ends_at, store_currency, residence_country, billing_country, phone)
    values (new.id, new.email, v_name, now() + interval '7 days', 'USD', v_country, v_country, v_phone)
    on conflict (id) do nothing;
  end;
  return new;
end $$;

-- ---------------------------------------------------------------- orders
create or replace function public.mark_order_paid(
  p_razorpay_order_id    text,
  p_razorpay_payment_id  text,
  p_amount_paise         integer,   -- in the order's currency (cents)
  p_currency             text,
  p_settled_paise        integer,   -- Razorpay's base_amount, in rupees (null for an INR payment)
  p_fee_paise            integer,   -- Razorpay's fee and tax are in rupees
  p_tax_paise            integer,
  p_method               text,
  p_raw                  jsonb,
  p_grant_ttl            interval,
  p_max_downloads        integer
)
returns table (order_id uuid, newly_paid boolean)
language plpgsql security definer set search_path = public, extensions as $$
#variable_conflict use_column
declare
  o public.orders%rowtype;
  was_paid boolean;
  bps integer;
  fee integer;
  gateway integer;
  settled integer;
begin
  select * into o from public.orders where razorpay_order_id = p_razorpay_order_id for update;
  if not found then
    return;
  end if;
  if p_amount_paise <> o.amount_paise or p_currency <> o.currency then
    raise exception 'amount mismatch for order %: expected % %, got % %', o.id, o.amount_paise, o.currency, p_amount_paise, p_currency;
  end if;
  settled := case when p_currency = 'INR' then p_amount_paise else p_settled_paise end;
  if coalesce(settled, 0) <= 0 then
    raise exception 'no rupee amount for order % (% %)', o.id, p_amount_paise, p_currency;
  end if;

  insert into public.payments (order_id, razorpay_payment_id, status, method, amount_paise, fee_paise, tax_paise, raw)
  values (o.id, p_razorpay_payment_id, 'captured', p_method, p_amount_paise,
          coalesce(p_fee_paise, 0), coalesce(p_tax_paise, 0), coalesce(p_raw, '{}'::jsonb))
  on conflict (razorpay_payment_id) do update
    set status = 'captured',
        fee_paise = greatest(public.payments.fee_paise, excluded.fee_paise),
        tax_paise = greatest(public.payments.tax_paise, excluded.tax_paise),
        raw = excluded.raw;

  was_paid := o.status in ('paid', 'refunded', 'partially_refunded');

  if not was_paid then
    update public.orders
       set status = 'paid', paid_at = now(), razorpay_payment_id = p_razorpay_payment_id, settled_paise = settled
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
  values (o.creator_id, o.id, 'sale', settled,
          o.page_title
            || case when o.currency <> 'INR' then ' ($' || to_char(o.amount_paise / 100.0, 'FM999999990.00') || ')' else '' end
            || case when o.offer_title is not null then ' + ' || o.offer_title else '' end
            || case when o.coupon_code is not null then ' (coupon ' || o.coupon_code || ')' else '' end,
          'sale:' || p_razorpay_payment_id)
  on conflict (idempotency_key) do nothing;

  -- Razorpay's charge (fee includes its GST), passed on at cost.
  gateway := case when coalesce(p_fee_paise, 0) > 0 then p_fee_paise else public.estimated_gateway_fee(settled) end;
  if gateway > 0 then
    insert into public.ledger_entries (creator_id, order_id, entry_type, amount_paise, description, idempotency_key)
    values (o.creator_id, o.id, 'gateway_fee', -gateway, 'Payment gateway charge (Razorpay, at cost)', 'gateway:' || p_razorpay_payment_id)
    on conflict (idempotency_key) do nothing;
  end if;

  -- Platform fee: only for creators with a custom commission.
  bps := public.creator_fee_bps(o.creator_id);
  fee := round(settled * bps / 10000.0);
  if fee > 0 then
    insert into public.ledger_entries (creator_id, order_id, entry_type, amount_paise, description, idempotency_key)
    values (o.creator_id, o.id, 'platform_fee', -fee,
            'Platform fee ' || rtrim(rtrim(to_char(bps / 100.0, 'FM990.99'), '0'), '.') || '%',
            'commission:' || p_razorpay_payment_id)
    on conflict (idempotency_key) do nothing;
  end if;

  return query select o.id, not was_paid;
end $$;

create or replace function public.mark_order_attempted(p_razorpay_order_id text, p_failed boolean)
returns void language sql security definer set search_path = public as $$
  update public.orders
     set status = case when p_failed then 'failed' else 'attempted' end
   where razorpay_order_id = p_razorpay_order_id
     and status in ('created', 'attempted', 'failed');
$$;

-- Records or updates a refund. The ledger line is written once it's processed.
create or replace function public.record_refund(
  p_razorpay_refund_id   text,
  p_razorpay_payment_id  text,
  p_amount_paise         integer,
  p_status               text,
  p_reason               text default null
)
returns void
language plpgsql security definer set search_path = public as $$
declare
  o public.orders%rowtype;
  refunded_total bigint;
  refund_rupees integer;
begin
  select ord.* into o
    from public.orders ord
    join public.payments pay on pay.order_id = ord.id
   where pay.razorpay_payment_id = p_razorpay_payment_id
   for update of ord;
  if not found then
    return;
  end if;

  insert into public.refunds (order_id, razorpay_refund_id, razorpay_payment_id, amount_paise, status, reason)
  values (o.id, p_razorpay_refund_id, p_razorpay_payment_id, p_amount_paise, p_status, p_reason)
  on conflict (razorpay_refund_id) do update
    set status = case when public.refunds.status = 'processed' then 'processed' else excluded.status end,
        reason = coalesce(public.refunds.reason, excluded.reason);

  if p_status = 'processed' then
    -- Refunds are in the order's currency; the ledger takes back the same share
    -- of the rupees the sale was credited with.
    refund_rupees := case
      when o.currency = 'INR' or o.settled_paise is null then p_amount_paise
      else round(p_amount_paise::numeric * o.settled_paise / o.amount_paise)
    end;
    insert into public.ledger_entries (creator_id, order_id, entry_type, amount_paise, description, idempotency_key)
    values (o.creator_id, o.id, 'refund', -refund_rupees, 'Refund: ' || o.page_title, 'refund:' || p_razorpay_refund_id)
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

revoke all on function public.mark_order_paid(text, text, integer, text, integer, integer, integer, text, jsonb, interval, integer) from public, anon, authenticated;
grant execute on function public.mark_order_paid(text, text, integer, text, integer, integer, integer, text, jsonb, interval, integer) to service_role;
revoke all on function public.mark_order_attempted(text, boolean) from public, anon, authenticated;
grant execute on function public.mark_order_attempted(text, boolean) to service_role;
revoke all on function public.record_refund(text, text, integer, text, text) from public, anon, authenticated;
grant execute on function public.record_refund(text, text, integer, text, text) to service_role;
