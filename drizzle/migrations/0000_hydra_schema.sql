create extension if not exists pgcrypto;

-- Roles
create type public.app_role as enum ('admin', 'moderator', 'user');
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role public.app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy own_roles_read on public.user_roles for select to authenticated using (user_id = (select auth.uid()));
create function public.has_role(_user_id uuid, _role public.app_role) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

create table public.admin_invites (email text primary key check (email = lower(email)), created_at timestamptz not null default now());
grant all on public.admin_invites to service_role;
alter table public.admin_invites enable row level security;
create function public.grant_invited_admin() returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    if new.email is not null and new.email_confirmed_at is not null and coalesce(new.is_anonymous, false) = false
       and exists (select 1 from public.admin_invites where email = lower(new.email)) then
      insert into public.user_roles (user_id, role) values (new.id, 'admin') on conflict do nothing;
    end if;
  exception when others then null;
  end;
  return new;
end $$;
revoke execute on function public.grant_invited_admin() from public, anon, authenticated;
create trigger hydra_grant_invited_admin after insert or update of email_confirmed_at on auth.users
  for each row execute function public.grant_invited_admin();

-- Core
create table public.config (
  singleton boolean primary key default true check (singleton),
  access_override text check (access_override in ('PUBLIC','WALLET','HOLDERS','PAUSED')),
  launch_at timestamptz, auto_holders boolean not null default true, paused boolean not null default false,
  minimum_usd numeric not null default 20 check (minimum_usd between 0.01 and 1000000),
  daily_usd numeric not null default 20 check (daily_usd between 0 and 100000),
  hourly_usd numeric not null default 3 check (hourly_usd between 0 and 100000),
  guest_limit int not null default 10 check (guest_limit between 0 and 10000),
  wallet_limit int not null default 20 check (wallet_limit between 0 and 10000),
  holder_limit int not null default 60 check (holder_limit between 0 and 10000),
  ip_limit int not null default 100 check (ip_limit between 1 and 10000),
  output_tokens int not null default 800 check (output_tokens between 128 and 16000),
  image_limit int not null default 3 check (image_limit between 0 and 1000),
  expensive_limit int not null default 6 check (expensive_limit between 0 and 1000),
  global_concurrency int not null default 10 check (global_concurrency between 1 and 1000),
  session_concurrency int not null default 1 check (session_concurrency between 1 and 10),
  cooldown_seconds int not null default 5 check (cooldown_seconds between 0 and 3600),
  turnstile boolean not null default false, model_routes jsonb not null default '{}',
  token_ca text, rewards_wallet text, x_url text, buy_url text
);
insert into public.config default values;
create table public.status_revision (singleton boolean primary key default true check (singleton), revision timestamptz not null default now());
insert into public.status_revision default values;
create table public.network_revision (singleton boolean primary key default true check (singleton), revision timestamptz not null default now());
insert into public.network_revision default values;
create function public.touch_status() returns trigger language plpgsql security definer set search_path = public as $$
begin update status_revision set revision = clock_timestamp(); return null; end $$;
create trigger config_changed after update on public.config for each statement execute function public.touch_status();
create function public.touch_network() returns trigger language plpgsql security definer set search_path = public as $$
begin update network_revision set revision = clock_timestamp(); return null; end $$;
create function public.effective_access(c public.config, at_time timestamptz) returns text language sql immutable set search_path=public as $$
select case when c.paused then 'PAUSED' when c.access_override is not null then c.access_override
when c.auto_holders and c.launch_at is not null and at_time >= c.launch_at + interval '24 hours' then 'HOLDERS' else 'PUBLIC' end $$;
create function public.current_access() returns text language sql stable security definer set search_path=public as $$
select effective_access(config,statement_timestamp()) from config $$;

create table public.wallet_challenges (
 id uuid primary key default gen_random_uuid(), user_id uuid not null,
 wallet text not null, message text not null, expires_at timestamptz not null, consumed_at timestamptz
);
create index on public.wallet_challenges(user_id,expires_at);
create table public.wallet_sessions (
 user_id uuid primary key, wallet text not null,
 wallet_until timestamptz not null, holder_until timestamptz, holder_mint text, verified_usd numeric, checked_at timestamptz
);
create table public.chats (
 id uuid primary key default gen_random_uuid(), user_id uuid not null,
 title text not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index on public.chats(user_id, updated_at desc);
create table public.messages (
 id uuid primary key default gen_random_uuid(), chat_id uuid not null references public.chats on delete cascade,
 role text not null check(role in ('user','assistant')), content text not null, mode text, model text,
 context_text text, citations jsonb not null default '[]', image_path text, created_at timestamptz not null default clock_timestamp()
);
create index on public.messages(chat_id, created_at);
create table public.requests (
 id uuid primary key, user_id uuid, ip text not null, wallet text,
 chat_id uuid references public.chats on delete set null, replaces uuid, model text not null, category text not null,
 reserved_usd numeric not null check (reserved_usd > 0), actual_usd numeric check (actual_usd >= 0),
 state text not null default 'running' check (state in ('running','completed','failed','cancelled')),
 cancel_requested boolean not null default false, usage jsonb, error_code text,
 started_at timestamptz not null default clock_timestamp(), lease_until timestamptz not null
);
create index on public.requests(started_at desc);
create index on public.requests(user_id, started_at desc);
create index on public.requests(wallet, started_at desc);
create index on public.requests(ip, started_at desc);
create index on public.requests(chat_id);
create table public.rewards (
 signature text primary key, wallet text not null, program text not null, lamports bigint not null check (lamports > 0),
 operating_lamports bigint generated always as (floor(lamports::numeric * 0.8)::bigint) stored,
 reserve_lamports bigint generated always as (lamports - floor(lamports::numeric * 0.8)::bigint) stored,
 sol_usd numeric, price_at timestamptz, observed_at timestamptz not null default now(), block_time timestamptz not null
);
create index on public.rewards(wallet, block_time desc);
create table public.treasury_sync (
 wallet text primary key, high_watermark text, before_signature text, pending_head text,
 last_success timestamptz, last_error timestamptz, lease_until timestamptz, lease_id uuid
);
create table public.expenses (
 id uuid primary key default gen_random_uuid(), reference text not null unique, description text not null,
 amount_usd numeric check (amount_usd > 0), lamports bigint check (lamports > 0),
 paid_at timestamptz not null check (isfinite(paid_at)), check (amount_usd is not null or lamports is not null)
);
create table public.deployments (
 id uuid primary key default gen_random_uuid(), milestone int not null check (milestone between 1 and 7),
 name text not null, evidence text not null, compute_node boolean not null default false,
 active boolean not null default true, verified_at timestamptz not null default now()
);
create table public.admin_audit (
 id bigint generated always as identity primary key, user_id uuid not null, action text not null,
 details jsonb, created_at timestamptz not null default now()
);
create trigger rewards_changed after insert or update or delete on public.rewards for each statement execute function public.touch_network();
create trigger expenses_changed after insert or update or delete on public.expenses for each statement execute function public.touch_network();
create trigger deployments_changed after insert or update or delete on public.deployments for each statement execute function public.touch_network();

revoke all on table public.config, public.status_revision, public.network_revision, public.wallet_challenges, public.wallet_sessions,
  public.chats, public.messages, public.requests, public.rewards, public.treasury_sync, public.expenses,
  public.deployments, public.admin_audit from anon, authenticated;
grant select on public.status_revision, public.network_revision to anon, authenticated;
grant select, delete on public.chats to authenticated;
grant select on public.messages to authenticated;
grant all on table public.config, public.status_revision, public.network_revision, public.wallet_challenges, public.wallet_sessions,
  public.chats, public.messages, public.requests, public.rewards, public.treasury_sync, public.expenses,
  public.deployments, public.admin_audit to service_role;
grant usage, select on sequence public.admin_audit_id_seq to service_role;

alter table public.config enable row level security;
alter table public.status_revision enable row level security;
alter table public.network_revision enable row level security;
alter table public.wallet_challenges enable row level security;
alter table public.wallet_sessions enable row level security;
alter table public.chats enable row level security;
alter table public.messages enable row level security;
alter table public.requests enable row level security;
alter table public.rewards enable row level security;
alter table public.treasury_sync enable row level security;
alter table public.expenses enable row level security;
alter table public.deployments enable row level security;
alter table public.admin_audit enable row level security;
create policy revision_public on public.status_revision for select to anon, authenticated using (true);
create policy network_revision_public on public.network_revision for select to anon, authenticated using (true);
create policy own_chat_read on public.chats for select to authenticated using (user_id = (select auth.uid()));
create policy own_chat_delete on public.chats for delete to authenticated using (user_id = (select auth.uid()));
create policy own_messages on public.messages for select to authenticated using (
  chat_id in (select id from public.chats where user_id = (select auth.uid()))
);
alter publication supabase_realtime add table public.status_revision;
alter publication supabase_realtime add table public.network_revision;

create policy own_generated_images on storage.objects for select to authenticated using (
 bucket_id='hydra-images' and (storage.foldername(name))[1] = (select auth.uid())::text
);

create function public.reserve_request(
 p_id uuid, p_user uuid, p_ip text, p_model text, p_category text, p_max numeric, p_mint text,
 p_revision timestamptz, p_turnstile boolean, p_chat uuid default null, p_existing boolean default true,
 p_prompt text default null, p_context text default null, p_replace uuid default null
) returns text language plpgsql security definer set search_path=public as $$
declare
 c config; w wallet_sessions; access text; current_time_utc timestamptz; hour_start timestamptz; day_start timestamptz;
 is_holder boolean; has_wallet boolean; quota int; spent_day numeric; spent_hour numeric;
begin
 perform pg_advisory_xact_lock(873129415);
 current_time_utc := clock_timestamp();
 select * into c from config for share;
 if p_revision is distinct from (select revision from status_revision) then return 'settings_changed'; end if;
 if c.turnstile and not p_turnstile then return 'turnstile_required'; end if;
 if not (p_max > 0 and p_max < 10000) then return 'unknown_pricing'; end if;
 if exists(select 1 from requests where id=p_id) then return 'duplicate_request'; end if;
 access := effective_access(c,current_time_utc);
 if access='PAUSED' then return 'paused'; end if;
 select * into w from wallet_sessions where user_id=p_user;
 has_wallet := coalesce(w.wallet_until > current_time_utc,false);
 is_holder := has_wallet and coalesce(w.holder_until > current_time_utc and w.holder_mint=p_mint and w.verified_usd >= c.minimum_usd,false);
 if access='HOLDERS' and not is_holder then return 'holdings_required'; end if;
 if access='WALLET' and not has_wallet then return 'wallet_required'; end if;
 quota := case when is_holder then c.holder_limit when has_wallet then c.wallet_limit else c.guest_limit end;
 hour_start := current_time_utc - interval '1 hour'; day_start := current_time_utc - interval '24 hours';
 if (select count(*) from requests where started_at >= hour_start and (user_id=p_user or (has_wallet and wallet=w.wallet))) >= quota
 or (select count(*) from requests where started_at >= hour_start and ip=p_ip) >= c.ip_limit then return 'rate_limit'; end if;
 if exists(select 1 from requests where started_at > current_time_utc-make_interval(secs=>c.cooldown_seconds)
   and (user_id=p_user or (has_wallet and wallet=w.wallet))) then return 'cooldown'; end if;
 if p_category in ('image','expensive') and
 (select count(*) from requests where category=p_category and started_at >= hour_start and (user_id=p_user or ip=p_ip or (has_wallet and wallet=w.wallet)))
 >= (case when p_category='image' then c.image_limit else c.expensive_limit end) then return 'capacity_limit'; end if;
 if (select count(*) from requests where state='running' and lease_until>current_time_utc) >= c.global_concurrency
 or (select count(*) from requests where state='running' and lease_until>current_time_utc and (user_id=p_user or (has_wallet and wallet=w.wallet))) >= c.session_concurrency
 then return 'concurrency_limit'; end if;
 select coalesce(sum(coalesce(actual_usd,reserved_usd)),0),
 coalesce(sum(coalesce(actual_usd,reserved_usd)) filter(where started_at>=hour_start),0) into spent_day,spent_hour
 from requests where started_at>=day_start;
 if spent_day+p_max>c.daily_usd or spent_hour+p_max>c.hourly_usd then return 'budget_exhausted'; end if;
 if p_chat is not null then
   if not p_existing then
     insert into chats(id,user_id,title) values(p_chat,p_user,left(coalesce(nullif(p_prompt,''),'Untitled conversation'),85));
   elsif not exists(select 1 from chats where id=p_chat and user_id=p_user) then return 'chat_not_found';
   end if;
   if p_prompt is not null then
     insert into messages(chat_id,role,content,context_text) values(p_chat,'user',p_prompt,p_context);
   end if;
 end if;
 insert into requests(id,user_id,ip,wallet,chat_id,replaces,model,category,reserved_usd,lease_until)
 values(p_id,p_user,p_ip,case when has_wallet then w.wallet end,p_chat,p_replace,p_model,p_category,p_max,current_time_utc+interval '3 minutes');
 return 'ok';
end $$;

create function public.finish_request(p_id uuid, p_state text, p_actual numeric, p_usage jsonb, p_error text,
 p_message text default null, p_mode text default null, p_citations jsonb default '[]', p_image text default null)
 returns boolean language plpgsql security definer set search_path=public as $$
declare r requests;
begin
 select * into r from requests where id=p_id for update;
 if not found or r.state<>'running' then return false; end if;
 if r.cancel_requested and p_state='completed' then p_state := 'cancelled'; end if;
 update requests set state=p_state, actual_usd=p_actual,usage=p_usage,error_code=p_error where id=p_id;
 if p_actual>r.reserved_usd then update config set paused=true; end if;
 if r.chat_id is not null and p_message is not null and (p_message<>'' or p_image is not null) then
   if p_state='completed' and r.replaces is not null then delete from messages where id=r.replaces and chat_id=r.chat_id and role='assistant'; end if;
   insert into messages(chat_id,role,content,mode,model,citations,image_path)
     values(r.chat_id,'assistant',p_message,p_mode,r.model,p_citations,p_image);
   update chats set updated_at=clock_timestamp() where id=r.chat_id;
 end if;
 return p_state='completed';
end $$;

create function public.consume_challenge(p_id uuid,p_user uuid,p_wallet text) returns boolean language sql security definer set search_path=public as $$
with consumed as (update wallet_challenges set consumed_at=clock_timestamp() where id=p_id and user_id=p_user and wallet=p_wallet
and expires_at>clock_timestamp() and consumed_at is null returning id) select exists(select 1 from consumed) $$;

create function public.admin_settings(p_changes jsonb,p_admin uuid,p_launch boolean) returns void language plpgsql security definer set search_path=public as $$
declare c config;
begin
 select * into c from config for update;
 c := jsonb_populate_record(c,p_changes - array['singleton','launch_at']);
 update config set access_override=case when p_launch and launch_at is null then null else c.access_override end,
 launch_at=case when p_launch then coalesce(launch_at,clock_timestamp()) else launch_at end,
 auto_holders=c.auto_holders,paused=c.paused,minimum_usd=c.minimum_usd,daily_usd=c.daily_usd,hourly_usd=c.hourly_usd,
 guest_limit=c.guest_limit,wallet_limit=c.wallet_limit,holder_limit=c.holder_limit,ip_limit=c.ip_limit,
 output_tokens=c.output_tokens,image_limit=c.image_limit,expensive_limit=c.expensive_limit,
 global_concurrency=c.global_concurrency,session_concurrency=c.session_concurrency,cooldown_seconds=c.cooldown_seconds,
 turnstile=c.turnstile,model_routes=c.model_routes,token_ca=c.token_ca,rewards_wallet=c.rewards_wallet,x_url=c.x_url,buy_url=c.buy_url;
 insert into admin_audit(user_id,action,details) values(p_admin,case when p_launch then 'launch' else 'settings' end,p_changes);
end $$;

create function public.claim_holder_check(p_user uuid,p_wallet text) returns boolean language sql security definer set search_path=public as $$
with claimed as (
 update wallet_sessions set checked_at=clock_timestamp()
 where user_id=p_user and wallet=p_wallet and wallet_until>clock_timestamp()
 and (checked_at is null or checked_at<clock_timestamp()-interval '5 seconds') returning 1
) select exists(select 1 from claimed) $$;

create function public.claim_treasury(p_wallet text,p_lease uuid) returns setof public.treasury_sync language sql security definer set search_path=public as $$
insert into treasury_sync(wallet,lease_id,lease_until) values(p_wallet,p_lease,clock_timestamp()+interval '120 seconds')
on conflict(wallet) do update set lease_id=excluded.lease_id,lease_until=excluded.lease_until
where treasury_sync.lease_until is null or treasury_sync.lease_until<clock_timestamp()
returning * $$;

create function public.metrics() returns jsonb language sql security definer set search_path=public as $$
select jsonb_build_object(
 'total_requests',count(*), 'completed_requests',count(*) filter(where state='completed'),
 'failed_requests',count(*) filter(where state='failed' or (state='running' and lease_until<=now())),
 'running',count(*) filter(where state='running' and lease_until>now()),
 'active_sessions',count(distinct user_id) filter(where started_at>=now()-interval '1 hour'),
 'spent_hour',coalesce(sum(coalesce(actual_usd,reserved_usd)) filter(where started_at>=now()-interval '1 hour'),0),
 'spent_day',coalesce(sum(coalesce(actual_usd,reserved_usd)) filter(where started_at>=now()-interval '24 hours'),0),
 'actual_day',coalesce(sum(actual_usd) filter(where started_at>=now()-interval '24 hours'),0),
 'actual_total',coalesce(sum(actual_usd),0),
 'average_cost',avg(actual_usd) filter(where state='completed' and actual_usd>0)
) from requests $$;
create function public.treasury_totals(p_wallet text) returns jsonb language sql security definer set search_path=public as $$
select jsonb_build_object('reward_lamports',sum(lamports),'operating_lamports',sum(operating_lamports),
 'reserve_lamports',sum(reserve_lamports),'reward_usd',sum(lamports/1e9*sol_usd),
 'operating_usd',sum(operating_lamports/1e9*sol_usd),'reserve_usd',sum(reserve_lamports/1e9*sol_usd),
 'priced_rewards',count(sol_usd),'reward_count',count(*),
 'expenses_usd',(select sum(amount_usd) from expenses),'expenses_lamports',(select sum(lamports) from expenses),
 'expenses_without_usd',(select count(*) from expenses where amount_usd is null),
 'expenses_30d_usd',(select sum(amount_usd) from expenses where paid_at>=now()-interval '30 days'))
from rewards where wallet=p_wallet $$;

revoke execute on function public.touch_status(), public.touch_network(), public.effective_access(public.config,timestamptz), public.current_access(),
  public.reserve_request(uuid,uuid,text,text,text,numeric,text,timestamptz,boolean,uuid,boolean,text,text,uuid),
  public.finish_request(uuid,text,numeric,jsonb,text,text,text,jsonb,text),
  public.consume_challenge(uuid,uuid,text), public.admin_settings(jsonb,uuid,boolean),
  public.claim_holder_check(uuid,text), public.claim_treasury(text,uuid), public.metrics(), public.treasury_totals(text) from public,anon,authenticated;
grant execute on function public.touch_status(), public.touch_network(), public.effective_access(public.config,timestamptz), public.current_access(),
  public.reserve_request(uuid,uuid,text,text,text,numeric,text,timestamptz,boolean,uuid,boolean,text,text,uuid),
  public.finish_request(uuid,text,numeric,jsonb,text,text,text,jsonb,text),
  public.consume_challenge(uuid,uuid,text), public.admin_settings(jsonb,uuid,boolean),
  public.claim_holder_check(uuid,text), public.claim_treasury(text,uuid), public.metrics(), public.treasury_totals(text) to service_role;
