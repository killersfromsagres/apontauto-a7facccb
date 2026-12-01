-- Testa somente registros temporários; nenhuma OS da operação é alterada.
begin;
do $test$
declare
  os_id uuid := gen_random_uuid();
  team text;
  saved public.corretiva_os%rowtype;
begin
  perform set_config('test.corretiva_os_id', os_id::text, true);
  insert into public.corretiva_os(id, numero_os, nome_os, equipamento, ativo, equipe)
    values (os_id, 'QA-TEAM-' || os_id, 'Trocar lâmpada da recepção', '', '', 'Outros')
    returning * into saved;
  if saved.equipe <> 'Elétrica' then raise exception 'Classificação elétrica automática falhou'; end if;

  foreach team in array array['Civil','Chaveiro','Hidráulica','Pintura','Refrigeração','Elétrica','Gerenciamento','Outros'] loop
    update public.corretiva_os set equipe=team, equipe_manual=team where id=os_id returning * into saved;
    if saved.equipe is distinct from team or saved.equipe_manual is distinct from team then
      raise exception 'Escolha manual não foi preservada: %', team;
    end if;
  end loop;

  -- Uma reimportação e nova descrição não apagam a intervenção humana.
  update public.corretiva_os set equipe='Civil', equipe_manual='Civil' where id=os_id;
  update public.corretiva_os set nome_os='Torneira com vazamento', equipe='Hidráulica' where id=os_id returning * into saved;
  if saved.equipe <> 'Civil' or saved.equipe_manual <> 'Civil' then raise exception 'Reimportação sobrepôs equipe manual'; end if;
  update public.corretiva_os set equipe='Civil', equipe_manual='Civil' where id=os_id returning * into saved;
  if saved.equipe <> 'Civil' then raise exception 'Retry offline não foi idempotente'; end if;

  insert into public.corretiva_os(numero_os, nome_os, equipamento, ativo, equipe)
    values ('QA-TEAM-' || os_id, 'Lâmpada apagada após reimportação', '', '', 'Elétrica')
    on conflict (numero_os) do update set nome_os=excluded.nome_os, equipe=excluded.equipe
    returning * into saved;
  if saved.equipe <> 'Civil' or saved.equipe_manual <> 'Civil' then raise exception 'Upsert apagou a equipe manual'; end if;
  update public.corretiva_os set nome_os='Torneira com vazamento' where id=os_id;

  -- Sem preferência manual, as regras técnicas continuam ativas.
  update public.corretiva_os set equipe_manual=null, equipe='Outros' where id=os_id returning * into saved;
  if saved.equipe <> 'Hidráulica' then raise exception 'Classificação hidráulica automática falhou'; end if;
  update public.corretiva_os set nome_os='Fechadura com defeito', equipe='Outros' where id=os_id returning * into saved;
  if saved.equipe <> 'Chaveiro' then raise exception 'Classificação de chaveiro automática falhou'; end if;
  update public.corretiva_os set nome_os='Ar condicionado sem energia', equipe='Outros' where id=os_id returning * into saved;
  if saved.equipe <> 'Refrigeração' then raise exception 'Precedência HVAC falhou'; end if;
end;
$test$;

-- Exercita o mesmo papel autenticado e a mesma RLS usados pelo cliente REST.
select set_config('request.jwt.claims', json_build_object('sub', (select user_id from public.user_roles where role='admin' limit 1), 'role', 'authenticated')::text, true) is not null as claims_configured;
set local role authenticated;
do $test$
declare saved public.corretiva_os%rowtype;
begin
  update public.corretiva_os set equipe='Civil', equipe_manual='Civil'
    where id=current_setting('test.corretiva_os_id')::uuid returning * into saved;
  if saved.id is null or saved.equipe <> 'Civil' or saved.equipe_manual <> 'Civil' then
    raise exception 'Atualização autenticada não confirmou a escolha';
  end if;
end;
$test$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true) is not null as unprivileged_claims_configured;
set local role authenticated;
do $test$
declare n integer;
begin
  update public.corretiva_os set equipe='Elétrica', equipe_manual='Elétrica'
    where id=current_setting('test.corretiva_os_id')::uuid;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS permitiu alteração sem acesso ao módulo'; end if;
end;
$test$;
reset role;
select 'passed: manual teams, automatic rules, reimport, retries, authenticated RLS and denied unauthorized update; rolled back' as verification;
rollback;
