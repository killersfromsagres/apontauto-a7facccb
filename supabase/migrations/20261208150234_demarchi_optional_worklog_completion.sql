-- Allow administrative completion without assigning a technician or recording labor.
-- Keep resolution, audit, permissions, version and all other validations.
create or replace function dem_private.ticket_guard() returns trigger language plpgsql security definer set search_path=public as $$
declare person public.dem_people; begin
  if tg_op='INSERT' then
    if not dem_private.is_member() then raise exception 'Seu acesso ao portal está inativo.'; end if;
    select * into person from public.dem_people where user_id=auth.uid() and active;
    new.archived_at := null; new.archived_by := null; new.archive_reason := null;
    new.requester_id := auth.uid();
    new.requester_name := coalesce(person.name, (select coalesce(raw_user_meta_data->>'full_name',email) from auth.users where id=auth.uid()));
    new.requester_email := coalesce(person.email, (select email from auth.users where id=auth.uid()));
    new.created_at := now(); new.version := 1; new.number := nextval('public.dem_ticket_number_seq');
    if not dem_private.is_admin() then
      new.status := 'aberto'; new.scheduled_for := null; new.assigned_to := null;
      new.resolution := ''; new.preventive_plan_id := null; new.preventive_occurrence := null;
    end if;
    if new.preventive_plan_id is null and new.team is null then raise exception 'Selecione a equipe responsável: Civil, Hidráulica ou Elétrica.'; end if;
  else
    if not dem_private.is_admin() then raise exception 'Apenas administradores podem alterar chamados.'; end if;
    if old.archived_at is not null then raise exception 'Chamado arquivado.'; end if;
    if new.archived_at is not null then
      if length(trim(coalesce(new.archive_reason,''))) not between 5 and 500 then raise exception 'Informe o motivo da exclusão.'; end if;
      new.archive_reason := trim(new.archive_reason);
      new.archived_at := now(); new.archived_by := auth.uid();
      new.version := old.version + 1; new.updated_at := now(); return new;
    end if;
    new.archived_by := null; new.archive_reason := null;
    new.id := old.id; new.number := old.number; new.requester_id := old.requester_id;
    new.requester_name := old.requester_name; new.requester_email := old.requester_email; new.created_at := old.created_at;
    new.preventive_plan_id := old.preventive_plan_id; new.preventive_occurrence := old.preventive_occurrence;
    new.version := old.version + 1;
  end if;
  if not exists(select 1 from public.dem_assets where id=new.asset_id and enabled) then raise exception 'Selecione um local ativo.'; end if;
  if new.assigned_to is not null and not exists(select 1 from public.dem_people where id=new.assigned_to and kind='tecnico' and active) then raise exception 'Selecione um colaborador técnico ativo.'; end if;
  new.deadline := new.created_at + make_interval(days => case new.priority when 'emergencial' then 1 when 'alta' then 7 else 30 end);
  if new.status='programado' and new.scheduled_for is null then raise exception 'Informe a data da programação.'; end if;
  if new.status='concluido' and length(trim(new.resolution))<5 then raise exception 'Descreva o serviço realizado antes de concluir.'; end if;
  if new.status in ('concluido','cancelado') then new.completed_at := coalesce(new.completed_at,now()); else new.completed_at := null; end if;
  new.updated_at := now(); return new;
end; $$;
