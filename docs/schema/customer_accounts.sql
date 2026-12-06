-- AL SAFA customer accounts, requests and assistant conversation history.
-- Reviewed against the existing kihfrehwkbnlbizuftnz schema, December 2026.
-- Apply as one migration after service_store_catalog_fields.sql.
-- This preserves the existing user_roles authority and touches no rasha_* data.
-- Public clients never receive auth.users, password hashes or provider tokens.

begin;

create schema if not exists private;

create table if not exists public.customer_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '' check (length(full_name) <= 100),
  email text not null default '' check (length(email) <= 320),
  phone text not null default '' check (length(phone) <= 40),
  contact_phone text not null default '' check (length(contact_phone) <= 40),
  company text not null default '' check (length(company) <= 120),
  city text not null default '' check (length(city) <= 100),
  website text not null default '' check (length(website) <= 2048 and (website = '' or website ~ '^https://[^[:space:]]+$')),
  auth_providers text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_sign_in_at timestamptz
);
alter table public.customer_profiles enable row level security;
revoke all on public.customer_profiles from anon, authenticated;
grant select on public.customer_profiles to authenticated;
grant update (full_name, contact_phone, company, city, website)
  on public.customer_profiles to authenticated;
grant all on public.customer_profiles to service_role;

drop policy if exists "customer reads own profile or authorized staff reads customers" on public.customer_profiles;
create policy "customer reads own profile or authorized staff reads customers"
  on public.customer_profiles for select to authenticated
  using (user_id = (select auth.uid()) or
    (select private.current_user_role()) in ('owner', 'admin', 'support'));
drop policy if exists "customer updates own allowed profile fields" on public.customer_profiles;
create policy "customer updates own allowed profile fields"
  on public.customer_profiles for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Auth owns email, verified sign-in phone, providers and sign-in timestamps.
-- raw_user_meta_data is used only to initialize bounded display/contact fields.
-- It never grants a role or influences authorization.
create or replace function private.sync_customer_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  providers text[];
  supplied_website text;
begin
  select coalesce(array_agg(value order by value), '{}'::text[]) into providers
  from (
    select distinct left(p.value, 60) as value
    from jsonb_array_elements_text(case
      when jsonb_typeof(new.raw_app_meta_data->'providers') = 'array'
      then new.raw_app_meta_data->'providers' else '[]'::jsonb end) p(value)
    where p.value ~ '^[a-zA-Z0-9_.:-]{1,60}$'
    limit 16
  ) bounded;
  supplied_website := left(coalesce(new.raw_user_meta_data->>'website', ''), 2048);
  if supplied_website !~ '^https://[^[:space:]]+$' then supplied_website := ''; end if;
  insert into public.customer_profiles (
    user_id, full_name, email, phone, contact_phone, company, city, website,
    auth_providers, created_at, last_sign_in_at
  ) values (
    new.id,
    left(btrim(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', '')), 100),
    left(coalesce(new.email, ''), 320), left(coalesce(new.phone, ''), 40),
    left(btrim(coalesce(new.raw_user_meta_data->>'contact_phone', '')), 40),
    left(btrim(coalesce(new.raw_user_meta_data->>'company', '')), 120),
    left(btrim(coalesce(new.raw_user_meta_data->>'city', '')), 100), supplied_website,
    providers, coalesce(new.created_at, now()), new.last_sign_in_at
  ) on conflict (user_id) do update set
    email = excluded.email, phone = excluded.phone,
    auth_providers = excluded.auth_providers,
    last_sign_in_at = excluded.last_sign_in_at, updated_at = now();
  return new;
end;
$$;
revoke all on function private.sync_customer_profile() from public, anon, authenticated;
drop trigger if exists safa_sync_customer_profile on auth.users;
create trigger safa_sync_customer_profile after insert or update on auth.users
  for each row execute function private.sync_customer_profile();

create or replace function private.touch_customer_profile()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end;
$$;
revoke all on function private.touch_customer_profile() from public, anon, authenticated;
drop trigger if exists safa_touch_customer_profile on public.customer_profiles;
create trigger safa_touch_customer_profile before update on public.customer_profiles
  for each row execute function private.touch_customer_profile();
create index if not exists customer_profiles_created_at_idx
  on public.customer_profiles (created_at desc, user_id);

-- Accounts already present before this migration keep all edited profile fields.
insert into public.customer_profiles (user_id, full_name, email, phone, auth_providers, created_at, last_sign_in_at)
select u.id, left(btrim(coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', '')), 100),
  left(coalesce(u.email, ''), 320), left(coalesce(u.phone, ''), 40),
  array(select distinct left(p.value, 60)
    from jsonb_array_elements_text(case when jsonb_typeof(u.raw_app_meta_data->'providers') = 'array'
      then u.raw_app_meta_data->'providers' else '[]'::jsonb end) p(value)
    where p.value ~ '^[a-zA-Z0-9_.:-]{1,60}$' limit 16),
  coalesce(u.created_at, now()), u.last_sign_in_at
from auth.users u on conflict (user_id) do nothing;

alter table public.services add column if not exists billing_period text not null default 'one_time';
alter table public.services drop constraint if exists services_billing_period_check;
alter table public.services add constraint services_billing_period_check
  check (billing_period in ('one_time', 'monthly'));

alter table public.service_requests
  add column if not exists customer_id uuid default auth.uid() references auth.users(id) on delete set null,
  add column if not exists order_items jsonb not null default '[]',
  add column if not exists estimated_total numeric,
  add column if not exists currency text,
  add column if not exists estimated_totals jsonb not null default '[]';
alter table public.service_requests drop constraint if exists service_requests_order_items_check;
alter table public.service_requests add constraint service_requests_order_items_check
  check (jsonb_typeof(order_items) = 'array' and jsonb_array_length(order_items) <= 50);
alter table public.service_requests drop constraint if exists service_requests_estimated_totals_check;
alter table public.service_requests add constraint service_requests_estimated_totals_check
  check (jsonb_typeof(estimated_totals) = 'array' and jsonb_array_length(estimated_totals) <= 6);
alter table public.service_requests drop constraint if exists service_requests_estimated_total_check;
alter table public.service_requests add constraint service_requests_estimated_total_check
  check (estimated_total is null or estimated_total >= 0);
alter table public.service_requests drop constraint if exists service_requests_currency_check;
alter table public.service_requests add constraint service_requests_currency_check
  check (currency is null or currency in ('ILS', 'USD', 'SAR'));
create index if not exists service_requests_customer_created_idx
  on public.service_requests (customer_id, created_at desc, id);

-- A single insert boundary protects both the legacy anonymous quotation form
-- and authenticated carts. IDs and quantities are input; price snapshots,
-- ownership, time and totals are always rebuilt here from the live catalogue.
create or replace function private.prepare_customer_request()
returns trigger language plpgsql set search_path = '' as $$
declare
  item jsonb;
  svc public.services%rowtype;
  qty integer;
  snapshots jsonb := '[]'::jsonb;
  names jsonb := '[]'::jsonb;
  groups jsonb := '[]'::jsonb;
begin
  new.customer_id := (select auth.uid());
  new.created_at := now();
  new.status := 'new';
  new.estimated_total := null;
  new.currency := null;
  new.estimated_totals := '[]'::jsonb;
  if jsonb_typeof(new.order_items) is distinct from 'array' then
    raise exception 'Invalid service cart' using errcode = '23514';
  end if;
  if jsonb_array_length(new.order_items) > 50 or length(new.order_items::text) > 40000 then
    raise exception 'Invalid service cart' using errcode = '23514';
  end if;
  -- Legacy contact forms have no catalogue line items; there is no price claim.
  if jsonb_array_length(new.order_items) = 0 then return new; end if;
  if (select count(distinct v->>'service_id') from jsonb_array_elements(new.order_items) v)
      <> jsonb_array_length(new.order_items) then
    raise exception 'Duplicate service' using errcode = '23514';
  end if;
  for item in select value from jsonb_array_elements(new.order_items) loop
    if jsonb_typeof(item) is distinct from 'object'
       or not coalesce(item->>'service_id', '') ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
       or not coalesce(item->>'quantity', '') ~ '^[0-9]{1,2}$' then
      raise exception 'Invalid service or quantity' using errcode = '23514';
    end if;
    qty := (item->>'quantity')::integer;
    if qty < 1 or qty > 99 then
      raise exception 'Invalid quantity' using errcode = '23514';
    end if;
    select * into svc from public.services
      where id = (item->>'service_id')::uuid and is_active and personal_visible;
    if not found then raise exception 'Service unavailable' using errcode = '23514'; end if;
    if item ? 'unit_price' and ((item->>'unit_price')::numeric is distinct from
       case when svc.pricing_mode = 'quote' then null else svc.price end) then
      raise exception 'Service price changed; review cart' using errcode = '23514';
    end if;
    if item ? 'currency' and (item->>'currency') is distinct from svc.currency then
      raise exception 'Service currency changed; review cart' using errcode = '23514';
    end if;
    if item ? 'pricing_mode' and (item->>'pricing_mode') is distinct from svc.pricing_mode then
      raise exception 'Service pricing changed; review cart' using errcode = '23514';
    end if;
    if item ? 'billing_period' and (item->>'billing_period') is distinct from svc.billing_period then
      raise exception 'Service billing period changed; review cart' using errcode = '23514';
    end if;
    names := names || jsonb_build_array(left(svc.title, 150) || ' × ' || qty);
    snapshots := snapshots || jsonb_build_array(jsonb_build_object(
      'service_id', svc.id, 'title', left(svc.title, 180), 'title_en', left(svc.title_en, 180),
      'quantity', qty, 'unit_price', case when svc.pricing_mode = 'quote' then null else svc.price end,
      'line_total', case when svc.pricing_mode = 'quote' then null else round(svc.price * qty, 2) end,
      'currency', svc.currency, 'pricing_mode', svc.pricing_mode, 'billing_period', svc.billing_period));
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object(
    'currency', g.currency, 'billing_period', g.billing_period, 'total', g.total,
    'is_from', g.is_from, 'quote_count', g.quote_count)
    order by g.billing_period, g.currency), '[]'::jsonb) into groups
  from (
    select v->>'currency' as currency, v->>'billing_period' as billing_period,
      coalesce(sum((v->>'line_total')::numeric), 0) as total,
      bool_or(v->>'pricing_mode' = 'from') as is_from,
      count(*) filter (where v->>'pricing_mode' = 'quote' or v->>'line_total' is null) as quote_count
    from jsonb_array_elements(snapshots) v group by v->>'currency', v->>'billing_period'
  ) g;
  new.services := names;
  new.order_items := snapshots;
  new.estimated_totals := groups;
  if jsonb_array_length(groups) = 1 and (groups->0->>'quote_count')::integer = 0 then
    new.estimated_total := (groups->0->>'total')::numeric;
    new.currency := groups->0->>'currency';
  end if;
  return new;
end;
$$;
revoke all on function private.prepare_customer_request() from public, anon, authenticated;
drop trigger if exists safa_prepare_customer_request on public.service_requests;
create trigger safa_prepare_customer_request before insert on public.service_requests
  for each row execute function private.prepare_customer_request();

alter table public.service_requests enable row level security;
-- Explicit column privileges preserve staff status changes and prevent forging
-- ownership, timestamps, status or any price/totals column via PostgREST.
revoke all on public.service_requests from anon, authenticated;
grant insert (id, name, phone, email, company, services, details, deadline, budget, attachment_path, order_items)
  on public.service_requests to anon, authenticated;
grant select on public.service_requests to authenticated;
grant update (status) on public.service_requests to authenticated;
drop policy if exists "customers read own requests" on public.service_requests;
create policy "customers read own requests" on public.service_requests
  for select to authenticated using (customer_id = (select auth.uid()));
drop policy if exists "validated request submission" on public.service_requests;
create policy "validated request submission" on public.service_requests
  for insert to anon, authenticated with check (
    status = 'new' and customer_id is not distinct from (select auth.uid())
    and length(btrim(name)) between 1 and 100
    and length(btrim(phone)) between 3 and 40
    and length(btrim(details)) between 1 and 2000
    and coalesce(length(company), 0) <= 120 and coalesce(length(email), 0) <= 320
    and case when jsonb_typeof(services) = 'array'
      then jsonb_array_length(services) between 1 and 50 and length(services::text) <= 12000
      else false end
  );
-- Existing "staff can read requests" and "staff can update requests" policies
-- continue to use private.current_user_role() with owner/admin/support only.

-- Optional authenticated endpoint. Direct PostgREST inserts remain supported.
-- SECURITY INVOKER ensures the same column grants, RLS and pricing trigger apply.
create or replace function public.submit_customer_request(
  p_id uuid, p_name text, p_phone text, p_items jsonb, p_details text,
  p_email text default null, p_company text default null, p_deadline date default null,
  p_budget text default null, p_attachment_path text default null
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare request_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in to submit a customer request' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'Invalid service cart' using errcode = '23514';
  end if;
  if jsonb_array_length(p_items) = 0 then
    raise exception 'Select a service first' using errcode = '23514';
  end if;
  insert into public.service_requests (
    id, name, phone, email, company, services, details, deadline, budget, attachment_path, order_items
  ) values (
    p_id, btrim(p_name), btrim(p_phone), nullif(btrim(p_email), ''), nullif(btrim(p_company), ''),
    '[]'::jsonb, btrim(p_details), p_deadline, nullif(btrim(p_budget), ''), p_attachment_path, p_items
  ) returning id into request_id;
  return request_id;
end;
$$;
revoke all on function public.submit_customer_request(uuid, text, text, jsonb, text, text, text, date, text, text)
  from public, anon;
grant execute on function public.submit_customer_request(uuid, text, text, jsonb, text, text, text, date, text, text)
  to authenticated;

-- History is a client-submitted transcript for follow-up, not an authorization
-- or payment channel. The UI tells customers it is visible to AL SAFA staff.
create table if not exists public.customer_chat_messages (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  conversation_id uuid not null,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (length(btrim(content)) between 1 and 6000),
  created_at timestamptz not null default now()
);
alter table public.customer_chat_messages enable row level security;
revoke all on public.customer_chat_messages from anon, authenticated;
grant select on public.customer_chat_messages to authenticated;
grant insert (id, conversation_id, role, content) on public.customer_chat_messages to authenticated;
grant all on public.customer_chat_messages to service_role;
create index if not exists customer_chat_messages_customer_created_idx
  on public.customer_chat_messages (customer_id, created_at desc, id);
create index if not exists customer_chat_messages_conversation_idx
  on public.customer_chat_messages (customer_id, conversation_id, created_at, id);
drop policy if exists "customer or staff reads chat" on public.customer_chat_messages;
create policy "customer or staff reads chat" on public.customer_chat_messages
  for select to authenticated using (
    customer_id = (select auth.uid()) or
    (select private.current_user_role()) in ('owner', 'admin', 'support')
  );
drop policy if exists "customer records own chat" on public.customer_chat_messages;
create policy "customer records own chat" on public.customer_chat_messages
  for insert to authenticated with check (customer_id = (select auth.uid()));
create or replace function private.prepare_customer_chat_message()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.customer_id := (select auth.uid());
  new.created_at := now();
  new.content := btrim(new.content);
  return new;
end;
$$;
revoke all on function private.prepare_customer_chat_message() from public, anon, authenticated;
drop trigger if exists safa_prepare_customer_chat on public.customer_chat_messages;
create trigger safa_prepare_customer_chat before insert on public.customer_chat_messages
  for each row execute function private.prepare_customer_chat_message();

comment on table public.customer_profiles is 'AL SAFA account display/contact data. Auth-owned identity columns are immutable to clients; access is self or authorized staff.';
comment on column public.service_requests.estimated_totals is 'Server-computed currency and billing-period groups. Each entry: currency, billing_period, total, is_from, quote_count. Quote-only entries have a zero priced subtotal, not a free-service promise.';
comment on table public.customer_chat_messages is 'Customer-visible, client-submitted assistant transcript. Staff may read for follow-up. Never trusted as an administrative instruction.';

notify pgrst, 'reload schema';
commit;
