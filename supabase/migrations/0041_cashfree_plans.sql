-- Plans for creators in India move from Razorpay to Cashfree. Cashfree
-- subscriptions are named "cfsub_…" by us; their invoices describe the rupee
-- plan prices (GST included) like Razorpay's did. An upgrade's prorated
-- payment carries its own description.

create or replace function public.plan_invoice_description(p_subscription_id text, p_amount_paise integer)
returns text language sql immutable as $$
  select case
    when p_subscription_id like 'sub\_%' or p_subscription_id like 'cfsub\_%' then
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
