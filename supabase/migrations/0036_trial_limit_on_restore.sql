-- The trial's one-page and one-lead-magnet limits (0035) only ran on insert,
-- so a trial creator could archive, create another, then restore the archived
-- one (directly through the Supabase API) and have two. Check on restore too.

create or replace function public.enforce_trial_page_limit()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'archived' or public.creator_plan_tier(new.creator_id) <> 'trial' then
    return new;
  end if;
  if exists (select 1 from public.payment_pages
              where creator_id = new.creator_id and status <> 'archived' and id <> new.id) then
    raise exception 'trial_page_limit' using errcode = 'P0001',
      hint = 'The free trial includes one product page. Choose a plan for unlimited pages.';
  end if;
  return new;
end $$;

drop trigger if exists payment_pages_trial_limit on public.payment_pages;
create trigger payment_pages_trial_limit
  before insert or update of status on public.payment_pages
  for each row
  when (new.status <> 'archived')
  execute function public.enforce_trial_page_limit();

create or replace function public.enforce_trial_lead_magnet_limit()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'archived' or public.creator_plan_tier(new.creator_id) <> 'trial' then
    return new;
  end if;
  if exists (select 1 from public.lead_magnets
              where creator_id = new.creator_id and status <> 'archived' and id <> new.id) then
    raise exception 'trial_lead_magnet_limit' using errcode = 'P0001',
      hint = 'The free trial includes one lead magnet. Choose a plan for unlimited lead magnets.';
  end if;
  return new;
end $$;

drop trigger if exists lead_magnets_trial_limit on public.lead_magnets;
create trigger lead_magnets_trial_limit
  before insert or update of status on public.lead_magnets
  for each row
  when (new.status <> 'archived')
  execute function public.enforce_trial_lead_magnet_limit();
