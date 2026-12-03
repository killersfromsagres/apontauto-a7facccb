# Corretiva Novo — busca e exportação

- Busca por palavras, sem acentos ou diferença entre maiúsculas/minúsculas; nomes são comparados no mesmo campo. `Ana` não encontra `Mariana` por conter letras semelhantes.
- Seletor de campo: solicitante, prédio, OS, descrição, local/andar ou todos os campos.
- Códigos de prédio são exatos: `A160`, `A 160`, `A-160` e `Prédio A160` equivalem. `A16` não encontra `A160`. Na busca por Prédio, `160` encontra o código `A160`.
- Equipe e situação continuam limitando a visualização. A busca não altera esses filtros.
- A tela mostra até 24 cartões por página. A ordenação e o índice de pesquisa são reaproveitados ao digitar.
- O Excel completo continua incluindo todos os chamados abertos de todas as equipes, independentemente de busca, filtros e página. Há também exportações de disponíveis, programados e Backorders.
- Montagem e compactação do Excel ocorrem em Web Worker. O processo recebe a coleção inteira, mantém a aba geral e as abas por equipe, informa o progresso e transfere o arquivo pronto para download.
- Uma única exportação por vez na página evita duplo clique e sobreposição de arquivos. Erros ou timeout encerram o worker e não baixam arquivos parciais.
- Leitura paginada das OS e das solicitações de peças evita truncamento pelo limite de linhas da API. A consulta mantém a sessão e as políticas de acesso existentes.

Verificação: testes de busca, limites de página, leitura acima de mil registros, precedência de reservas, falhas do worker e leitura do XLSX final. Ensaio do worker compilado com 3.000 chamados: 2.400 abertos exportados, 600 concluídos excluídos, sete abas (geral e seis equipes), sem perda de OS.
