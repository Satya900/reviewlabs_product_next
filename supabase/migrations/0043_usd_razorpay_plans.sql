-- Every plan is now a Razorpay subscription in US dollars, for creators in
-- India too. The invoice line for a Razorpay payment was only recognised at
-- the rupee prices; it now names the plan from the dollar prices as well. The
-- amounts don't overlap, so the subscription id no longer matters.
create or replace function public.plan_invoice_description(p_subscription_id text, p_amount_paise integer)
returns text language sql immutable as $$
  select case p_amount_paise
    when 900 then 'Reviewlabs Creator plan (monthly)'
    when 9000 then 'Reviewlabs Creator plan (yearly)'
    when 2900 then 'Reviewlabs Pro plan (monthly)'
    when 29000 then 'Reviewlabs Pro plan (yearly)'
    -- Rupee plans, from before.
    when 79900 then 'Reviewlabs Creator plan (monthly)'
    when 799000 then 'Reviewlabs Creator plan (yearly)'
    when 199900 then 'Reviewlabs Pro plan (monthly)'
    when 1999000 then 'Reviewlabs Pro plan (yearly)'
    else 'Reviewlabs subscription'
  end;
$$;
