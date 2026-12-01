# Programação mensal: preventivas e SLA

## Regra operacional

As preventivas abertas com término SLA entre os dias **01 e 15, inclusive**, do mês/ano selecionado ficam exclusivamente no arquivo `PREVENTIVAS TERMINO SLA 01 A 15 AAAA-MM.xlsx`. Elas não consomem vagas nem aparecem na programação semanal principal. O arquivo separado traz o prazo original e a orientação de execução até D-1 útil.

As demais preventivas seguem na programação semanal, respeitando capacidade diária, especialidade, sequência de prédio/andar/local e antecipação quando necessária para atender ao SLA. Quando a capacidade não comporta todo o volume, as OS restantes aparecem na aba `PENDENTES DE CAPACIDADE` da última semana de cada grupo. Prazos inviáveis geram aviso; as OS não são descartadas.

## Causas corrigidas

- Corte anterior de SLA até o dia 27, sem exclusão consistente entre relatório e programação.
- Leitura limitada ao primeiro cabeçalho/aba e interpretação ambígua de datas.
- Duplicidades entre arquivos mensais e divergências de classificação hidráulica.
- Formatação com fontes e alturas excessivas, perda de equipes e impressão sem divisão diária.
- Regeneração que omitiria corretivas já confirmadas no mesmo período.

## Integridade dos dados

A importação procura o cabeçalho em cada aba de dados, aceita datas brasileiras, ISO e calendários Excel 1900/1904 e informa datas inválidas. Uma partição única normaliza e deduplica números de OS antes da distribuição. Em cópias com prazos diferentes prevalece o prazo válido mais próximo. Registros concluídos/cancelados e corretivas importadas não entram como preventivas abertas.

No modelo reduzido sem coluna Categoria (`OS`, `Nome OS`, `Ativo`, `Prédio`, `Andar`, `Local`, `Equipamento`, `Termino SLA`), a atividade e o equipamento identificam serviços elétricos e de climatização antes de usar o nome do arquivo como fallback. Uma categoria explícita reconhecida continua prevalecendo. A ordem de importação não deve transferir uma atividade elétrica para Civil ao eliminar uma cópia. Se uma mesma OS ainda tiver equipes conflitantes entre arquivos, a geração para antes da reserva das corretivas e informa as OS e origens a revisar. O campo Equipamento das preventivas também é preservado para Elétrica e Civil.

Antes da confirmação das corretivas, o sistema verifica a conservação de todas as preventivas entre arquivo separado, programação e pendências, sem interseção ou duplicidade. A formatação também compara os valores originais com os finais. As corretivas existentes são mantidas no dia/equipe já registrados; novas reservas são confirmadas em lote após a montagem e conferência dos arquivos.

## Verificação e uso

Os testes incluem planilhas XLSX de teste percorrendo importação, classificação, separação, programação e exportação; limites de dia/mês/ano; duplicidades; capacidade; SLA; regeneração das corretivas e formatação repetida sem alteração de conteúdo. A inspeção visual usa arquivos de teste, sem reservar chamados operacionais.

Arquivos antigos do histórico permanecem como foram gerados. Para obter o resultado corrigido, atualize a página Programação e gere um novo lote a partir das planilhas mensais originais. O novo lote substitui os resultados atuais na tela; o histórico continua disponível.
