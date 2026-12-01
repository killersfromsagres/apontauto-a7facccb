# Reclassificação manual de equipe

O trigger `corretiva_guard_equipe_tecnica` reclassificava a equipe a partir da descrição até quando o usuário escolhia outra equipe no detalhe da OS. A atualização retornava a classificação automática e a interface exibia “O banco retornou uma equipe diferente da selecionada”.

A migração `20261201114345_corretiva_manual_team_override.sql` adiciona `corretiva_os.equipe_manual`, nulo por padrão. A escolha manual grava `equipe` e `equipe_manual` na mesma atualização. O trigger dá precedência à preferência manual em atualizações e reimportações; a classificação técnica existente permanece para registros sem preferência. Nenhuma OS existente é reclassificada pela migração. As políticas RLS e os privilégios permanecem iguais; a função continua com privilégios do chamador.

A gravação compartilhada confere equipe, preferência manual e existência da linha retornada antes de confirmar sucesso. Corretiva Novo e o seletor administrativo da Corretiva usam esse mesmo caminho. A sincronização offline adapta itens antigos que continham apenas `equipe` e mantém na fila operações sem confirmação, respeitando a ordem por OS e o usuário que originou a operação. O cache e o estado do chamado aberto são atualizados sem trocar ou fechar o chamado.

Validação:

- `npx tsc --noEmit`
- `npm test -- src/lib/corretiva src/features/relatorio-diario`
- `npm run build`
- `scripts/tests/corretiva-manual-team.sql`, executado em transação com rollback: escolhas manuais das oito categorias, retry idempotente, reimportação/upsert, classificação automática elétrica/hidráulica/chaveiro/HVAC, atualização autenticada e bloqueio de usuário sem acesso. Os testes não deixam registros no banco.

Na validação de tipos, dois callbacks de importação semanal preexistentes passavam o índice de `Array.map` como se fosse uma segunda-feira. Foram ajustados para passar apenas o arquivo ao parser, evitando esse erro de tipo e de execução.

Resultado: 83 testes da Corretiva aprovados, tipos e build aprovados. A execução ampliada do conjunto de relatórios apontou duas falhas preexistentes em `daily-report-correctives.test.ts` (busca por múltiplos termos) e `weekly-programming.test.ts` (cota diária de corretivas). Essas regras não foram alteradas nesta correção; não se afirma que a suíte completa da aplicação está sem falhas.
