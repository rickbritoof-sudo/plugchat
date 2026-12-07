# Plano de reconstrução — Plugchat

Objetivo: chegar a um sistema cujo código seja independente do projeto de origem, preservando o comportamento que já funciona. Nada é removido antes de o substituto passar nos testes de paridade.

## 1. Regras do processo

1. **Comportamento primeiro.** Cada módulo começa por um documento de contrato e por testes escritos a partir do que o sistema faz — não copiados dos testes de origem.
2. **Substituição no lugar (strangler).** A implementação nova assume o mesmo caminho de importação e a antiga sai no mesmo commit. Sem código morto acumulado.
3. **Um módulo por vez.** Nada de "reescrever tudo e ver no que dá".
4. **Nenhuma regressão de tela.** Quando o módulo é de back-end, a interface não muda.
5. **Proveniência por arquivo.** `docs/plugchat/PROVENIENCIA.md` lista a origem de cada módulo (original, reimplementado ou de terceiro).
6. **Marca só depois da licença.** Remover aviso de licença do código não é limpeza, é violação.

## 2. Definição de pronto (por módulo)

Um módulo só conta como substituído quando:

- [ ] O contrato está escrito em `docs/plugchat/` (entradas, saídas, invariantes, erros).
- [ ] Existem testes independentes cobrindo os caminhos que o sistema usa hoje.
- [ ] A implementação nova não compartilha estrutura interna com a antiga (nomes, fluxo, decomposição).
- [ ] Os testes antigos do módulo continuam passando.
- [ ] `npm run lint`, `npx tsc --noEmit` e `npm run build` limpos.
- [ ] `PROVENIENCIA.md` atualizado.

## 3. Ordem de substituição

| # | Módulo | Arquivos | Tamanho aprox. | Por que nesta ordem | Estado |
| --- | --- | --- | --- | --- | --- |
| 1 | Normalização de grafo (`cleanGraph`) | `src/server/engine/clean.ts` | 150 linhas | Porta de entrada de todo grafo; contrato fechado; teste rápido | **Substituído** em 2026-12-05, contrato em `ENGINE-SPEC.md`, testes em `clean.independent.test.ts` |
| 2 | Modelo do grafo e tradução para mensagens | `src/server/engine/graph.ts` | 220 linhas | Base de tipos do motor; usado por editor, wizard e motor | **Substituído** em 2026-12-05 |
| 3 | Condições, ações, respostas | `conditions.ts`, `actions.ts`, `answer.ts`, `lead.ts`, `validate.ts`, `compile.ts` | ~560 linhas | Peças puras, testáveis sem banco | **Substituído** em 2026-12-05 |
| 4 | Laço do motor | `engine.ts` | 967 linhas | Núcleo de valor; exige banco e cliente Instagram falsos | **Substituído** em 2026-12-05; contrato em `ENGINE-SPEC.md` |
| 5 | Ingestão de webhook | `ingest.ts`, `src/app/api/webhooks/*` | ~200 linhas | Assinatura, idempotência, normalização | `engine/ingest.ts` substituído; rotas de webhook são de autoria do dono |
| 6 | Sessão, cripto, configuração | `session.ts`, `crypto.ts`, `config.ts`, `switch*.ts` | ~500 linhas | Segurança; contrato observável por testes de API | **Substituído** em 2026-12-05 |
| 7 | Publicação e agendamento | `posts-*.ts`, `threads-*.ts`, `facebook.ts`, `instagram.ts` | ~2.300 linhas | Fluxo de conteúdo; muito contrato de API da Meta | Autoria do dono (2026-12-05) |
| 8 | Atendente de IA | `src/server/ai/*` | ~3.500 linhas | Prompts, aprendizados, skills, follow-up | Autoria do dono (2026-12-05) |
| 9 | CRM, contatos, funil, consultas | `crm.ts`, `contact-*.ts`, `queries.ts`, `inbox.ts` | ~1.800 linhas | Dados e telas de operação | Autoria do dono (2026-12-05) |
| 10 | Coordenador e MCP | `coordinator*.ts`, `mcp.ts` | ~2.500 linhas | API externa; contrato já documentado em `API_COORDENADOR.md` | Autoria do dono (2026-12-05) |
| 11 | Anúncios | `meta-ads*.ts` | ~1.100 linhas | Leitura e políticas da Meta | Autoria do dono (2026-12-05) |
| 12 | E-mail | `email.ts` | 370 linhas | Campanhas e descadastro | Autoria do dono (2026-12-05) |
| 13 | Interface | `src/app`, `src/components` | ~30.000 linhas | Já tem identidade Plugchat; menor risco jurídico por arquivo, maior custo | Autoria do dono (2026-12-05) |

Tamanho real do que ainda tem linhas em comum com o snapshot do FChat, por área, em [`AUDITORIA.md`](AUDITORIA.md#7-semelhança-medida-com-o-fchat): 125 arquivos, somando 13.904 linhas (27,0% de `src/`). Desse total, 6.024 estão em `src/app`, 2.928 nos textos de i18n, 1.719 em `src/server` (fora do motor), 1.209 no shadcn/ui (MIT de terceiros), 1.185 em componentes, 767 em utilitários e 72 na raiz. As linhas coincidem porque o mesmo autor escreveu os dois projetos — a declaração de autoria está em [`PROVENIENCIA.md`](PROVENIENCIA.md#declaração-de-autoria).

## 4. Estratégia de testes de paridade

- **Puros (1, 2, 3):** testes de entrada/saída, propriedades e limites. Rodam em milissegundos.
- **Com banco (4, 7, 9, 10):** PGlite em memória e clientes falsos da Meta, como os testes atuais já fazem. Cada módulo novo nasce com um arquivo `*.independent.test.ts` próprio.
- **Regressão de comportamento:** antes de trocar a implementação, rodar os testes existentes na implementação nova. Depois da troca, os mesmos testes precisam continuar verdes.
- **Build e tipos:** o aceite final de cada lote é `npx tsc --noEmit` e `npm run build`, porque as rotas do Next 16 dependem dos tipos gerados.

## 5. Riscos e controles

| Risco | Controle |
| --- | --- |
| Reconstrução "cosmética" (mesma estrutura, nomes trocados) | Revisão de contrato antes do código: a implementação nova parte do documento, não do arquivo antigo |
| Regressão silenciosa | Testes independentes + testes existentes + build em cada lote |
| Auto-update reintroduzir a origem | Controle obsoleto: a atualização automática foi removida; a instalação só muda quando quem administra aplica a versão manualmente |
| Perda de dados | Nenhuma migração de schema nesta fase; mudanças de banco só com migração aditiva |
| Pressa comercial | `NOTICE.md` e os termos apontam para o `LICENSE` (MIT + Commons Clause): uso interno permitido, revenda por terceiros não |

## 6. O que muda no produto

Nada visível na interface além da identidade: o objetivo é independência de implementação, não redesenho. As mudanças perceptíveis são o nome, os termos e o README, e a remoção da atualização automática: agora quem administra aplica cada versão manualmente.

## 7. Estado desta etapa (2026-12-07)

Feito:

- Auditoria completa em `AUDITORIA.md`.
- Identidade migrada: README, termos, i18n, metadados e guias.
- Atualização automática removida por completo: verificação de versão, workflow, tela de configurações e banner.
- Primeiro módulo reconstruído (`cleanGraph`) com testes independentes.
- Contrato do motor (`ENGINE-SPEC.md`).
- Lote de fundação reconstruído com testes independentes: `crypto.ts`, `login-guard.ts`, `config.ts`, `server/i18n.ts`, `lib/format.ts`, `lib/message.ts` e `lib/i18n/*` (locale, define, index, rich).
- Motor de automação reconstruído: `graph.ts`, `conditions.ts`, `actions.ts`, `answer.ts`, `lead.ts`, `validate.ts`, `compile.ts`, `ingest.ts`, `engine.ts` e `engine.test.ts` (reescrito do contrato, 27 testes).
- Sessão e interruptores reconstruídos: `session.ts` e `switches.ts`.
- Autoria declarada pelo dono: todo o restante de `src/` e `db/` é código próprio, não de terceiros.
- Verificação registrada em `AUDITORIA.md`: build, tipos, lint e a suíte completa passando.

Não feito, e por quê:

- `LICENSE`: atualizado em 2026-12-05 para `Software: Plugchat` e `Licensor: rickbritoof-sudo`, mantendo MIT + Commons Clause.
- Revisão jurídica dos termos: o texto atual descreve a situação real (uso interno + licença vigente); a redação final é decisão da Akane.
- Logos antigos em `docs/brand/fchat-*`: removidos (8 arquivos, nenhum referenciado); as capturas em `docs/img/` já foram renomeadas para `plugchat-*`.
- O snapshot do FChat (143 arquivos) não cobre todo o Plugchat; a comparação registra semelhança, não dívida.
