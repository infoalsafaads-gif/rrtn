-- Applied to the existing hosted project as service_store_catalog_fields.
-- Additive: existing service IDs, requests, authentication and RLS policies remain.
alter table public.services
  add column if not exists category text not null default 'design'
    check (category in ('design','web','video','marketing','print','other')),
  add column if not exists price numeric(12,2)
    check (price is null or (price >= 0 and price <= 9999999.99)),
  add column if not exists pricing_mode text not null default 'quote'
    check (pricing_mode in ('quote','from','fixed')),
  add column if not exists currency text not null default 'ILS'
    check (currency in ('ILS','USD','SAR')),
  add column if not exists delivery_days integer
    check (delivery_days is null or delivery_days between 1 and 365),
  add column if not exists image_url text
    check (image_url is null or (length(image_url) <= 2048 and image_url ~ '^https://'));

update public.services
set category = case
  when title_en ~* 'video' then 'video'
  when title_en ~* 'web|UI/UX' then 'web'
  when title_en ~* 'marketing' then 'marketing'
  else 'design'
end
where personal_visible = true;

notify pgrst, 'reload schema';
