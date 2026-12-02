# Programação mensal: preventivas e SLA

## Regra operacional

As preventivas abertas com término SLA **até o dia 15, inclusive, do mês/ano selecionado** ficam exclusivamente no arquivo `PREVENTIVAS TERMINO SLA 01 A 15 AAAA-MM.xlsx`. Inclui vencimentos de meses anteriores, preservando as datas originais. Elas não consomem vagas nem aparecem na programação semanal principal. O arquivo separado traz o prazo original e a orientação de execução até D-1 útil.

As demais preventivas seguem na programação semanal, respeitando capacidade diária e especialidade, com ordenação de prédio/andar/local dentro de cada dia. Quando a capacidade não comporta todo o volume, as OS restantes aparecem na aba `PENDENTES DE CAPACIDADE` da última semana de cada grupo. As OS não são descartadas.

### Distribuição por semana

Há uma regra fixa, sem seletor de modos: SLA 01–15 separado, demais preventivas nas semanas úteis da equipe. A função `prepareMonthlyPreventivePlan`, chamada diretamente pela tela, realiza importação, classificação, partição, distribuição e conferência de conservação em um único fluxo testado.

A cota de cada semana é proporcional aos seus dias úteis no período, respeitando feriados, semanas parciais, duração das OS e reserva de corretivas. Com volume suficiente, cada semana útil recebe ao menos uma preventiva por equipe. Com menos OS do que semanas, elas são espaçadas pelo período, sem duplicação. Semanas sem nenhum dia útil dentro do período não geram arquivo.

O D-1 não participa da distribuição mensal e não desloca as demais OS para semanas anteriores. A aba `SLA APONTAMENTO` mostra o SLA original, a execução programada e o destino da OS como referência. A lista exclusiva de SLA 01–15 continua no arquivo separado.

### Versão das planilhas importadas

Cada download usa `updated_at` como `cacheNonce` e `cache: no-store`. Os uploads usam `cacheControl: 0`. O tamanho recebido é comparado ao tamanho registrado antes da leitura. Assim, substituir o mesmo caminho compartilhado não reaproveita os bytes de uma versão anterior. Uma guarda de revisão descarta respostas antigas e impede que uma sincronização concorrente substitua o arquivo recém-enviado. Falhas de importação ou geração aparecem em aviso persistente na tela.

## Causas corrigidas

- Corte anterior de SLA até o dia 27, sem exclusão consistente entre relatório e programação.
- Leitura limitada ao primeiro cabeçalho/aba e interpretação ambígua de datas.
- Duplicidades entre arquivos mensais e divergências de classificação hidráulica.
- Formatação com fontes e alturas excessivas, perda de equipes e impressão sem divisão diária.
- Regeneração que omitiria corretivas já confirmadas no mesmo período.

## Integridade dos dados

A importação procura o cabeçalho em cada aba de dados, aceita datas brasileiras, ISO e calendários Excel 1900/1904 e informa datas inválidas. Uma partição única normaliza e deduplica números de OS antes da distribuição. Em cópias com prazos diferentes prevalece o prazo válido mais próximo. Registros concluídos/cancelados e corretivas importadas não entram como preventivas abertas.

No modelo reduzido sem coluna Categoria (`OS`, `Nome OS`, `Ativo`, `Prédio`, `Andar`, `Local`, `Equipamento`, `Termino SLA`), a atividade e o equipamento identificam serviços elétricos e de climatização antes de usar o nome do arquivo como fallback. Uma categoria explícita reconhecida continua prevalecendo. A ordem de importação não deve transferir uma atividade elétrica para Civil ao eliminar uma cópia. Se uma mesma OS ainda tiver equipes conflitantes entre arquivos, a geração para antes da reserva das corretivas e informa as OS e origens a revisar. O campo Equipamento das preventivas também é preservado para Elétrica e Civil.

Serviços explicitamente civis, hidráulicos e de calhas prevalecem sobre referências ao local, como uma inspeção civil em cabine elétrica. Iluminação de ruas continua com Elétrica. Quando pelo menos 90% das linhas identificam claramente uma especialidade, ela é usada para as poucas descrições genéricas do mesmo arquivo, sem substituir categorias explícitas. Caixas de água e gordura pertencem à triagem hidráulica. Arquivos renomeados não transformam atividades civis em atividades de refrigeração.

A leitura aceita datas textuais brasileiras e americanas. Uma data não ambígua da coluna orienta as datas textuais ambíguas da mesma aba; formatos misturados geram aviso. Números de série do Excel mantêm o calendário armazenado: não são trocados de mês para coincidir com o período escolhido.

A tela apresenta a conferência de linhas lidas, cópias removidas, OS únicas e totais de cada equipe entre lista prioritária, programação e pendências. Arquivos com o mesmo conjunto e conteúdo de OS são sinalizados. A soma de todas as saídas e exclusões precisa corresponder à entrada antes de confirmar a programação.

Antes da confirmação das corretivas, o sistema verifica a conservação de todas as preventivas entre arquivo separado, programação e pendências, sem interseção ou duplicidade. A formatação também compara os valores originais com os finais. As corretivas existentes são mantidas no dia/equipe já registrados; novas reservas são confirmadas em lote após a montagem e conferência dos arquivos.

## Verificação e uso

Os testes incluem planilhas XLSX de teste percorrendo importação, classificação, separação, programação e exportação; limites de dia/mês/ano; duplicidades; capacidade; SLA; regeneração das corretivas e formatação repetida sem alteração de conteúdo. A inspeção visual usa arquivos de teste, sem reservar chamados operacionais.

Arquivos antigos do histórico permanecem como foram gerados. Para obter o resultado corrigido, atualize a página Programação e gere um novo lote a partir das planilhas mensais originais. O novo lote substitui os resultados atuais na tela; o histórico continua disponível.
