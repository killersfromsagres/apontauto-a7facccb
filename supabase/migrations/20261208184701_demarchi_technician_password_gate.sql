-- Extend the existing first-access gate to managed technical portal accounts.
-- No auth account, password or session is modified by this migration.
alter table dem_private.client_password_gate add column required_since timestamptz;

create or replace function dem_private.track_client_password() returns trigger
language plpgsql security definer set search_path='' as $$
declare is_default boolean; technician boolean; reset_time timestamptz;
begin
  if tg_op='UPDATE' then
    if new.encrypted_password is not distinct from old.encrypted_password then return new; end if;
  end if;
  technician := coalesce(new.raw_app_meta_data->>'demarchi_portal','false')='true'
    and (coalesce(new.raw_app_meta_data->>'demarchi_account_kind','')='tecnico'
      or exists(select 1 from public.dem_people p where p.user_id=new.id and p.kind='tecnico'))
    and not exists(select 1 from public.user_roles r where r.user_id=new.id and r.role='admin');
  if not technician and coalesce(new.email,'') !~* '^sherwin[0-9]{1,33}@cliente\.demarchi\.local$' then return new; end if;
  if coalesce(new.encrypted_password,'') !~ '^\$2[aby]\$' then return new; end if;
  is_default := new.encrypted_password=extensions.crypt('123456',new.encrypted_password);
  if is_default then
    reset_time := clock_timestamp();
    insert into dem_private.client_password_gate(user_id,pending,changed_at,required_since)
      values(new.id,true,null,case when technician then reset_time else null end)
    on conflict(user_id) do update set pending=true,changed_at=null,required_since=excluded.required_since;
  else
    update dem_private.client_password_gate set pending=false,changed_at=clock_timestamp()
      where user_id=new.id and pending;
  end if;
  return new;
end $$;

create or replace function dem_private.client_password_status() returns text
language plpgsql stable security definer set search_path='' as $$
declare g dem_private.client_password_gate; uid uuid := auth.uid();
begin
  if uid is null then return 'relogin'; end if;
  select * into g from dem_private.client_password_gate where user_id=uid;
  if not found then return 'ready'; end if;
  if g.pending then
    if g.required_since is not null and not exists(
      select 1 from auth.sessions s where s.user_id=uid and s.id::text=auth.jwt()->>'session_id' and s.created_at>=g.required_since
    ) then return 'relogin'; end if;
    return 'required';
  end if;
  if exists(select 1 from auth.sessions s where s.user_id=uid and s.id::text=auth.jwt()->>'session_id' and s.created_at>=g.changed_at) then return 'ready'; end if;
  return 'relogin';
end $$;
notify pgrst,'reload schema';
