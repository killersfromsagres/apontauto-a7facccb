# Central Facilities Demarchi — revisão de homologação

Aplicar a migração aditiva antes do frontend. Sem alteração de IDs, prédios, ambientes ou protocolos. Equipes Civil, Hidráulica e Elétrica; registros antigos/gerados por preventiva podem ficar sem classificação e aparecem em A classificar. Exclusão lógica via RPC exclusiva do administrador, com motivo, versão e registro de autor/data; não há hard delete. Exportação inclui a fila filtrada e uma aba por equipe. Fundo vetorial local, sem chamadas a serviços de imagem.

## Homologação obrigatória
- Executar npm run build, npx tsc --noEmit e npm test; aplicar a migração primeiro em staging, executar scripts SQL existentes e testar abertura/edição/exclusão com perfis distintos.
- Confirmar que somente o administrador pode arquivar, que não há vazamento de chamados de outros clientes e que os protocolos antigos permanecem intactos.
- Simular falha de rede e nova tentativa com o mesmo ID, testar Excel, filtros e navegação em celular.
- Validar a tabela de ativos com Facilities: não renomear identificadores reais sem confirmação do inventário; o nome de interface passa a Locais e equipamentos.
- Formalizar com o controlador o canal de privacidade, fundamento legal, retenção, fornecedores e autorização de uso de marcas. O texto é uma minuta, não uma homologação da Sherwin-Williams.
- Referências públicas: https://play.google.com/store/apps/details?id=br.com.sisteplant.grupogps e https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm.
