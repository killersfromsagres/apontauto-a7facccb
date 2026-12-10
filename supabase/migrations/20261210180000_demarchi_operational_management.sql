-- Operational management: explicit owner, restricted managers, no global admin elevation.
create table dem_private.ops_access (
 user_id uuid primary key references auth.users(id) on delete cascade,
 role text not null check(role in ('owner','manager')),
 granted_at timestamptz not null default now()
);
alter table dem_private.ops_access enable row level security;
revoke all on dem_private.ops_access from public, anon, authenticated;
insert into dem_private.ops_access(user_id,role)
select u.id,'owner' from auth.users u join public.user_roles r on r.user_id=u.id and r.role='admin' where lower(u.email)='admin@apontauto.local';
do $$ begin if (select count(*) from dem_private.ops_access where role='owner')<>1 then raise exception 'Titular não identificado de forma única'; end if; end $$;
create function dem_private.ops_role() returns text language sql stable security definer set search_path='' as $$
 select a.role from dem_private.ops_access a where a.user_id=auth.uid() and dem_private.client_password_status()='ready' and exists(select 1 from auth.users u where u.id=a.user_id and (u.banned_until is null or u.banned_until<=now())) and (a.role='manager' or dem_private.is_admin())
$$;
revoke all on function dem_private.ops_role() from public,anon; grant execute on function dem_private.ops_role() to authenticated;
create function public.dem_ops_role() returns text language sql stable security invoker set search_path='' as $$select dem_private.ops_role()$$;
revoke all on function public.dem_ops_role() from public,anon;grant execute on function public.dem_ops_role() to authenticated;
create function dem_private.ops_manager(p_email text,p_enable boolean) returns void language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
 if dem_private.ops_role() is distinct from 'owner' then raise exception 'Somente o titular pode gerenciar gestores'; end if;
 select id into target from auth.users where lower(email)=lower(trim(p_email)) and coalesce(raw_app_meta_data->>'demarchi_portal','false')<>'true';
 if target is null or target=auth.uid() then raise exception 'Conta de trabalho existente não encontrada ou é o titular'; end if;
 if p_enable then insert into dem_private.ops_access(user_id,role) values(target,'manager') on conflict(user_id) do nothing;
 else delete from dem_private.ops_access where user_id=target and role='manager'; end if;
end $$;
revoke all on function dem_private.ops_manager(text,boolean) from public,anon; grant execute on function dem_private.ops_manager(text,boolean) to authenticated;
create function public.dem_ops_manager(p_email text,p_enable boolean) returns void language sql security invoker set search_path='' as $$select dem_private.ops_manager(p_email,p_enable)$$;
revoke all on function public.dem_ops_manager(text,boolean) from public,anon; grant execute on function public.dem_ops_manager(text,boolean) to authenticated;
create function dem_private.ops_accounts() returns table(id uuid,email text,role text,active boolean,last_login timestamptz) language plpgsql stable security definer set search_path='' as $$
begin
 if dem_private.ops_role() is distinct from 'owner' then raise exception 'Somente o titular pode consultar acessos'; end if;
 return query select u.id,u.email::text,coalesce(a.role,p.kind::text), (coalesce(p.active,true) and p.removed_at is null and (u.banned_until is null or u.banned_until<=now())),u.last_sign_in_at
 from auth.users u left join dem_private.ops_access a on a.user_id=u.id left join public.dem_people p on p.user_id=u.id where a.user_id is not null or (p.id is not null and p.removed_at is null) order by u.email;
end $$;
revoke all on function dem_private.ops_accounts() from public,anon;grant execute on function dem_private.ops_accounts() to authenticated;
create function public.dem_ops_accounts() returns table(id uuid,email text,role text,active boolean,last_login timestamptz) language sql stable security invoker set search_path='' as $$select * from dem_private.ops_accounts()$$;
revoke all on function public.dem_ops_accounts() from public,anon;grant execute on function public.dem_ops_accounts() to authenticated;
-- Managers can read operational records, but are not administrators elsewhere.
create policy dem_ops_asset_read on public.dem_assets for select to authenticated using ((select dem_private.ops_role()) is not null);
create policy dem_ops_ticket_read on public.dem_tickets for select to authenticated using (archived_at is null and (select dem_private.ops_role()) is not null);
create policy dem_ops_event_read on public.dem_ticket_events for select to authenticated using ((select dem_private.ops_role()) is not null and exists(select 1 from public.dem_tickets t where t.id=ticket_id and t.archived_at is null));
-- Ratings are immutable, tied to one actual completion. Reopening invalidates the old rating for display.
create table public.dem_ops_ratings (
 ticket_id uuid not null references public.dem_tickets(id),
 completed_at timestamptz not null,
 score smallint not null check(score between 1 and 5),
 reviewer_id uuid not null references auth.users(id),
 rated_at timestamptz not null default now(),
 primary key(ticket_id,completed_at)
);
alter table public.dem_ops_ratings enable row level security;
revoke all on public.dem_ops_ratings from public,anon,authenticated;
grant select on public.dem_ops_ratings to authenticated;
create policy dem_ops_rating_read on public.dem_ops_ratings for select to authenticated using (
 (select dem_private.client_password_status())='ready' and exists(select 1 from public.dem_tickets t where t.id=ticket_id and t.archived_at is null and (t.requester_id=auth.uid() or dem_private.is_admin() or (select dem_private.ops_role()) is not null))
);
create function dem_private.ops_rate(p_ticket uuid,p_score integer) returns void language plpgsql security definer set search_path='' as $$
declare t public.dem_tickets;
begin
 if auth.uid() is null or not dem_private.is_member() or not exists(select 1 from public.dem_people where user_id=auth.uid() and active and removed_at is null and kind='solicitante') then raise exception 'Acesso de cliente ativo necessário'; end if;
 if p_score is null or p_score not between 1 and 5 then raise exception 'Selecione uma nota de 1 a 5'; end if;
 select * into t from public.dem_tickets where id=p_ticket for update;
 if not found or t.requester_id<>auth.uid() or t.status<>'concluido' or t.archived_at is not null or t.completed_at is null then raise exception 'Somente o solicitante pode avaliar uma OS concluída'; end if;
 insert into public.dem_ops_ratings(ticket_id,completed_at,score,reviewer_id) values(t.id,t.completed_at,p_score,auth.uid());
end $$;
revoke all on function dem_private.ops_rate(uuid,integer) from public,anon;grant execute on function dem_private.ops_rate(uuid,integer) to authenticated;
create function public.dem_ops_rate(p_ticket uuid,p_score integer) returns void language sql security invoker set search_path='' as $$select dem_private.ops_rate(p_ticket,p_score)$$;
revoke all on function public.dem_ops_rate(uuid,integer) from public,anon;grant execute on function public.dem_ops_rate(uuid,integer) to authenticated;
-- Stock: movements are append-only; balance is changed atomically under a row lock.
create table public.dem_ops_stock(id uuid primary key default gen_random_uuid(),name text not null check(length(trim(name)) between 2 and 120),category text not null check(category in ('EPI','Almoxarifado')),unit text not null check(length(trim(unit)) between 1 and 20),minimum integer not null default 0 check(minimum>=0),balance integer not null default 0 check(balance>=0),created_at timestamptz not null default now());
create unique index dem_ops_stock_name on public.dem_ops_stock(category,lower(trim(name)));
create table public.dem_ops_stock_moves(id uuid primary key default gen_random_uuid(),item_id uuid not null references public.dem_ops_stock(id),quantity integer not null check(quantity<>0 and quantity between -100000 and 100000),recipient text not null check(length(trim(recipient)) between 2 and 160),note text not null default '' check(length(note)<=500),actor_id uuid not null references auth.users(id),created_at timestamptz not null default now());
create index dem_ops_stock_moves_item on public.dem_ops_stock_moves(item_id,created_at desc);
alter table public.dem_ops_stock enable row level security;alter table public.dem_ops_stock_moves enable row level security;
revoke all on public.dem_ops_stock,public.dem_ops_stock_moves from public,anon,authenticated;
grant select on public.dem_ops_stock,public.dem_ops_stock_moves to authenticated;
grant insert(name,category,unit,minimum) on public.dem_ops_stock to authenticated;
create policy dem_ops_stock_read on public.dem_ops_stock for select to authenticated using ((select dem_private.ops_role()) is not null);
create policy dem_ops_stock_create on public.dem_ops_stock for insert to authenticated with check ((select dem_private.ops_role()) is not null and balance=0);
create policy dem_ops_stock_moves_read on public.dem_ops_stock_moves for select to authenticated using ((select dem_private.ops_role()) is not null);
create function dem_private.ops_move_stock(p_item uuid,p_quantity integer,p_recipient text,p_note text) returns void language plpgsql security definer set search_path='' as $$
begin
 if dem_private.ops_role() is null then raise exception 'Acesso operacional necessário'; end if;
 if p_quantity is null or p_quantity=0 or abs(p_quantity::bigint)>100000 then raise exception 'Quantidade inválida'; end if;
 update public.dem_ops_stock set balance=balance+p_quantity where id=p_item and balance::bigint+p_quantity between 0 and 2147483647;
 if not found then raise exception 'Item inexistente ou saldo insuficiente'; end if;
 insert into public.dem_ops_stock_moves(item_id,quantity,recipient,note,actor_id) values(p_item,p_quantity,trim(p_recipient),coalesce(trim(p_note),''),auth.uid());
end $$;
revoke all on function dem_private.ops_move_stock(uuid,integer,text,text) from public,anon;grant execute on function dem_private.ops_move_stock(uuid,integer,text,text) to authenticated;
create function public.dem_ops_move_stock(p_item uuid,p_quantity integer,p_recipient text,p_note text) returns void language sql security invoker set search_path='' as $$select dem_private.ops_move_stock(p_item,p_quantity,p_recipient,p_note)$$;
revoke all on function public.dem_ops_move_stock(uuid,integer,text,text) from public,anon;grant execute on function public.dem_ops_move_stock(uuid,integer,text,text) to authenticated;
-- Fleet checkout: at most one outstanding loan per vehicle, return preserves the record.
create table public.dem_ops_vehicles(id uuid primary key default gen_random_uuid(),plate text not null unique check(plate ~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$'),model text not null check(length(trim(model)) between 2 and 100),created_at timestamptz not null default now());
create table public.dem_ops_vehicle_loans(id uuid primary key default gen_random_uuid(),vehicle_id uuid not null references public.dem_ops_vehicles(id),driver text not null check(length(trim(driver)) between 2 and 160),destination text not null check(length(destination)<=300),out_at timestamptz not null default now(),out_by uuid not null references auth.users(id),returned_at timestamptz,returned_by uuid references auth.users(id));
create unique index dem_ops_vehicle_one_loan on public.dem_ops_vehicle_loans(vehicle_id) where returned_at is null;
alter table public.dem_ops_vehicles enable row level security;alter table public.dem_ops_vehicle_loans enable row level security;
revoke all on public.dem_ops_vehicles,public.dem_ops_vehicle_loans from public,anon,authenticated;
grant select on public.dem_ops_vehicles,public.dem_ops_vehicle_loans to authenticated;
grant insert(plate,model) on public.dem_ops_vehicles to authenticated;
create policy dem_ops_vehicles_read on public.dem_ops_vehicles for select to authenticated using ((select dem_private.ops_role()) is not null);
create policy dem_ops_vehicles_create on public.dem_ops_vehicles for insert to authenticated with check ((select dem_private.ops_role()) is not null);
create policy dem_ops_loans_read on public.dem_ops_vehicle_loans for select to authenticated using ((select dem_private.ops_role()) is not null);
create function dem_private.ops_checkout(p_vehicle uuid,p_driver text,p_destination text) returns void language plpgsql security definer set search_path='' as $$
begin
 if dem_private.ops_role() is null then raise exception 'Acesso operacional necessário'; end if;
 insert into public.dem_ops_vehicle_loans(vehicle_id,driver,destination,out_by) values(p_vehicle,trim(p_driver),coalesce(trim(p_destination),''),auth.uid());
 exception when unique_violation then raise exception 'Veículo já está em uso';
end $$;
create function dem_private.ops_return(p_loan uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if dem_private.ops_role() is null then raise exception 'Acesso operacional necessário'; end if;
 update public.dem_ops_vehicle_loans set returned_at=now(),returned_by=auth.uid() where id=p_loan and returned_at is null;
 if not found then raise exception 'Retirada já encerrada ou inexistente'; end if;
end $$;
revoke all on function dem_private.ops_checkout(uuid,text,text),dem_private.ops_return(uuid) from public,anon;grant execute on function dem_private.ops_checkout(uuid,text,text),dem_private.ops_return(uuid) to authenticated;
create function public.dem_ops_checkout(p_vehicle uuid,p_driver text,p_destination text) returns void language sql security invoker set search_path='' as $$select dem_private.ops_checkout(p_vehicle,p_driver,p_destination)$$;
create function public.dem_ops_return(p_loan uuid) returns void language sql security invoker set search_path='' as $$select dem_private.ops_return(p_loan)$$;
revoke all on function public.dem_ops_checkout(uuid,text,text),public.dem_ops_return(uuid) from public,anon;grant execute on function public.dem_ops_checkout(uuid,text,text),public.dem_ops_return(uuid) to authenticated;
-- Small compressed JPEG evidence only; no public links or storage bucket changes.
create table public.dem_ops_evidence(id uuid primary key default gen_random_uuid(),ticket_id uuid not null references public.dem_tickets(id),jpeg text not null check(length(jpeg) between 20 and 600000 and jpeg ~ '^/9j/[A-Za-z0-9+/=]+$'),caption text not null default '' check(length(caption)<=180),created_at timestamptz not null default now(),created_by uuid not null references auth.users(id));
create index dem_ops_evidence_ticket on public.dem_ops_evidence(ticket_id);
alter table public.dem_ops_evidence enable row level security;
revoke all on public.dem_ops_evidence from public,anon,authenticated;
grant select on public.dem_ops_evidence to authenticated;
create policy dem_ops_evidence_read on public.dem_ops_evidence for select to authenticated using ((select dem_private.ops_role()) is not null or (select dem_private.is_admin()));
create function dem_private.ops_attach(p_ticket uuid,p_jpeg text,p_caption text) returns void language plpgsql security definer set search_path='' as $$
begin
 if dem_private.ops_role() is distinct from 'owner' then raise exception 'Somente o titular pode anexar evidências'; end if;
 perform 1 from public.dem_tickets where id=p_ticket and archived_at is null for update;
 if not found then raise exception 'OS indisponível'; end if;
 if (select count(*) from public.dem_ops_evidence where ticket_id=p_ticket)>=4 then raise exception 'Limite de quatro fotos por OS'; end if;
 insert into public.dem_ops_evidence(ticket_id,jpeg,caption,created_by) values(p_ticket,p_jpeg,coalesce(trim(p_caption),''),auth.uid());
end $$;
revoke all on function dem_private.ops_attach(uuid,text,text) from public,anon;grant execute on function dem_private.ops_attach(uuid,text,text) to authenticated;
create function public.dem_ops_attach(p_ticket uuid,p_jpeg text,p_caption text) returns void language sql security invoker set search_path='' as $$select dem_private.ops_attach(p_ticket,p_jpeg,p_caption)$$;
revoke all on function public.dem_ops_attach(uuid,text,text) from public,anon;grant execute on function public.dem_ops_attach(uuid,text,text) to authenticated;
alter publication supabase_realtime add table public.dem_ops_ratings,public.dem_ops_stock,public.dem_ops_stock_moves,public.dem_ops_vehicles,public.dem_ops_vehicle_loans;
