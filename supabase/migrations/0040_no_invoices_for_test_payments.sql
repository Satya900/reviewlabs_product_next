-- Plan payments made in PayPal's sandbox or with Razorpay test keys aren't
-- real money: they get no GST invoice. (A sandbox test once took invoice
-- RL/26-27/00001, the first number of the year's series.)

alter table public.subscription_payments add column test boolean not null default false;

create or replace function public.subscription_payment_invoice()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.test then
    return new;
  end if;
  -- Never let an invoice problem lose the payment; reconcile retries it.
  begin
    perform public.issue_plan_invoice(new.id);
  exception when others then
    raise warning 'invoice for subscription payment % failed: %', new.id, sqlerrm;
  end;
  return new;
end $$;

create or replace function public.issue_missing_invoices(p_limit integer default 100)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  r record;
  issued integer := 0;
begin
  if (select gstin from public.gst_settings where id = 1) is null then
    return 0;
  end if;
  for r in
    select sp.id from public.subscription_payments sp
     where sp.status in ('captured', 'authorized')
       and not sp.test
       and not exists (select 1 from public.invoices i where i.subscription_payment_id = sp.id)
     order by sp.created_at
     limit p_limit
  loop
    if public.issue_plan_invoice(r.id) is not null then
      issued := issued + 1;
    end if;
  end loop;
  return issued;
end $$;
