-- Two payment providers by the creator's country of residence: Razorpay (INR)
-- for creators in India, PayPal (USD) everywhere else. PayPal can't take
-- payments within India, so an Indian creator can't pay their plan through it.
--
-- residence_country is set once at signup (or once from the dashboard by an
-- older account that has none) and then only by an admin. It isn't in the
-- column grants to authenticated, so a creator can't change it themselves.

alter table public.profiles
  add column residence_country text check (residence_country ~ '^[A-Z]{2}$'),
  add column phone text check (phone ~ '^\+[1-9][0-9]{6,14}$');

-- Signup sends name, handle, country and phone as user metadata. A handle
-- that's invalid or already taken is left empty (the signup form checks it
-- first; this only covers a race), so signup itself never fails on it.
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

-- Invoice lines for the Razorpay plans in rupees (GST included).
create or replace function public.plan_invoice_description(p_subscription_id text, p_amount_paise integer)
returns text language sql immutable as $$
  select case
    when p_subscription_id like 'sub\_%' then
      case p_amount_paise
        when 79900 then 'Reviewlabs Creator plan (monthly)'
        when 799000 then 'Reviewlabs Creator plan (yearly)'
        when 199900 then 'Reviewlabs Pro plan (monthly)'
        when 1999000 then 'Reviewlabs Pro plan (yearly)'
        else 'Reviewlabs subscription'
      end
    when p_amount_paise = 900 then 'Reviewlabs Creator plan (monthly)'
    when p_amount_paise = 9000 then 'Reviewlabs Creator plan (yearly)'
    when p_amount_paise = 2900 then 'Reviewlabs Pro plan (monthly)'
    when p_amount_paise = 29000 then 'Reviewlabs Pro plan (yearly)'
    else 'Reviewlabs subscription'
  end;
$$;
