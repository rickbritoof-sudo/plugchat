# Auditoria — Plugchat

Data: 2026-12-05. Base: `main` do repositório, commit `46850ee`.

## 1. Números do projeto

| Item | Valor |
| --- | --- |
| Arquivos em `src/` (ts, tsx, css, sql) | 383 |
| Linhas em `src/` | 50.556 |
| Arquivos em `src/server/` (sem testes) | 107 |
| Maior arquivo | `src/server/ai.ts` (1.276 linhas) |
| Migrações | 49 arquivos em `db/migrations` |
| Testes | 84 arquivos `*.test.ts` em `src/` |

## 2. Licença atual

`LICENSE`: **MIT + Commons Clause v1.0**, com `Software: FChat`, `Licensor: paidbyfacu`, ano 2026.

Efeito prático:

| Uso | Permitido |
| --- | --- |
| Usar, copiar, modificar, distribuir | Sim |
| Usar no próprio negócio, sem cobrar pelo software | Sim |
| Vender o software, uma cópia modificada ou hospedagem/suporte cujo valor principal seja ele | **Não** |
| Remover o aviso de licença do código derivado | **Não** |

Renomear, trocar logo ou reescrever telas não remove a condição. Só a substituição por código independente remove.

## 3. O que já estava com identidade Plugchat

- `src/components/mc/logo.tsx`: símbolo e nome Plugchat.
- `docs/brand/plugchat/`: 5 SVGs da marca.
- `DESIGN.md`, `PRODUCT.md`, `AGENTS.md`: identidade, tom e regras de produto.
- `src/app/[lang]/layout.tsx`: título `Plugchat`.
- API do Coordenador e MCP já usam nomes `plugchat_*` e `PLUGCHAT_COORDINATOR_SECRET`.

Ou seja: a camada visível já foi renomeada antes desta auditoria. O que restava era o que não aparece na tela — e é justamente o que decide a licença.

## 4. Dependências herdadas críticas

| Dependência | Onde | Risco | Situação |
| --- | --- | --- | --- |
| Atualização automática puxando `paidbyfacu/fchat` | `src/server/update.ts`, `src/lib/update-workflow.ts`, `next.config.ts` | **Alto**: sobrescrevia o repositório com o código de origem, reintroduzindo a implementação e a marca | Corrigido nesta etapa: aponta para `rickbritoof-sudo/fchat`, configurável por `PLUGCHAT_REPO` |
| Workflow `actualizar-fchat.yml` | `.github/` (ausente no clone; criado pelo painel) | Alto: mesmo efeito acima | Substituído por `atualizar-plugchat.yml` |
| Nome do pacote `fchat` | `package.json` | Médio: metadados e versão comparada com a origem | Corrigido: `plugchat`, versão 2.0.0 |
| Cookie `fchat_lang` | `src/lib/i18n/locale.ts` | Baixo | Corrigido: `plugchat_lang` (preferência de idioma reinicia) |
| Prefixo de token `fchat-` | `src/server/config.ts` | Baixo | Corrigido: `plugchat-` |
| Cópia das telas em `docs/img/plugchat-*.webp` | `docs/` | Baixo | Corrigido: arquivos renomeados e referências do guia ajustadas; as imagens mostram a interface já com a identidade Plugchat e serão refeitas quando a interface mudar |
| Logos FChat em `docs/brand/fchat-*` | `docs/brand/` | Médio | **Pendente**: nenhum arquivo os referencia; apagar quando a remoção for autorizada |

## 5. Referências de marca após esta etapa

| Antes | Depois |
| --- | --- |
| 156 ocorrências de `FChat`/`fchat`/`paidbyfacu` em 31 arquivos de `src`, `docs` e `.github` | Termos, README, guias, i18n, metadados, imagens e workflow sem a marca; restam apenas os logos antigos em `docs/brand/fchat-*`, que não são referenciados |

## 6. Terceiros (licenças compatíveis com uso comercial)

Fonte: `package-lock.json`, 806 pacotes resolvidos.

| Licença | Pacotes |
| --- | --- |
| MIT | 669 |
| ISC | 42 |
| Apache-2.0 | 39 (+4 combinados) |
| BSD-2-Clause / BSD-3-Clause | 21 |
| MPL-2.0 | 13 (`lightningcss` e binários — CSS em build) |
| LGPL-3.0-or-later | 10 (+4 combinados) (`sharp`/`libvips` para imagem) |
| CC-BY-4.0 | 1 (`caniuse-lite`, dados) |
| CC0-1.0 / 0BSD / BlueOak-1.0.0 / Python-2.0 | 6 |
| Sem campo de licença | 1 |

Nenhuma dependência usa GPL/AGPL. MPL-2.0 exige publicar alterações **dos arquivos desses pacotes**, que não são modificados. LGPL do `libvips` só impõe obrigações de relink se houver distribuição de binário; o uso como SaaS não distribui. Nada aqui impede uso comercial.

## 7. O que precisa ser reconstruído

Todo o código derivado, por ordem de exposição e risco:

1. **Motor de automação** (`src/server/engine`, ~2.000 linhas): regras de disparo, grafo, condições, atrasos, follow-up. É o núcleo de valor do produto.
2. **Sessão, criptografia e configuração** (`session.ts`, `config.ts`, `crypto`): segurança e persistência de segredos.
3. **Webhooks e ingestão** (`webhooks/*`, `engine/ingest.ts`): verificação de assinatura, idempotência, normalização.
4. **Publicação e agendamento** (`posts-*.ts`, `threads-*.ts`, `facebook.ts`).
5. **Atendente de IA** (`src/server/ai/*`): prompts, aprendizados, skills, follow-up, comentários.
6. **CRM, contatos, funil** (`crm.ts`, `contact-*.ts`, `queries.ts`).
7. **Anúncios** (`meta-ads*.ts`).
8. **API do Coordenador e MCP** (`coordinator*.ts`, `mcp.ts`).
9. **E-mail** (`email.ts`).
10. **Interface** (`src/app`, `src/components`): por último, porque a experiência já é Plugchat e a reescrita visual não é prioridade.

## 8. Riscos

- **O maior risco não é visual, é jurídico**: qualquer publicação do produto como software próprio enquanto 50 mil linhas derivadas existirem cria exposição sob a Commons Clause.
- **Reconstrução sem testes de comportamento vira regressão silenciosa.** Cada módulo substituído precisa de testes escritos a partir do comportamento observado, não copiados dos testes de origem.
- **Auto-update reintroduz o código de origem.** Já neutralizado, mas qualquer instalação antiga que ainda rode o workflow antigo precisa ser apontada para o repositório novo ou ter o workflow desativado.
- **Dados**: nada nesta etapa toca o banco de produção.

## 9. Resultado desta etapa

| Ação | Estado |
| --- | --- |
| Auditoria de código, licença e dependências | Concluída |
| Migração de identidade (README, termos, i18n, metadados, guias, workflow) | Concluída |
| Remoção da dependência do repositório de origem no auto-update | Concluída |
| Primeiro módulo reconstruído (`cleanGraph`) com testes independentes | Concluída |
| Contrato do motor (`ENGINE-SPEC.md`) | Iniciado |
| Reconstrução dos demais módulos | Pendente, na ordem do plano |

Registro por arquivo em [`PROVENIENCIA.md`](PROVENIENCIA.md). Plano e critérios de aceite em [`PLANO-RECONSTRUCAO.md`](PLANO-RECONSTRUCAO.md).

## 10. Verificação desta etapa (2026-12-05)

| Comando | Resultado |
| --- | --- |
| `npm run build` | OK: 144 páginas e todas as rotas compiladas |
| `npx tsc --noEmit` | OK, sem erros |
| `npm run lint` | 0 erros, 93 avisos pré-existentes |
| `npx vitest run --pool=threads --no-file-parallelism` | 84 arquivos, 661 testes, todos passando (11min41s) |

Nesta máquina Windows, o build e a suíte precisam de workers reduzidos (`CIRCLE_NODE_TOTAL=1` e `--no-file-parallelism`): com a memória livre baixa, os workers do Next e do Vitest morrem por OOM antes de rodar os testes. Não havia linha de base verde anterior para comparar; a primeira execução da suíte falhou por memória, não por teste.
