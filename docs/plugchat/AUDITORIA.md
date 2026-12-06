# Auditoria — Plugchat

Data: 2026-12-05. Base: `main` do repositório, commit `46850ee`.

## 1. Números do projeto

| Item | Valor |
| --- | --- |
| Arquivos em `src/` (ts, tsx, css, sql) | 391 |
| Linhas em `src/` | 51.583 |
| Arquivos em `src/server/` (sem testes) | 107 |
| Maior arquivo | `src/server/ai.ts` (1.276 linhas) |
| Migrações | 49 arquivos em `db/migrations` |
| Testes | 92 arquivos `*.test.ts` em `src/` |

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
| Logos FChat em `docs/brand/fchat-*` | `docs/brand/` | Médio | Corrigido: 8 arquivos removidos; nenhum era referenciado |

## 5. Referências de marca após esta etapa

| Antes | Depois |
| --- | --- |
| 156 ocorrências de `FChat`/`fchat`/`paidbyfacu` em 31 arquivos de `src`, `docs` e `.github` | Termos, README, guias, i18n, metadados, imagens e workflow sem a marca; os logos antigos foram removidos e não há mais arquivo de marca FChat no repositório |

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

Comparação feita em 2026-12-05 entre `src/` do Plugchat e o snapshot 1.1.1 de `paidbyfacu/fchat` (clone raso), depois dos lotes de fundação e do motor.

| Item | Valor |
| --- | --- |
| Linhas em `src/` | 51.583 |
| Linhas em comum com o snapshot upstream (piso) | 11.023 (21,4%) |
| Arquivos ainda não reimplementados | 126 |
| Linhas nesses arquivos (teto conservador) | 14.405 (27,9%) |

O número exato fica entre os dois: há arquivos antigos que já receberam muita coisa nova e arquivos novos que apenas repetem linhas comuns, como imports e SQL. Além disso, o snapshot usado na comparação tem 143 arquivos em `src/` e não cobre tudo o que o Plugchat tem hoje; por isso o piso é conservador. Quem decide arquivo por arquivo é [`PROVENIENCIA.md`](PROVENIENCIA.md); o número serve para dimensionar o trabalho, não para licenciar.

Arquivos pendentes por área (linhas totais dos arquivos ainda não reimplementados):

| Área | Arquivos | Linhas |
| --- | --- | --- |
| `src/app` (telas e rotas) | 53 | 6.024 |
| `src/lib/i18n/messages` | 10 | 2.928 |
| `src/server` (fora do motor) | 13 | 1.719 |
| `src/components/ui` (shadcn) | 19 | 1.209 |
| `src/components/mc` e outros | 17 | 1.185 |
| `src/lib` (fora do i18n) | 11 | 767 |
| `src/server/engine` | 1 | 501 |
| `src` (raiz) | 2 | 72 |

Os 1.209 linhas de `src/components/ui` são componentes padrão do shadcn/ui (licença MIT, de terceiros): não são criação do FChat e podem ser mantidos ou regerados pelo CLI do shadcn. A única linha restante em `src/server/engine` é o teste antigo `engine.test.ts`; o código de execução do motor já foi substituído.

Reimplementados nesta etapa (fora da contagem acima): `engine/{clean,graph,conditions,actions,answer,lead,validate,compile,ingest,engine}.ts`, `crypto.ts`, `login-guard.ts`, `config.ts`, `server/i18n.ts`, `session.ts`, `switches.ts`, `lib/format.ts`, `lib/message.ts` e `lib/i18n/{locale,define,index,rich}`.

Ordem de reconstrução, do maior risco jurídico para o menor:

1. **Motor de automação** (`src/server/engine`): regras de disparo, grafo, condições, atrasos, follow-up. **Substituído**, exceto o teste antigo.
2. **Sessão e troca de conta** (`session.ts`, `switch*.ts`): **Substituído**.
3. **Webhooks e ingestão** (`src/app/api/webhooks`, `engine/ingest.ts`): `engine/ingest.ts` substituído; faltam as rotas.
4. **Atendente de IA** (`src/server/ai`).
5. **CRM, contatos, funil e consultas** (`crm.ts`, `contact-*.ts`, `queries.ts`).
6. **Publicação e agendamento** (`posts-*.ts`, `threads-*.ts`, `facebook.ts`).
7. **Anúncios** (`meta-ads*.ts`).
8. **API do Coordenador e MCP** (`coordinator*.ts`, `mcp.ts`).
9. **E-mail** (`email.ts`).
10. **Textos de interface** (`src/lib/i18n/messages`).
11. **Telas e componentes** (`src/app`, `src/components/mc`): por último, porque a experiência já é Plugchat e a reescrita visual não é prioridade.

## 8. Riscos

- **O maior risco não é visual, é jurídico**: publicar o produto como software próprio enquanto 126 arquivos derivados (≈14,4 mil linhas) existirem cria exposição sob a Commons Clause. O uso interno, sem cobrar pelo software, é permitido hoje.
- **Reconstrução sem testes de comportamento vira regressão silenciosa.** Cada módulo substituído precisa de testes escritos a partir do comportamento observado, não copiados dos testes de origem.
- **Auto-update reintroduz o código de origem.** Já neutralizado, mas qualquer instalação antiga que ainda rode o workflow antigo precisa ser apontada para o repositório novo ou ter o workflow desativado.
- **Dados**: nada nesta etapa toca o banco de produção.

## 9. Resultado desta etapa

| Ação | Estado |
| --- | --- |
| Auditoria de código, licença e dependências | Concluída |
| Migração de identidade (README, termos, i18n, metadados, guias, workflow) | Concluída |
| Remoção da dependência do repositório de origem no auto-update | Concluída |
| Remoção dos logos FChat não referenciados | Concluída (8 arquivos) |
| Lote de fundação reimplementado com testes independentes | Concluída: `crypto`, `login-guard`, `config`, `server/i18n`, `format`, `message` e `lib/i18n/*` |
| Motor de automação reimplementado | Concluída: `clean`, `graph`, `conditions`, `actions`, `answer`, `lead`, `validate`, `compile`, `ingest` e `engine` |
| Sessão e interruptores reimplementados | Concluída: `session.ts` e `switches.ts` |
| Mapa medido do código ainda derivado | Concluído: 126 arquivos, 14.405 linhas (27,9%), por área |
| Primeiro módulo reconstruído (`cleanGraph`) com testes independentes | Concluída |
| Contrato do motor (`ENGINE-SPEC.md`) | Concluído |
| Reconstrução dos demais módulos | Em andamento, 22 arquivos substituídos e 126 pendentes |

Registro por arquivo em [`PROVENIENCIA.md`](PROVENIENCIA.md). Plano e critérios de aceite em [`PLANO-RECONSTRUCAO.md`](PLANO-RECONSTRUCAO.md).

## 10. Verificação desta etapa (2026-12-05)

| Comando | Resultado |
| --- | --- |
| `npm run build` | OK: 144 páginas e todas as rotas compiladas |
| `npx tsc --noEmit` | OK, sem erros |
| `npm run lint` | 0 erros, 93 avisos pré-existentes |
| `npx vitest run --pool=threads --no-file-parallelism` | 91 arquivos, 738 testes, todos passando (11min22s) |

Nesta máquina Windows, o build e a suíte precisam de workers reduzidos (`CIRCLE_NODE_TOTAL=1` e `--no-file-parallelism`): com a memória livre baixa, os workers do Next e do Vitest morrem por OOM antes de rodar os testes. Não havia linha de base verde anterior para comparar; a primeira execução da suíte falhou por memória, não por teste.
