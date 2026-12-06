# Proveniência do código

Registro por módulo. "Original" significa escrito pelo dono do produto ou reimplementado para o Plugchat. "Terceiro" significa biblioteca de terceiros com licença própria.

## Declaração de autoria

Em 2026-12-05 o dono do produto declarou que todo o código atual de `src/` é de autoria própria, exceto o motor de automação, que veio do FChat. O motor foi reimplementado por completo neste repositório (`engine.ts` e seus módulos de apoio), e o último arquivo derivado dele — o teste antigo `engine.test.ts` — foi reescrito a partir do contrato em [`ENGINE-SPEC.md`](ENGINE-SPEC.md).

A comparação textual com o snapshot 1.1.1 do FChat continua registrada em [`AUDITORIA.md`](AUDITORIA.md#7-semelhança-medida-com-o-fchat), como medida de semelhança entre dois projetos do mesmo autor — não como prova de cópia de terceiros.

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
| `src/server/update.ts` | Original, alterado | 2026-12-05 | Origem da versão e nomes de workflow são do Plugchat |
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
| `src/server/engine/engine.ts` | **Original** | 2026-12-05 | Laço, gatilhos, janelas, retentativas e captura de dados |
| `src/server/engine/engine.test.ts` | **Original** | 2026-12-05 | Reescrito do contrato: 27 testes de comportamento do motor |
| `src/server/session.ts` | **Original** | 2026-12-05 | Mesmo cookie `sid`, mesma validade e mesma revogação por linha |
| `src/server/switches.ts` | **Original** | 2026-12-05 | Mesmos padrões por módulo, mesmos códigos de bloqueio e mesma auditoria |
| `src/server/**` (resto) | Original — autoria do dono | 2026-12-05 | Declarado pelo autor; IA, CRM, publicação, anúncios, Coordenador, e-mail e webhooks |
| `src/app/**`, `src/components/**` (exceto `ui/`) | Original — autoria do dono | 2026-12-05 | Telas e componentes do produto |
| `src/components/ui/**` | Terceiro — shadcn/ui (MIT) | — | Componentes padrão; licença própria, podem ser regerados pelo CLI |
| `db/migrations/**` | Original — autoria do dono | 2026-12-05 | Schema funcionalmente necessário; declarado pelo autor |
| `docs/img/plugchat-*.webp` | Captura do produto | 2026-12-05 | Telas da interface com identidade Plugchat; nomes migrados |
| `docs/brand/fchat-*` | Removido | 2026-12-05 | 8 logos da origem apagados; nenhum era referenciado |
| `.github/workflows/atualizar-plugchat.yml` | Original | 2026-12-05 | Substitui o workflow da origem |

## Como atualizar

- Ao substituir um módulo: mudar a linha para **Original**, com a data e o teste de paridade.
- Se algum trecho de terceiros for encontrado depois desta declaração: marcar como **Terceiro** ou **Derivado**, com a origem e a licença, sem apagar o crédito.
- A licença do repositório foi atualizada em 2026-12-05 para `Software: Plugchat` e `Licensor: rickbritoof-sudo`, mantendo MIT + Commons Clause.
