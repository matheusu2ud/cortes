-- Execute uma vez no SQL Editor do seu projeto Supabase.
begin;
create table if not exists public.clip_projects (
 id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 title text not null check(char_length(title) between 1 and 500),
 source_duration double precision not null check(source_duration > 0),
 clip_count integer not null check(clip_count between 1 and 300),
 ratio text not null check(ratio in ('9:16','16:9','1:1','original')),
 quality integer not null check(quality in (360,480,720,1080,2160)),
 favorite boolean not null default false,
 created_at timestamptz not null default now()
);
alter table public.clip_projects add column if not exists favorite boolean not null default false;
create table if not exists public.clip_profiles (
 user_id uuid primary key references auth.users(id) on delete cascade,
 full_name text not null default '',
 avatar_url text,
 theme text not null default 'dark' check (theme in ('dark','light')),
 favorite_project_ids uuid[] not null default '{}',
 updated_at timestamptz not null default now()
);
alter table public.clip_profiles enable row level security;
revoke all on public.clip_profiles from anon;
grant select, insert, update, delete on public.clip_profiles to authenticated;
drop policy if exists clip_profiles_select on public.clip_profiles;
drop policy if exists clip_profiles_insert on public.clip_profiles;
drop policy if exists clip_profiles_update on public.clip_profiles;
drop policy if exists clip_profiles_delete on public.clip_profiles;
create policy clip_profiles_select on public.clip_profiles for select to authenticated using ((select auth.uid())=user_id);
create policy clip_profiles_insert on public.clip_profiles for insert to authenticated with check ((select auth.uid())=user_id);
create policy clip_profiles_update on public.clip_profiles for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create policy clip_profiles_delete on public.clip_profiles for delete to authenticated using ((select auth.uid())=user_id);

create index if not exists clip_projects_owner_idx on public.clip_projects(user_id,created_at desc);
alter table public.clip_projects enable row level security;
revoke all on public.clip_projects from anon, authenticated;
grant select, insert, update, delete on public.clip_projects to authenticated;
drop policy if exists clip_select on public.clip_projects;
drop policy if exists clip_insert on public.clip_projects;
drop policy if exists clip_update on public.clip_projects;
drop policy if exists clip_delete on public.clip_projects;
create policy clip_select on public.clip_projects for select to authenticated using ((select auth.uid())=user_id);
create policy clip_insert on public.clip_projects for insert to authenticated with check ((select auth.uid())=user_id);
create policy clip_update on public.clip_projects for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create policy clip_delete on public.clip_projects for delete to authenticated using ((select auth.uid())=user_id);

create table if not exists public.clip_admins(user_id uuid primary key references auth.users(id) on delete cascade);
alter table public.clip_admins enable row level security;
revoke all on public.clip_admins from anon, authenticated;
create or replace function public.clip_is_admin() returns boolean
 language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.clip_admins where user_id=(select auth.uid()));
$$;
revoke all on function public.clip_is_admin() from public, anon;
grant execute on function public.clip_is_admin() to authenticated;
create or replace function public.clip_admin_overview() returns jsonb
 language plpgsql stable security definer set search_path='' as $$
begin
 if not public.clip_is_admin() then raise exception 'Acesso negado' using errcode='42501'; end if;
 return jsonb_build_object(
  'users_total',(select count(*) from auth.users),
  'projects_total',(select count(*) from public.clip_projects),
  'clips_total',(select coalesce(sum(clip_count),0) from public.clip_projects),
  'users',(select coalesce(jsonb_agg(to_jsonb(u)), '[]'::jsonb) from
    (select a.id,a.email,a.created_at,(select count(*) from public.clip_projects p where p.user_id=a.id) as projects
    from auth.users a order by a.created_at desc limit 100) u)
 );
end;$$;
revoke all on function public.clip_admin_overview() from public, anon;
grant execute on function public.clip_admin_overview() to authenticated;
create table if not exists public.clip_admin_activity (
 id bigint generated always as identity primary key,
 actor_id uuid not null references auth.users(id) on delete cascade,
 action text not null,
 target_user_id uuid,
 details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
alter table public.clip_admin_activity enable row level security;
revoke all on public.clip_admin_activity from anon, authenticated;

create or replace function public.clip_set_user_blocked(target_user_id uuid, blocked boolean) returns boolean
 language plpgsql security definer set search_path='' as $$
begin
 if not public.clip_is_admin() then raise exception 'Acesso negado' using errcode='42501'; end if;
 update auth.users set banned_until=case when blocked then '3000-01-01'::timestamptz else null end where id=target_user_id;
 insert into public.clip_admin_activity(actor_id,action,target_user_id,details)
 values ((select auth.uid()),case when blocked then 'block_user' else 'unblock_user' end,target_user_id,jsonb_build_object('blocked',blocked));
 return true;
end;$$;
revoke all on function public.clip_set_user_blocked(uuid,boolean) from public, anon;
grant execute on function public.clip_set_user_blocked(uuid,boolean) to authenticated;
commit;
-- Após cadastrar SUA conta: substitua pelo seu email e execute apenas esta linha no SQL Editor.
-- insert into public.clip_admins(user_id) select id from auth.users where email='SEU_EMAIL' on conflict do nothing;
