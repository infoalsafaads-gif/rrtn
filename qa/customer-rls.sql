-- AL SAFA rollback-only database verification.
-- Run this WHOLE FILE, in one SQL call, after docs/schema/customer_accounts.sql.
-- No Auth API is called, so these synthetic users cannot send email or SMS.
-- Every fixture is newly generated and transaction-bound. Never COMMIT this file.
-- Stop on any error. The idle transaction timeout also rolls back a dropped client.
-- Expected final result: status=PASS and all remaining_fixture_* counts are zero.

begin;
set local statement_timeout = '60s';
set local lock_timeout = '5s';
set local idle_in_transaction_session_timeout = '15s';
set local plpgsql.check_asserts = on;

do $verification$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid();
  support_id uuid := gen_random_uuid(); admin_id uuid := gen_random_uuid();
  owner_id uuid := gen_random_uuid(); editor_id uuid := gen_random_uuid();
  all_users uuid[]; actor uuid;
  once_id uuid := gen_random_uuid(); monthly_id uuid := gen_random_uuid();
  usd_id uuid := gen_random_uuid(); quote_id uuid := gen_random_uuid();
  hidden_id uuid := gen_random_uuid(); inactive_id uuid := gen_random_uuid();
  bulk_ids uuid[] := '{}'; bulk_cart jsonb := '[]'::jsonb; service_id uuid;
  request_a uuid := gen_random_uuid(); request_b uuid := gen_random_uuid();
  rpc_id uuid := gen_random_uuid(); large_id uuid := gen_random_uuid();
  anonymous_id uuid := gen_random_uuid(); anonymous_cart_id uuid := gen_random_uuid();
  chat_a uuid := gen_random_uuid(); chat_reply uuid := gen_random_uuid(); chat_b uuid := gen_random_uuid();
  conversation uuid := gen_random_uuid();
  denied boolean; affected integer; n integer; i integer;
  r public.service_requests%rowtype;
  profile public.customer_profiles%rowtype;
  forbidden_column text; expected_role text;
begin
  -- Fail closed if an additional permissive policy appears on these tables.
  assert (select count(*) = 2 from pg_policies where schemaname='public' and tablename='customer_profiles'
    and policyname in ('customer reads own profile or authorized staff reads customers','customer updates own allowed profile fields')), 'Unexpected customer profile policy set';
  assert (select count(*) = 2 from pg_policies where schemaname='public' and tablename='customer_profiles'), 'Additional customer profile policy requires review';
  assert (select count(*) = 4 from pg_policies where schemaname='public' and tablename='service_requests'
    and policyname in ('customers read own requests','staff can read requests','staff can update requests','validated request submission')), 'Unexpected request policy set';
  assert (select count(*) = 4 from pg_policies where schemaname='public' and tablename='service_requests'), 'Additional request policy requires review';
  assert (select count(*) = 2 from pg_policies where schemaname='public' and tablename='customer_chat_messages'
    and policyname in ('customer or staff reads chat','customer records own chat')), 'Unexpected chat policy set';
  assert (select count(*) = 2 from pg_policies where schemaname='public' and tablename='customer_chat_messages'), 'Additional chat policy requires review';
  assert (select count(*) = 2 from pg_policies where schemaname='public' and tablename='user_roles'
    and policyname in ('owners manage roles','users can read own role')), 'Unexpected role policy set';
  assert (select count(*) = 2 from pg_policies where schemaname='public' and tablename='user_roles'), 'Additional role policy requires review';
  assert (select count(*) = 2 from pg_policies where schemaname='public' and tablename='services'
    and policyname in ('editors manage services','read active services')), 'Unexpected service policy set';
  assert (select count(*) = 2 from pg_policies where schemaname='public' and tablename='services'), 'Additional service policy requires review';
  assert (select bool_and(c.relrowsecurity) from pg_class c join pg_namespace s on s.oid=c.relnamespace
    where s.nspname='public' and c.relname in ('customer_profiles','service_requests','customer_chat_messages','services','user_roles')), 'RLS must remain enabled';
  assert not (select bool_or(rolsuper or rolbypassrls) from pg_roles where rolname in ('anon','authenticated')), 'API roles must not bypass RLS';
  assert not has_table_privilege('authenticated','public.customer_profiles','UPDATE'), 'Profile writes must use column grants';
  foreach forbidden_column in array array['user_id','email','phone','auth_providers','created_at','updated_at','last_sign_in_at'] loop
    assert not has_column_privilege('authenticated','public.customer_profiles',forbidden_column,'UPDATE'), 'Auth-owned profile column writable: '||forbidden_column;
  end loop;
  assert has_column_privilege('authenticated','public.customer_profiles','full_name','UPDATE'), 'Customer display-name edit missing';
  assert has_column_privilege('authenticated','public.customer_profiles','contact_phone','UPDATE'), 'Customer contact-phone edit missing';
  assert not has_table_privilege('authenticated','public.service_requests','INSERT'), 'Request inserts must use column grants';
  foreach forbidden_column in array array['customer_id','status','created_at','estimated_total','currency','estimated_totals'] loop
    assert not has_column_privilege('authenticated','public.service_requests',forbidden_column,'INSERT'), 'Client request column writable: '||forbidden_column;
    assert not has_column_privilege('anon','public.service_requests',forbidden_column,'INSERT'), 'Guest request column writable: '||forbidden_column;
  end loop;
  assert has_column_privilege('anon','public.service_requests','id','INSERT'), 'Guest idempotent request ID grant missing';
  assert has_column_privilege('authenticated','public.service_requests','id','INSERT'), 'Authenticated request ID grant missing';
  assert not has_column_privilege('authenticated','public.customer_chat_messages','customer_id','INSERT'), 'Chat identity is client-writable';
  assert not has_column_privilege('authenticated','public.customer_chat_messages','created_at','INSERT'), 'Chat timestamp is client-writable';
  assert not has_function_privilege('anon','public.submit_customer_request(uuid,text,text,jsonb,text,text,text,date,text,text)','EXECUTE'), 'Guest can invoke authenticated checkout RPC';
  assert not (select prosecdef from pg_proc where oid='public.submit_customer_request(uuid,text,text,jsonb,text,text,text,date,text,text)'::regprocedure), 'Checkout RPC must retain invoker RLS';
  assert (select count(*) = 1 from pg_trigger where tgrelid='auth.users'::regclass and not tgisinternal and tgname='safa_sync_customer_profile'), 'Expected profile synchronization trigger missing';

  -- Fixtures: six entirely synthetic users. A deliberately supplies owner-like
  -- editable metadata, proving that such metadata does not assign authority.
  all_users := array[a,b,support_id,admin_id,owner_id,editor_id];
  foreach actor in array all_users loop
    insert into auth.users (id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
    values (actor,'authenticated','authenticated','alsafa-rollback-qa-'||actor||'@example.invalid',now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('full_name',repeat('أ',150),'company',repeat('ش',140),'contact_phone','+970590000001','website','javascript:alert(1)','role','owner','auth_providers',jsonb_build_array('facebook')),now(),now());
  end loop;
  insert into public.user_roles (user_id,role) values (support_id,'support'),(admin_id,'admin'),(owner_id,'owner'),(editor_id,'editor');
  assert (select count(*)=0 from public.user_roles where user_id in (a,b)), 'Signup assigned a role from untrusted metadata';
  select * into profile from public.customer_profiles where user_id=a;
  assert found and length(profile.full_name)=100 and length(profile.company)=120, 'Signup did not bound display metadata';
  assert profile.auth_providers=array['email'] and profile.website='', 'Signup trusted provider or unsafe website metadata';

  insert into public.services (id,title,title_en,description,is_active,personal_visible,category,pricing_mode,price,currency,billing_period) values
    (once_id,'__ALSAFA_ROLLBACK_QA__ once','QA once','QA',true,true,'other','fixed',125.50,'ILS','one_time'),
    (monthly_id,'__ALSAFA_ROLLBACK_QA__ monthly','QA monthly','QA',true,true,'other','from',200,'ILS','monthly'),
    (usd_id,'__ALSAFA_ROLLBACK_QA__ USD','QA USD','QA',true,true,'other','fixed',30,'USD','one_time'),
    (quote_id,'__ALSAFA_ROLLBACK_QA__ quote','QA quote','QA',true,true,'other','quote',null,'ILS','one_time'),
    (hidden_id,'__ALSAFA_ROLLBACK_QA__ hidden','QA hidden','QA',true,false,'other','fixed',90,'ILS','one_time'),
    (inactive_id,'__ALSAFA_ROLLBACK_QA__ inactive','QA inactive','QA',false,true,'other','fixed',90,'ILS','one_time');
  for i in 1..50 loop
    service_id := gen_random_uuid(); bulk_ids := array_append(bulk_ids,service_id);
    insert into public.services (id,title,title_en,description,is_active,personal_visible,category,pricing_mode,price,currency,billing_period)
    values (service_id,'__ALSAFA_ROLLBACK_QA__'||repeat('خ',180),repeat('x',180),'QA',true,true,'other','fixed',1,'ILS','one_time');
    bulk_cart := bulk_cart || jsonb_build_array(jsonb_build_object('service_id',service_id,'quantity',99));
  end loop;

  -- Customer A: real PostgREST role and JWT claim contexts, not a bypass role.
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform set_config('request.jwt.claim.role','authenticated',true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  assert (select auth.uid())=a and (select private.current_user_role()) is null, 'Customer identity or metadata role isolation failed';
  assert (select count(*)=1 from public.customer_profiles where user_id=any(all_users)), 'Customer can read another profile';
  update public.customer_profiles set full_name='عميل اختبار',contact_phone='+970590000002',company='QA',city='رام الله',website='https://example.invalid/' where user_id=a;
  get diagnostics affected=row_count; assert affected=1, 'Own permitted profile edit failed';
  update public.customer_profiles set full_name='forged' where user_id=b;
  get diagnostics affected=row_count; assert affected=0, 'Customer changed another profile';
  denied:=false;
  begin update public.customer_profiles set email='forged@example.invalid' where user_id=a;
  exception when insufficient_privilege then denied:=true; end;
  assert denied, 'Customer changed auth-owned email';
  denied:=false;
  begin update public.customer_profiles set phone='+970599999999' where user_id=a;
  exception when insufficient_privilege then denied:=true; end;
  assert denied, 'Customer changed auth-owned phone';
  denied:=false;
  begin update public.customer_profiles set auth_providers=array['facebook'] where user_id=a;
  exception when insufficient_privilege then denied:=true; end;
  assert denied, 'Customer changed provider identity';
  denied:=false;
  begin insert into public.user_roles(user_id,role) values(a,'owner');
  exception when insufficient_privilege then denied:=true; end;
  assert denied and (select private.current_user_role()) is null, 'Customer escalated to owner';
  update public.user_roles set role='owner' where user_id=support_id;
  get diagnostics affected=row_count; assert affected=0, 'Customer changed a staff role';
  denied:=false;
  begin update public.customer_profiles set full_name=repeat('x',101) where user_id=a;
  exception when check_violation then denied:=true; end;
  assert denied, 'Oversized profile field accepted';
  denied:=false;
  begin update public.customer_profiles set website='javascript:alert(1)' where user_id=a;
  exception when check_violation then denied:=true; end;
  assert denied, 'Unsafe profile website accepted';

  -- Server derives every snapshot, total and owner from trusted sources.
  insert into public.service_requests (id,name,phone,services,details,order_items)
  values (request_a,'__ALSAFA_ROLLBACK_QA__ A','+970590000001','[]','QA request',jsonb_build_array(
    jsonb_build_object('service_id',once_id,'quantity',2,'unit_price',125.5,'title','forged title','line_total',1,'billing_period','one_time'),
    jsonb_build_object('service_id',monthly_id,'quantity',3,'unit_price',200,'billing_period','monthly'),
    jsonb_build_object('service_id',usd_id,'quantity',1),jsonb_build_object('service_id',quote_id,'quantity',1)));
  select * into r from public.service_requests where id=request_a;
  assert found and r.customer_id=a and r.status='new' and r.created_at=now(), 'Request identity/status/time binding failed';
  assert r.order_items->0->>'title'='__ALSAFA_ROLLBACK_QA__ once' and (r.order_items->0->>'line_total')::numeric=251, 'Client price/title was trusted';
  assert jsonb_array_length(r.order_items)=4 and jsonb_array_length(r.services)=4, 'Snapshot reconstruction failed';
  assert r.estimated_total is null and r.currency is null and jsonb_array_length(r.estimated_totals)=3, 'Mixed currency/billing totals were combined';
  assert exists (select 1 from jsonb_array_elements(r.estimated_totals) g where g->>'currency'='ILS' and g->>'billing_period'='monthly' and (g->>'total')::numeric=600 and (g->>'is_from')::boolean), 'Monthly from-price group incorrect';
  assert exists (select 1 from jsonb_array_elements(r.estimated_totals) g where g->>'currency'='ILS' and g->>'billing_period'='one_time' and (g->>'total')::numeric=251 and (g->>'quote_count')::integer=1), 'Quote services were treated as paid/free fixed prices';
  assert public.submit_customer_request(rpc_id,'__ALSAFA_ROLLBACK_QA__ RPC','+970590000001',jsonb_build_array(jsonb_build_object('service_id',once_id,'quantity',1)),'QA')=rpc_id, 'Authenticated RPC did not return its request';
  assert exists(select 1 from public.service_requests where id=rpc_id and customer_id=a and estimated_total=125.5 and currency='ILS'), 'Single group compatibility total incorrect';

  denied:=false;
  begin insert into public.service_requests(name,phone,services,details,customer_id) values('__ALSAFA_ROLLBACK_QA__ bad','123','["QA"]','QA',b);
  exception when insufficient_privilege then denied:=true; end;
  assert denied, 'Customer forged another request owner';
  denied:=false;
  begin insert into public.service_requests(name,phone,services,details,status) values('__ALSAFA_ROLLBACK_QA__ bad','123','["QA"]','QA','completed');
  exception when insufficient_privilege then denied:=true; end;
  assert denied, 'Customer supplied status';
  denied:=false;
  begin insert into public.service_requests(name,phone,services,details,estimated_total) values('__ALSAFA_ROLLBACK_QA__ bad','123','["QA"]','QA',1);
  exception when insufficient_privilege then denied:=true; end;
  assert denied, 'Customer supplied derived total';
  denied:=false;
  begin insert into public.service_requests(name,phone,services,details,created_at) values('__ALSAFA_ROLLBACK_QA__ bad','123','["QA"]','QA',now()-interval '1 year');
  exception when insufficient_privilege then denied:=true; end;
  assert denied, 'Customer forged request timestamp';
  denied:=false;
  begin perform public.submit_customer_request(gen_random_uuid(),'__ALSAFA_ROLLBACK_QA__ bad','123',jsonb_build_array(jsonb_build_object('service_id',once_id,'quantity',1,'unit_price',1)),'QA');
  exception when check_violation then denied:=true; end;
  assert denied, 'Changed/forged unit price was accepted';
  denied:=false;
  begin perform public.submit_customer_request(gen_random_uuid(),'__ALSAFA_ROLLBACK_QA__ bad','123',jsonb_build_array(jsonb_build_object('service_id',monthly_id,'quantity',1,'billing_period','one_time')),'QA');
  exception when check_violation then denied:=true; end;
  assert denied, 'Changed/forged billing period was accepted';
  foreach service_id in array array[hidden_id,inactive_id] loop
    denied:=false;
    begin perform public.submit_customer_request(gen_random_uuid(),'__ALSAFA_ROLLBACK_QA__ bad','123',jsonb_build_array(jsonb_build_object('service_id',service_id,'quantity',1)),'QA');
    exception when check_violation then denied:=true; end;
    assert denied, 'Hidden/inactive service was purchasable';
  end loop;
  foreach i in array array[0,100,-1] loop
    denied:=false;
    begin perform public.submit_customer_request(gen_random_uuid(),'__ALSAFA_ROLLBACK_QA__ bad','123',jsonb_build_array(jsonb_build_object('service_id',once_id,'quantity',i)),'QA');
    exception when check_violation then denied:=true; end;
    assert denied, 'Invalid quantity accepted';
  end loop;
  denied:=false;
  begin perform public.submit_customer_request(gen_random_uuid(),'__ALSAFA_ROLLBACK_QA__ bad','123',jsonb_build_array(jsonb_build_object('service_id',once_id,'quantity',1),jsonb_build_object('service_id',once_id,'quantity',2)),'QA');
  exception when check_violation then denied:=true; end;
  assert denied, 'Duplicate service IDs accepted';
  perform public.submit_customer_request(large_id,'__ALSAFA_ROLLBACK_QA__ fifty','123',bulk_cart,'QA fifty services');
  select * into r from public.service_requests where id=large_id;
  assert jsonb_array_length(r.order_items)=50 and jsonb_array_length(r.services)=50 and length(r.services::text)=7950 and r.estimated_total=4950, 'Valid 50-item cart exceeded label bounds or total is wrong';
  denied:=false;
  begin perform public.submit_customer_request(gen_random_uuid(),'__ALSAFA_ROLLBACK_QA__ bad','123',bulk_cart||jsonb_build_array(jsonb_build_object('service_id',once_id,'quantity',1)),'QA');
  exception when check_violation then denied:=true; end;
  assert denied, 'More than fifty services accepted';
  update public.service_requests set status='completed' where id=request_a;
  get diagnostics affected=row_count; assert affected=0, 'Customer changed request status';
  denied:=false;
  begin update public.service_requests set estimated_total=1 where id=request_a;
  exception when insufficient_privilege then denied:=true; end;
  assert denied, 'Customer edited a derived total';
  update public.services set price=1 where id=once_id;
  get diagnostics affected=row_count; assert affected=0, 'Metadata-spoofed customer can edit catalogue prices';

  -- Chat identity, immutable content, bounded roles and length, and conversation
  -- UUID collisions must all stay inside the authenticated customer's RLS scope.
  insert into public.customer_chat_messages(id,conversation_id,role,content) values
    (chat_a,conversation,'user','  QA customer message  '),(chat_reply,conversation,'assistant','QA assistant transcript');
  assert exists(select 1 from public.customer_chat_messages where id=chat_a and customer_id=a and content='QA customer message' and created_at=now()), 'Chat identity/time/content binding failed';
  denied:=false;
  begin insert into public.customer_chat_messages(customer_id,conversation_id,role,content) values(b,conversation,'user','forged');
  exception when insufficient_privilege then denied:=true; end;
  assert denied, 'Customer forged chat owner';
  denied:=false;
  begin insert into public.customer_chat_messages(conversation_id,role,content,created_at) values(conversation,'user','forged',now()-interval '1 year');
  exception when insufficient_privilege then denied:=true; end;
  assert denied, 'Customer forged chat timestamp';
  denied:=false;
  begin insert into public.customer_chat_messages(conversation_id,role,content) values(conversation,'system','forged');
  exception when check_violation then denied:=true; end;
  assert denied, 'Invalid chat role accepted';
  denied:=false;
  begin insert into public.customer_chat_messages(conversation_id,role,content) values(conversation,'user',repeat('x',6001));
  exception when check_violation then denied:=true; end;
  assert denied, 'Oversized chat accepted';
  denied:=false;
  begin insert into public.customer_chat_messages(conversation_id,role,content) values(conversation,'user','   ');
  exception when check_violation then denied:=true; end;
  assert denied, 'Empty chat accepted';
  denied:=false;
  begin update public.customer_chat_messages set content='changed' where id=chat_a;
  exception when insufficient_privilege then denied:=true; end;
  assert denied, 'Client rewrote saved chat';
  denied:=false;
  begin delete from public.customer_chat_messages where id=chat_a;
  exception when insufficient_privilege then denied:=true; end;
  assert denied, 'Client deleted saved chat';

  perform set_config('request.jwt.claim.sub',b::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
  assert (select count(*)=1 from public.customer_profiles where user_id=any(all_users)), 'Second customer profile scope incorrect';
  assert (select count(*)=0 from public.service_requests where id in(request_a,rpc_id,large_id)), 'BOLA: second customer read another request';
  assert (select count(*)=0 from public.customer_chat_messages where conversation_id=conversation), 'BOLA: conversation ID exposed another transcript';
  insert into public.customer_chat_messages(id,conversation_id,role,content) values(chat_b,conversation,'user','B owns only this record');
  assert (select count(*)=1 from public.customer_chat_messages where conversation_id=conversation), 'Conversation UUID collision bypassed ownership';
  perform public.submit_customer_request(request_b,'__ALSAFA_ROLLBACK_QA__ B','123',jsonb_build_array(jsonb_build_object('service_id',once_id,'quantity',1)),'QA');
  assert exists(select 1 from public.service_requests where id=request_b and customer_id=b), 'Second customer own checkout failed';

  -- Staff reads use only the protected user_roles table. Support can update
  -- request status but still cannot change another customer's profile.
  for actor,expected_role in select * from (values(support_id,'support'),(admin_id,'admin'),(owner_id,'owner')) s(id,role) loop
    perform set_config('request.jwt.claim.sub',actor::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
    assert (select private.current_user_role())=expected_role, 'Staff role lookup incorrect';
    assert (select count(*)=6 from public.customer_profiles where user_id=any(all_users)), 'Authorized staff cannot read customer profiles';
    assert (select count(*)=2 from public.service_requests where id in(request_a,request_b)), 'Authorized staff cannot read customer requests';
    assert (select count(*)=3 from public.customer_chat_messages where id in(chat_a,chat_reply,chat_b)), 'Authorized staff cannot read shared chat';
    update public.service_requests set status='reviewing' where id=request_a;
    get diagnostics affected=row_count; assert affected=1, 'Authorized staff cannot update request status';
    update public.customer_profiles set full_name='staff override' where user_id=a;
    get diagnostics affected=row_count; assert affected=0, 'Staff can override customer-owned profile fields';
  end loop;
  perform set_config('request.jwt.claim.sub',editor_id::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',editor_id,'role','authenticated')::text,true);
  assert (select count(*)=0 from public.customer_profiles where user_id in(a,b)), 'Editor can read customer profiles';
  assert (select count(*)=0 from public.service_requests where id in(request_a,request_b)), 'Editor can read customer requests';
  assert (select count(*)=0 from public.customer_chat_messages where id in(chat_a,chat_reply,chat_b)), 'Editor can read customer conversations';

  -- Anonymous forms still work. No RETURNING clause is used because guests
  -- deliberately have no SELECT access to the request table.
  execute 'reset role';
  perform set_config('request.jwt.claim.sub','',true);
  perform set_config('request.jwt.claim.role','anon',true);
  perform set_config('request.jwt.claims','{"role":"anon"}',true);
  execute 'set local role anon';
  assert (select auth.uid()) is null, 'Guest still has an authenticated UID';
  denied:=false;
  begin select count(*) into n from public.customer_profiles;
  exception when insufficient_privilege then denied:=true; end;
  assert denied, 'Guest read customer profiles';
  denied:=false;
  begin select count(*) into n from public.service_requests;
  exception when insufficient_privilege then denied:=true; end;
  assert denied, 'Guest read customer requests';
  denied:=false;
  begin select count(*) into n from public.customer_chat_messages;
  exception when insufficient_privilege then denied:=true; end;
  assert denied, 'Guest read saved conversations';
  denied:=false;
  begin insert into public.customer_chat_messages(conversation_id,role,content) values(conversation,'user','anonymous');
  exception when insufficient_privilege then denied:=true; end;
  assert denied, 'Guest wrote customer conversation';
  insert into public.service_requests(id,name,phone,services,details)
  values(anonymous_id,'__ALSAFA_ROLLBACK_QA__ guest','123','["خدمة مخصصة"]','Legacy quote form');
  insert into public.service_requests(id,name,phone,services,details,order_items)
  values(anonymous_cart_id,'__ALSAFA_ROLLBACK_QA__ guest cart','123','[]','Guest cart',jsonb_build_array(jsonb_build_object('service_id',once_id,'quantity',2)));
  execute 'reset role';
  assert exists(select 1 from public.service_requests where id=anonymous_id and customer_id is null and order_items='[]' and estimated_total is null), 'Guest legacy quotation regressed';
  assert exists(select 1 from public.service_requests where id=anonymous_cart_id and customer_id is null and estimated_total=251 and status='new'), 'Guest cart pricing/ownership regressed';
  assert (select count(*)=0 from public.user_roles where user_id in(a,b)), 'Customer roles unexpectedly created';
end;
$verification$;

rollback;

-- This final read runs only if every preceding assertion succeeds. No synthetic
-- user, role, service, order, profile or transcript may survive the rollback.
select jsonb_build_object(
  'status',case when users_left=0 and services_left=0 and requests_left=0 then 'PASS' else 'FAIL: inspect rollback' end,
  'rolled_back',true,
  'remaining_fixture_users',users_left,
  'remaining_fixture_services',services_left,
  'remaining_fixture_requests',requests_left,
  'checks',jsonb_build_array('policy inventory and RLS','column grants','untrusted metadata cannot grant roles','profile self/other isolation','authoritative prices and billing groups','50-item bounds','forged ownership/status/price rejection','chat ownership and bounds','staff and editor scopes','guest reads denied','legacy guest forms preserved')
) as customer_security_verification
from (select
  (select count(*) from auth.users where email like 'alsafa-rollback-qa-%@example.invalid') users_left,
  (select count(*) from public.services where title like '__ALSAFA_ROLLBACK_QA__%') services_left,
  (select count(*) from public.service_requests where name like '__ALSAFA_ROLLBACK_QA__%') requests_left
) verification;
