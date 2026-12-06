# Proveniência do código

Registro por módulo. "Derivado" significa que o arquivo veio do FChat, mesmo que já não mencione a marca. "Original" significa escrito para o Plugchat, sem correspondência estrutural com o projeto de origem.

| Módulo / arquivo | Estado | Data | Observação |
| --- | --- | --- | --- |
| `README.md` | Original | 2026-12-05 | Reescrito para o Plugchat |
| `TERMS.md`, `src/lib/terms.ts` | Original | 2026-12-05 | Termos do uso interno, com aviso de licença |
| `NOTICE.md` | Original | 2026-12-05 | Aviso legal de origem e de marcas |
| `docs/plugchat/AUDITORIA.md` | Original | 2026-12-05 | Auditoria técnica e de licenças |
| `docs/plugchat/PLANO-RECONSTRUCAO.md` | Original | 2026-12-05 | Plano e critérios de aceite |
| `docs/plugchat/ENGINE-SPEC.md` | Original | 2026-12-05 | Contrato de comportamento do motor |
| `src/components/mc/logo.tsx`, `docs/brand/plugchat/*` | Original | anterior | Identidade Plugchat |
| `src/lib/repo.ts` | Original | 2026-12-05 | Repositório de versões configurável |
| `src/lib/update-workflow.ts` | Original | 2026-12-05 | Workflow próprio, sem o repositório de origem |
| `src/server/update.ts` | Derivado, alterado | 2026-12-05 | Estrutura de origem; origem da versão e nomes de workflow já são do Plugchat |
| `src/server/engine/clean.ts` | **Original** | 2026-12-05 | Reimplementado a partir do contrato; mesma API pública |
| `src/server/engine/clean.independent.test.ts` | Original | 2026-12-05 | Testes de comportamento |
| `src/server/crypto.ts` | **Original** | 2026-12-05 | Reimplementado do contrato observável; mesmos formatos de token, hash e assinatura |
| `src/server/crypto.independent.test.ts` | Original | 2026-12-05 | Cifra, senha, comparação e assinatura da Meta |
| `src/server/login-guard.ts` | **Original** | 2026-12-05 | Reimplementado; mesmos limites e mesmas tabelas |
| `src/server/login-guard.independent.test.ts` | Original | 2026-12-05 | Limites por IP, limite global, limpeza e concorrência |
| `src/server/config.ts` | **Original** | 2026-12-05 | Reimplementado com um descritor por provedor; mesmas chaves e variáveis |
| `src/server/config.independent.test.ts` | Original | 2026-12-05 | Segredos gerados, apps da Meta e configurações |
| `src/server/i18n.ts` | **Original** | 2026-12-05 | Mesmas funções de idioma por página e por requisição |
| `src/lib/format.ts` | **Original** | 2026-12-05 | Tempo relativo, números, prazo e janela de 24 h |
| `src/lib/format.independent.test.ts` | Original | 2026-12-05 | Limites de tempo, arredondamento e textos de escopo |
| `src/lib/message.ts` | **Original** | 2026-12-05 | Validação de mensagem com os mesmos limites e a mesma ordem de erros |
| `src/lib/message.independent.test.ts` | Original | 2026-12-05 | Limites, URLs, botões e ordem dos problemas |
| `src/lib/i18n/locale.ts` | **Original** | 2026-12-05 | Escolha de idioma, formatação, plural e aspas |
| `src/lib/i18n/locale.independent.test.ts` | Original | 2026-12-05 | Accept-Language, cookie, placeholders e plural |
| `src/lib/i18n/define.ts`, `index.ts`, `rich.tsx` | **Original** | 2026-12-05 | Registro de textos e marcações; comportamento equivalente |
| `src/lib/i18n/registry.independent.test.ts` | Original | 2026-12-05 | Registro por idioma e renderização das marcações |
| `src/server/engine/graph.ts` | **Original** | 2026-12-05 | Tipos e tradução para mensagens; mesmas exportações e mesmos payloads |
| `src/server/engine/conditions.ts`, `actions.ts`, `answer.ts`, `lead.ts` | **Original** | 2026-12-05 | Peças de banco e puras reimplementadas do comportamento |
| `src/server/engine/validate.ts`, `compile.ts` | **Original** | 2026-12-05 | Validação e wizard; mesmos códigos de problema e mesmo grafo gerado |
| `src/server/engine/ingest.ts` | **Original** | 2026-12-05 | Mesmas chaves de deduplicação e mesmo formato de evento |
| `src/server/engine/core.independent.test.ts` | Original | 2026-12-05 | Payloads, tradução, validação, ingestão, lead/resposta e compilação |
| `src/server/engine/engine.ts` | **Original** | 2026-12-05 | Laço, gatilhos, janelas, retentativas e captura de dados; testes do motor passando |
| `src/server/engine/engine.test.ts` | Derivado | - | Teste antigo do motor; a reescrever |
| `src/server/session.ts` | **Original** | 2026-12-05 | Mesmo cookie `sid`, mesma validade e mesma revogação por linha |
| `src/server/switches.ts` | **Original** | 2026-12-05 | Mesmos padrões por módulo, mesmos códigos de bloqueio e mesma auditoria |
| `src/server/**` (resto) | Derivado | — | A substituir |
| `src/app/**`, `src/components/**` (resto) | Derivado | — | Interface já com identidade Plugchat; licença ainda derivada |
| `db/migrations/**` | Derivado | — | Schema é funcionalmente necessário; registrar como derivado |
| `docs/img/plugchat-*.webp` | Captura do produto | 2026-12-05 | Telas da interface com identidade Plugchat; nomes migrados |
| `docs/brand/fchat-*` | Removido | 2026-12-05 | 8 logos da origem apagados; nenhum era referenciado |
| `.github/workflows/atualizar-plugchat.yml` | Original | 2026-12-05 | Substitui o workflow da origem |

## Como atualizar

- Ao substituir um módulo: mudar a linha para **Original**, com a data e o nome do teste de paridade.
- Ao alterar um arquivo derivado sem substituir: marcar **Derivado, alterado** — isso não reduz a obrigação da Commons Clause.
- Ao remover um derivado: apagar a linha e registrar em `AUDITORIA.md`.

Nenhuma linha deste arquivo altera a licença. A licença que vale para cada arquivo derivado é a do `LICENSE`.
