# Correção da gravação de chamados — Central Demarchi

O frontend usa a coluna team e a função dem_archive_ticket desde a atualização de equipes. A migração correspondente é `supabase/migrations/20261208120000_demarchi_facilities_teams.sql`. O código no GitHub não aplica SQL automaticamente à produção.

## Implantação controlada
1. Confirme o projeto Supabase vinculado ao ambiente publicado e faça backup antes de alterar o esquema.
2. Consulte o histórico de migrações e confirme se 20261208120000 já foi aplicada. Em caso negativo, revise e aplique o arquivo completo pelo mecanismo oficial de migrações do projeto, sem reinicializar o banco nem alterar registros existentes.
3. Se o esquema já estiver atualizado, mas o PostgREST ainda não reconhecer a coluna ou função, execute `NOTIFY pgrst, 'reload schema';` no SQL Editor.
4. Verifique a presença de team, archived_at, archived_by, archive_reason em public.dem_tickets e da função public.dem_archive_ticket(uuid,integer,text).
5. Em homologação, teste abertura de chamado nas três equipes, edição de chamados legados, encerramento com descrição e apontamento, arquivamento administrativo e isolamento entre usuários.

O ajuste de compatibilidade evita enviar a coluna team quando o valor não mudou, permitindo que o banco legado processe alterações que não dependam dessa coluna. Uma nova classificação ou abertura de chamado não deve ser salva sem a migração. Não há fallback que descarte a equipe solicitada ou dispense as validações de conclusão e permissões existentes.
