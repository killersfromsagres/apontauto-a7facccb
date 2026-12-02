# Programação automática de preventivas

## Fluxo

A tela Programação é dedicada a seis equipes: Civil, Hidráulica, Refrigeração 1, 2 e 3 e Elétrica. Basta anexar uma ou várias planilhas Excel. A análise e o cálculo do mês são automáticos. O mês pode ser escolhido e os tempos de 30/60 minutos por OS podem ser ajustados.

O novo fluxo usa buildAutomaticPreventivePlan, sem consultar ou reservar a fila de corretivas. A autenticação da rota continua a mesma. As funções antigas de programação e o histórico anterior permanecem disponíveis no repositório; os chamados existentes não são alterados.

## Integridade e classificação

Cada linha recebe arquivo, aba, número de linha e um destino: programação, lista prioritária, pendência de capacidade, revisão, cópia repetida ou exclusão por encerramento/corretiva. O CSV de conferência inclui todas as linhas e seus dados originais. Linhas sem OS e arquivos ilegíveis são apresentados para revisão.

A classificação considera categoria explícita, serviço e equipamento. O nome do arquivo não define a especialidade. Um conteúdo claramente predominante orienta descrições genéricas do mesmo arquivo. Serviços de Chaveiro são reunidos em Civil nesta tela.

Refrigeração é distribuída pela matriz de prédios já utilizada na operação. Uma equipe explicitamente declarada na origem também é aceita. Prédios sem vínculo e especialidades não identificadas ficam em revisão; o operador pode atribuir uma equipe às linhas não identificadas de um arquivo. Conflitos da mesma OS entre equipes exigem correção da origem.

Cópias da mesma OS são contabilizadas uma única vez, conservando o prazo válido mais próximo. As datas brasileiras, americanas, ISO e os calendários Excel 1900/1904 são lidos sem trocar arbitrariamente o mês de números de série. Datas ausentes ou inválidas ficam em revisão.

## Distribuição e saídas

SLAs até o dia 15 do mês escolhido, incluindo vencidas anteriores, ficam em arquivo separado. As demais OS são distribuídas pelas semanas úteis da respectiva equipe, proporcionalmente aos dias úteis e sem duplicação. O prazo original é preservado como referência; ele não esvazia semanas por uma antecipação D-1.

A capacidade padrão é de 9 horas por dia útil/equipe, exclusivamente para preventivas. Havendo volume suficiente, todas as semanas úteis são ocupadas. Excedentes ficam na aba Pendentes, sem descarte.

A programação mensal contém Resumo, uma aba por equipe e, quando necessário, Pendentes e Revisar. A lista prioritária é baixada separadamente. Cada semana também pode ser exportada no layout de impressão por equipe já utilizado, e esses arquivos são salvos no histórico quando a conexão permite.

O sistema confere a soma dos destinos contra a quantidade lida e a unicidade dos IDs nas saídas. Uma importação com erro, revisão ou excesso de capacidade não é apresentada como integralmente concluída.

## Nuvem e compatibilidade

A análise local e os downloads funcionam mesmo que o envio à nuvem falhe; a tela informa essa condição. Arquivos são salvos como versões imutáveis no bucket privado existente e um manifesto compartilhado aponta para a seleção atual. Downloads usam revisão e no-store. Gravações antigas não podem substituir uma seleção mais recente.

O mesmo nome de arquivo reanexado substitui a versão anterior na seleção atual. As importações salvas pelo fluxo antigo são recuperadas quando ainda não existe manifesto novo. Nenhum histórico, arquivo legado ou chamado é apagado durante a migração.
