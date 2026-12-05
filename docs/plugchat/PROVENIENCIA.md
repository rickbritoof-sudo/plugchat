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
| `src/server/engine/*` (resto) | Derivado | — | A substituir |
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
