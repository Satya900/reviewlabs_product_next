-- Weekly creator payouts. A sale (and its fees) becomes payable 7 days after
-- the payment: that covers the refund window and the T+7 settlement of
-- international cards. Every Monday each creator's payable balance is paid to
-- their bank or UPI: through RazorpayX once it's set up, by hand (bank
-- transfer, then "mark paid" with the UTR) until then.
--
-- Payout details are written by the server only (validated there); the PAN is
-- kept for tax on creators' sales (TCS/TDS for e-commerce operators).

alter table public.profiles
  add column pan text check (pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]$');

revoke update (payout_upi, payout_account_name, payout_account_number, payout_ifsc) on public.profiles from authenticated;

create or replace view public.creator_balances with (security_invoker = true) as
select
  p.id as creator_id,
  coalesce(sum(l.amount_paise), 0)::bigint as balance_paise,
  coalesce(sum(l.amount_paise) filter (where l.entry_type = 'sale'), 0)::bigint as gross_sales_paise,
  coalesce(-sum(l.amount_paise) filter (where l.entry_type in ('payout', 'payout_reversal')), 0)::bigint as paid_out_paise,
  coalesce(sum(l.amount_paise) filter (
    where not (l.entry_type in ('sale', 'gateway_fee', 'platform_fee', 'direct_settlement') and l.created_at > now() - interval '7 days')
  ), 0)::bigint as available_paise
from public.profiles p
left join public.ledger_entries l on l.creator_id = p.id
group by p.id;
