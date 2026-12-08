create table dem_private.client_password_gate (
  user_id uuid primary key references auth.users(id) on delete cascade,
  pending boolean not null,
  changed_at timestamptz,
  check ((pending and changed_at is null) or (not pending and changed_at is not null))
);
alter table dem_private.client_password_gate enable row level security;
revoke all on dem_private.client_password_gate from public, anon, authenticated;

-- Track the actual credential hash, not a user-editable metadata flag.
-- Existing non-default credentials remain untouched.
insert into dem_private.client_password_gate(user_id,pending)
select u.id,true from auth.users u join public.dem_people p on p.user_id=u.id
where p.kind='solicitante' and p.removed_at is null
  and u.encrypted_password like '$2a$%'
  and u.encrypted_password=extensions.crypt('123456',u.encrypted_password)
on conflict (user_id) do nothing;

create function dem_private.track_client_password() returns trigger
language plpgsql security definer set search_path='' as $$
declare is_default boolean;
begin
  if tg_op='UPDATE' then
    if new.encrypted_password is not distinct from old.encrypted_password then return new; end if;
  end if;
  if coalesce(new.email,'') !~* '^sherwin[0-9]{1,33}@cliente\.demarchi\.local$' then return new; end if;
  if coalesce(new.encrypted_password,'') !~ '^\$2[aby]\$' then return new; end if;
  is_default := new.encrypted_password=extensions.crypt('123456',new.encrypted_password);
  if is_default then
    insert into dem_private.client_password_gate(user_id,pending,changed_at) values(new.id,true,null)
    on conflict(user_id) do update set pending=true,changed_at=null;
  else
    update dem_private.client_password_gate set pending=false,changed_at=clock_timestamp()
    where user_id=new.id and pending;
  end if;
  return new;
end $$;
revoke all on function dem_private.track_client_password() from public,anon,authenticated;
create trigger dem_client_password_guard after insert or update of encrypted_password on auth.users
for each row execute function dem_private.track_client_password();

create function dem_private.client_password_status() returns text
language plpgsql stable security definer set search_path='' as $$
declare g dem_private.client_password_gate; uid uuid := auth.uid();
begin
  if uid is null then return 'relogin'; end if;
  select * into g from dem_private.client_password_gate where user_id=uid;
  if not found then return 'ready'; end if;
  if g.pending then return 'required'; end if;
  if exists(select 1 from auth.sessions s where s.user_id=uid and s.id::text=auth.jwt()->>'session_id' and s.created_at>=g.changed_at) then return 'ready'; end if;
  return 'relogin';
end $$;
revoke all on function dem_private.client_password_status() from public,anon;
grant execute on function dem_private.client_password_status() to authenticated;
create function public.dem_client_password_status() returns text
language sql stable security invoker set search_path='' as $$
  select dem_private.client_password_status()
$$;
revoke all on function public.dem_client_password_status() from public,anon;
grant execute on function public.dem_client_password_status() to authenticated;

-- Restrictive policies combine with existing ownership/admin policies.
-- They do not grant any new access.
do $$
declare t text;
begin
  foreach t in array array['dem_assets','dem_people','dem_preventive_plans','dem_ticket_events','dem_tickets','dem_worklogs'] loop
    execute format('create policy dem_password_ready on public.%I as restrictive for all to authenticated using ((select dem_private.client_password_status()) = ''ready'') with check ((select dem_private.client_password_status()) = ''ready'')',t);
  end loop;
end $$;
-- SECURITY DEFINER comment/create paths must respect the same gate.
create or replace function dem_private.is_member() returns boolean
language sql stable security definer set search_path to 'public' as $$
  select dem_private.client_password_status()='ready' and
    (dem_private.is_admin() or exists(select 1 from public.dem_people where user_id=auth.uid() and active and removed_at is null));
$$;
notify pgrst,'reload schema';
