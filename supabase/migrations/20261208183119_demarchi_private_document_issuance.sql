-- Private permission list. No account is enrolled automatically.
create table dem_private.document_issuers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_at timestamptz not null default now()
);
alter table dem_private.document_issuers enable row level security;
revoke all on dem_private.document_issuers from public, anon, authenticated;
create function dem_private.can_issue_documents() returns boolean
language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and dem_private.is_admin()
    and exists(select 1 from dem_private.document_issuers where user_id=auth.uid())
$$;
revoke all on function dem_private.can_issue_documents() from public,anon;
grant execute on function dem_private.can_issue_documents() to authenticated;
create function public.dem_can_issue_documents() returns boolean
language sql stable security invoker set search_path='' as $$
  select dem_private.can_issue_documents()
$$;
revoke all on function public.dem_can_issue_documents() from public,anon;
grant execute on function public.dem_can_issue_documents() to authenticated;
create table dem_private.document_issues (
  id uuid primary key,
  issuer_id uuid not null references auth.users(id),
  kind text not null check(kind in ('report','certificate')),
  ticket_versions jsonb not null,
  issued_at timestamptz not null default now()
);
alter table dem_private.document_issues enable row level security;
revoke all on dem_private.document_issues from public,anon,authenticated;
create function dem_private.register_document(p_id uuid,p_kind text,p_tickets jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare n int; matched int;
begin
  if not dem_private.can_issue_documents() then raise exception 'Emissão não autorizada.' using errcode='42501'; end if;
  if p_id is null or p_kind not in ('report','certificate') or jsonb_typeof(p_tickets) is distinct from 'array' then raise exception 'Documento inválido.'; end if;
  n := jsonb_array_length(p_tickets);
  if n not between 1 and 50 then raise exception 'Selecione de 1 a 50 ordens.'; end if;
  select count(distinct t.id) into matched from jsonb_to_recordset(p_tickets) as x(id uuid,version int)
  join public.dem_tickets t on t.id=x.id and t.version=x.version
  where t.archived_at is null and (p_kind='report' or (t.status='concluido' and length(trim(t.resolution))>=5));
  if matched<>n then raise exception 'OS alterada, arquivada ou não elegível. Atualize a seleção.'; end if;
  insert into dem_private.document_issues(id,issuer_id,kind,ticket_versions) values(p_id,auth.uid(),p_kind,p_tickets);
end $$;
revoke all on function dem_private.register_document(uuid,text,jsonb) from public,anon;
grant execute on function dem_private.register_document(uuid,text,jsonb) to authenticated;
create function public.dem_register_document(p_id uuid,p_kind text,p_tickets jsonb) returns void
language sql security invoker set search_path='' as $$ select dem_private.register_document(p_id,p_kind,p_tickets) $$;
revoke all on function public.dem_register_document(uuid,text,jsonb) from public,anon;
grant execute on function public.dem_register_document(uuid,text,jsonb) to authenticated;
notify pgrst,'reload schema';
