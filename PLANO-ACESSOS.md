# Plugchat: acessos, planos e agência

Planejamento. Nada aqui foi aplicado ao código: este documento decide o modelo antes da
primeira migração. Ele responde três perguntas: o que o mLabs faz e por que funciona, o que
do modelo deles serve para o Plugchat, e como transformar o painel de um dono só em um
produto com login separado, limites por plano e um modo agência.

Base atual: `main` em `dbfc978`, 51 migrações, 48 tabelas, todas as consultas filtradas por
`user_id`. O `PRODUCT.md` já diz "agências configuram contas para vários clientes", mas o
banco não tem organização, marca, convite nem plano. A distância entre o que o produto
promete e o que o schema permite é o assunto deste plano.

---

## 1. O que o mLabs faz (evidência)

Fonte pública: páginas de planos, agências e integrações em `mlabs.com.br`, Central de Ajuda
em `ajuda.mlabs.com.br`, e o comportamento do app em `appsocial.mlabs.io` (redireciona para
`accounts.mlabs.io`). Rotulagem conforme o método: **visto** = está na página, com trecho;
**inferido** = dedução; **desconhecido** = atrás de login.

| Achado | Rótulo | Onde |
|---|---|---|
| A cobrança é por **marca**, não por usuário: "R$ 29,90/mês, por marca" | visto | página de preços |
| Marca = uma empresa, cliente ou unidade de franquia; **1 perfil por rede** dentro dela | visto | FAQ de planos |
| **Usuários e funcionalidades ilimitados**; a diferença entre planos é só o ciclo (mensal/anual) e a quantidade de marcas | visto | artigo "Qual a diferença dos planos" |
| Convidados custam **zero**: "convidar funcionários, clientes ou parceiros … sem custo adicional" | visto | artigo de usuários convidados |
| Permissão é **por funcionalidade × nível × perfil**: Conexão de canais, Agendar/Calendário, Relatórios, Gestão de Tarefas e Ads; cada uma em Acesso total ou Somente leitura | visto | artigo de usuários convidados |
| "Acesso total" pode ser estendido a **perfis criados no futuro**; senão, permissão personalizada por perfil | visto | idem |
| Se o convidado já tem conta mLabs, o sistema reconhece e reaproveita: **login global, vínculo por convite** | visto | idem |
| Três superfícies: plataforma, **Portal do Cliente white label** e **link de aprovação por WhatsApp sem login** | visto | página de agências + artigos |
| Workflow de criação/aprovação com histórico e responsáveis | visto | página de agências |
| **Grupos de perfis** para agendar o mesmo post em vários clientes de uma vez | visto | artigo de grupos de perfis |
| Relatórios white label com logo da agência, envio recorrente, portal do cliente | visto | página de agências |
| Gerente de conta e WhatsApp a partir de **10 marcas** | visto | tabela de planos |
| IA transversal: legenda, melhores horários, análise de mercado, análise de concorrentes | visto | página de IA |
| "Gerenciar tarefas pela sua IA favorita" (integração com assistentes) | visto | artigo de Gestão de Tarefas |
| Rotas internas do app, nomes de endpoints, formato das tabelas deles | desconhecido | atrás de login |

O que sustenta o modelo deles, em uma frase: **cobram por cliente atendido e liberam tudo,
porque o custo marginal de mais um usuário é zero e o valor cresce com a carteira.** O gate
não é a funcionalidade — é o tamanho da operação. Isso empurra o cliente para cima (mais
marcas, desconto progressivo, gerente dedicado) em vez de fazê-lo brigar por feature.

Ponto que quase ninguém copia e é o coração do produto deles: **o cliente final nunca precisa
entrar na plataforma.** Recebe link de aprovação e portal de relatório. A agência opera; o
cliente confere. É isso que permite vender para agência sem treinar o cliente dela.

---

## 2. O que aproveitar e o que descartar

**Aproveitar**

1. **Login global + vínculo por convite.** Uma pessoa, uma conta; N organizações. É o que
   permite o mesmo designer atender três agências sem três senhas.
2. **Cobrar por marca (cliente), não por assento.** Usuário ilimitado com permissão
   escopada. Barato de vender, impossível de burlar por convite.
3. **Permissão por módulo × nível × marca.** Já validado por eles; evita o "convidado que
   viu a carteira inteira".
4. **Portal do cliente white label + link de aprovação sem login.** Duas superfícies leves
   que resolvem o gargalo real da agência (aprovação no WhatsApp).
5. **Grupos de marcas para ação em lote** (agendar, relatório, publicar). Multiplica o valor
   da carteira sem aumentar o trabalho.
6. **Aprovação como estrutura, não como mensagem**: estado, responsável, histórico.

**Descartar (ou adaptar)**

1. **Tudo incluso em todos os planos.** O mLabs pode porque é ferramenta de agendamento há
   10 anos. Aqui o pedido é vender "só automações" como entrada — então precisamos de
   **pacotes de módulos**, que eles não têm. É a nossa diferença comercial, não um defeito.
2. **Marca deles = perfil.** Marca lá é 1 Instagram + 1 Facebook. Aqui `ig_accounts` já é o
   perfil; a marca precisa ser o **cliente** que agrupa vários canais — o `brand_kits` já
   aponta nessa direção.
3. **Cobrança só anual com Pix para chegar no preço de vitrine.** Não copiar o número;
   copiar a lógica de desconto progressivo por volume.
4. **Um único tipo de conta.** O Plugchat precisa de dois modos explícitos (pessoal e
   agência) porque a IA atendente é o produto principal e serve os dois públicos.

---

## 3. Vocabulário (fixar antes de codar)

| Termo | Significado no Plugchat | Equivalente mLabs |
|---|---|---|
| **Pessoa** (`users`) | login global, e-mail único, uma senha | usuário mLabs |
| **Organização** (`orgs`) | conta de cobrança e de dados; dono do plano | conta mLabs |
| **Marca** (`brands`) | cliente da agência, ou a própria pessoa no modo pessoal | marca |
| **Canal** (`ig_accounts`) | Instagram, Facebook, WhatsApp, Threads conectado a uma marca | perfil |
| **Vínculo** (`org_members`) | pessoa × organização × papel × marcas permitidas | usuário convidado |
| **Papel** | dono, admin, editor, aprovador, leitor | permissões deles |
| **Módulo** | Atendimento/IA, Automações, Funil, Posts, Anúncios, Estúdio, Relatórios | funcionalidades |
| **Plano** | conjunto de módulos + limites | assinatura por marca |
| **Portal** | superfície read-only do cliente da agência | portal do cliente |

Regra de ouro: **pessoa não tem dados; organização tem.** Tudo que hoje pende de `user_id`
passa a pender de `org_id`, e o que é do cliente pende de `brand_id`.

---

## 4. Os dois modos

Uma organização tem `kind = 'personal' | 'agency'`. O código é o mesmo; muda o que aparece
e o que é permitido.

### Modo pessoal / IA

Para quem vende sozinho: infoprodutor, loja, clínica, prestador.

- 1 organização, 1 marca implícita (criada junto, invisível como conceito).
- 1 pessoa; convite desligado.
- Módulos típicos: Atendimento IA + Automações + Funil + Posts.
- Onboarding curto: o `/setup` de hoje já é isso — só passa a criar org + marca + vínculo
  dono em vez de um usuário solto.
- Sem portal, sem white label, sem grupos.
- Limite duro por canais e por respostas de IA no mês.

### Modo agência / agentes IA

Para quem atende vários clientes.

- N marcas, troca de marca no topo (seletor com cor e nome).
- Convidados com papel e permissão por módulo e por marca.
- Portal do cliente por marca, com identidade da agência.
- Aprovação por link, sem login.
- Grupos de marcas para agendar/publicar/relatar em lote.
- **Um agente de IA por marca** (persona, base de conhecimento, tom, WhatsApp próprio) e um
  **coordenador de carteira** que enxerga todas as marcas: alertas, comparativo, relatório.
- Limites por número de marcas, canais e volume de IA.

O modo pessoal é um caso particular do modo agência com N=1 e superfícies escondidas. Isso
evita dois produtos, duas bases de código e duas equipes.

### Como o modo é escolhido

Na criação da conta: uma tela com duas frases ("vou atender a minha própria marca" / "vou
atender clientes"). Gravável depois — org pessoal pode virar agência, nunca o contrário sem
migração de dados.

---

## 5. As superfícies (respondendo "teria que ter outro painel?")

Não é outro produto. São **quatro superfícies** sobre o mesmo banco, cada uma com seu
conjunto de telas e seu nível de permissão:

1. **Plataforma** — o app de hoje (`/pt/inbox`, `/funil`, `/posts`, `/atendente`, …). É onde
   a agência opera. Só entra quem tem vínculo com a organização.
2. **Administração da agência** (`/agencia`) — dentro do app, visível só para dono/admin:
   marcas, equipe e convites, permissões, plano e uso, chaves de API, white label. É o
   "painel de agência" que a pergunta pede. Não separa login: separa **permissão**.
3. **Portal do cliente** (`/portal/[marca]`) — superfície própria, leve, read-only:
   calendário, posts para aprovar, relatórios, contatos do funil (se liberado). Identidade
   visual da agência (white label). Login próprio por link mágico, sem senha. Não vê inbox,
   não vê tokens, não vê outras marcas.
4. **Link de aprovação** (`/aprovacao/[token]`) — página pública, sem login, que mostra um
   post e dois botões: aprovar ou pedir ajuste. Expira. É o que substitui a thread de
   WhatsApp.

E um quinto, interno, que **não é vendido**:

5. **Admin da plataforma** (`/admin`) — dono do Plugchat: organizações, planos, assinaturas,
   uso, bloqueio, cupons, logs. Separado por rota e por flag de superadmin. Nunca é acessível
   por convite.

Resumo: **um login, três superfícies de cliente, um painel interno.** O erro caro seria criar
um segundo app para agência — duplicaria automação, IA, fila de publicação e webhooks.

---

## 6. Planos, módulos e limites

### Eixos

- **Módulos** (ligável/desligável): `inbox` (atendimento + IA), `automations`, `crm` (funil),
  `posts` (criador, calendário, publicação), `ads` (anúncios), `studio` (estúdio de marca),
  `reports` (painel e relatórios), `portal` (portal do cliente), `api` (coordenador/MCP).
- **Limites** (contados): `brands`, `channels`, `seats` (0 = ilimitado), `ai_replies_month`,
  `posts_month`, `automations_active`, `storage_mb`.

### Matriz proposta (hipótese comercial, calibrar com dados)

| Plano | Módulos | Marcas | Canais/marca | Usuários | IA/mês | Posts/mês |
|---|---|---|---|---|---|---|
| **Automações** (entrada) | inbox, automations | 1 | 2 | 2 | 1.000 | — |
| **Completo** | + crm, posts, reports | 1 | 5 | 5 | 3.000 | 150 |
| **Agência 3** | todos | 3 | 5 | ilimitado | 3.000/marca | 150/marca |
| **Agência 10** | todos + portal + white label | 10 | 5 | ilimitado | 3.000/marca | 150/marca |
| **Agência Pro** | todos + api + portal + white label | 25 | 10 | ilimitado | 5.000/marca | 300/marca |

Preço de partida sugerido (validar antes de publicar): Automações R$ 97, Completo R$ 197,
Agência 3 R$ 397, Agência 10 R$ 897, Pro R$ 1.797. Add-ons: marca extra R$ 79, canal extra
R$ 29, pacote +1.000 respostas IA R$ 39, white label R$ 149, API R$ 99.

O mLabs ancora em R$ 29,90/marca/mês (anual, Pix) porque vende calendário. Aqui o valor está
na IA que atende e no funil que fecha — por isso a marca é mais caro e o pacote de entrada
existe: o cliente entra pelo atendente, cresce para o completo, escala para agência.

### Regras de limite

- **Branding de limite**: 80% avisa no painel; 100% bloqueia a ação, nunca apaga dado.
- **Downgrade**: marcas excedentes viram somente leitura até o cliente escolher quais manter.
- **Upgrade**: efeito imediato, cobrança proporcional (ou no próximo ciclo, decidir).
- **Trial**: 14 dias, plano Completo, 1 marca, sem cartão. No fim, cai para Automações com
  dados preservados; nada é excluído.

---

## 7. Schema proposto (esboço, não aplicado)

```sql
-- Organização: a conta de cobrança e o contêiner de dados.
create table orgs (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('personal','agency')),
  name text not null,
  slug text not null unique,
  created_by uuid not null references users(id),
  created_at timestamptz not null default now()
);

-- Vínculo: quem entra, com qual papel, em quais marcas.
create table org_members (
  org_id uuid not null references orgs(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role text not null check (role in ('owner','admin','editor','approver','viewer')),
  status text not null default 'active' check (status in ('invited','active','suspended')),
  invited_by uuid references users(id),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);

-- Marca: o cliente cobrado. No modo pessoal existe uma só, oculta.
create table brands (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs(id) on delete cascade,
  name text not null,
  color text not null default '#111111',
  status text not null default 'active' check (status in ('active','read_only','archived')),
  created_at timestamptz not null default now()
);

-- Canal ligado a uma marca (substitui o vínculo implícito user_id -> ig_accounts).
alter table ig_accounts add column org_id uuid references orgs(id);
alter table ig_accounts add column brand_id uuid references brands(id);

-- Permissão explícita quando o papel não basta: módulo x nível x marca.
create table member_grants (
  org_id uuid not null,
  user_id uuid not null,
  brand_id uuid references brands(id) on delete cascade, -- null = todas
  module text not null,     -- inbox | automations | crm | posts | ads | studio | reports
  level text not null check (level in ('none','read','write','approve')),
  primary key (org_id, user_id, brand_id, module)
);

-- Plano e assinatura.
create table plans (
  code text primary key,
  name text not null,
  modules text[] not null,
  limits jsonb not null,          -- {"brands":3,"channels":5,"seats":0,"ai_month":3000}
  price_month_cents int not null,
  price_year_cents int not null
);

create table subscriptions (
  org_id uuid primary key references orgs(id) on delete cascade,
  plan_code text not null references plans(code),
  status text not null check (status in ('trialing','active','past_due','canceled')),
  cycle text not null check (cycle in ('month','year')),
  current_period_end timestamptz not null,
  gateway text,
  gateway_ref text,
  created_at timestamptz not null default now()
);

-- Uso: uma linha por org/marca/métrica/período.
create table usage_counters (
  org_id uuid not null references orgs(id) on delete cascade,
  brand_id uuid references brands(id) on delete cascade,
  metric text not null,
  period date not null,
  value bigint not null default 0,
  primary key (org_id, brand_id, metric, period)
);

-- Convites nominais (o convidado pode nunca ter entrado antes).
create table invitations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs(id) on delete cascade,
  email text not null,
  role text not null,
  brand_ids uuid[] not null default '{}',
  token_hash text not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz
);

-- Portal do cliente e aprovação por link.
create table portal_links (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  email text,
  token_hash text not null unique,
  expires_at timestamptz,
  last_seen_at timestamptz
);

create table approval_links (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references social_posts(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  decision text check (decision in ('approved','changes')),
  decided_at timestamptz,
  note text
);
```

Notas de desenho:

- `orgs` nasce 1:1 com `users` no backfill e `brands` nasce de cada `ig_accounts` do dono.
  Nada de dado some; só ganha pai.
- `user_id` continua nas tabelas durante a transição como **dono de registro**, mas toda
  leitura passa a ser por `org_id`/`brand_id`.
- `brand_kits` já liga contas a uma marca de estúdio: vira a base de `brands` em vez de
  entidade paralela.
- `coordinator_keys` ganha `org_id` e `brand_ids`; hoje a chave é da pessoa, precisa ser da
  organização para o coordenador operar carteira.
- `sessions` ganha `org_id` ativa (a troca de organização não troca login).

---

## 8. Como aplicar sem reescrever 392 consultas

O caminho barato é um **resolvedor de escopo** único.

1. `getScope()` lê a sessão, resolve org ativa, vínculo, papel e marcas permitidas, e devolve
   `{ orgId, role, brandIds, accountIds, can(module, action, brandId) }`. Cacheado por request,
   como `sessionUser` já é.
2. O layout do app chama `getScope()`; sem vínculo, redireciona.
3. As consultas que hoje fazem `join ig_accounts on … where ig_accounts.user_id = $uid`
   passam a fazer `where ig_accounts.id = any($accountIds)`. É a mesma forma de query com
   outro filtro — 392 referências viram uma varredura mecânica, não um redesenho.
4. Ações de servidor passam por `assertCan(scope, "posts", "write", brandId)` antes de
   qualquer escrita, e por `assertWithinLimit(scope, "posts_month")` antes de criar.
5. Webhooks e cron não têm sessão: resolvem o escopo pelo `ig_account_id` da linha e usam a
   mesma `assertCan` com um escopo de sistema.

Teste que prova o isolamento (obrigatório antes de qualquer deploy): duas organizações, dois
donos, um convidado em cada; nenhuma rota devolve, conta, contador ou URL de arquivo da outra.
Inclui listagens, busca, exportação CSV, links de mídia e respostas da API do coordenador.

---

## 9. Migração do estado atual (fase a fase)

Cada fase entrega algo funcionando. Nenhuma quebra o modo de hoje.

**F0 — Inventário (1 dia)**
Mapear todas as leituras por `user_id`, rotas, chaves de API e cron. Congelar a lista.
Aceite: planilha/arquivo com arquivo → função → tabela → filtro atual.

**F1 — Schema e backfill (2–3 dias)**
Criar `orgs`, `org_members`, `brands`, colunas `org_id`/`brand_id` em `ig_accounts`.
Backfill: 1 org por usuário, 1 marca por usuário, vínculo `owner`. Sessão ganha org ativa.
Nenhuma tela muda.
Aceite: contagens batem (orgs = users ativos, brands = users com conta, canais ligados).

**F2 — Escopo em todas as telas (3–5 dias)**
`getScope()` + troca dos filtros + `assertCan` nas escritas. Mantém `user_id` como legado.
Aceite: o teste de isolamento passa; a suíte atual (vitest) continua verde.

**F3 — Planos, limites e painel da agência (1 semana)**
`plans`, `subscriptions`, `usage_counters`, `assertWithinLimit`. Tela `/agencia` com marcas,
equipe, plano e uso. Admin interno mínimo (`/admin`) para atribuir plano manualmente.
Aceite: criar a 4ª marca num plano de 3 é bloqueado com mensagem clara; contador de IA sobe
a cada resposta e zera no ciclo.

**F4 — Convidados e permissões (1 semana)**
`invitations`, `member_grants`, convite por e-mail, permissão por módulo × marca, auditoria
de quem viu/fez o quê. Reaproveita o login existente (a pessoa que já tem conta entra direto).
Aceite: convidado com `posts: write` só em uma marca vê apenas aquela marca no seletor.

**F5 — Portal do cliente e aprovação por link (1 semana)**
`portal_links`, `approval_links`, rotas `/portal/[slug]` e `/aprovacao/[token]`, e-mail/WhatsApp
com o link. Portal read-only, sem inbox e sem tokens.
Aceite: dono aprova um post pelo link sem ter conta; o histórico registra decisão e horário.

**F6 — Cobrança e white label (1–2 semanas)**
Gateway (Asaas/Mercado Pago/Stripe — decidir), webhook de assinatura, nota/fatura, cupom,
carência, downgrade para read-only. White label no portal e nos relatórios.
Aceite: pagamento aprovado ativa; falha entra em `past_due` e avisa sem bloquear no mesmo dia.

**F7 — Modo agência IA (contínuo)**
Agente por marca (já existe `ai_agents`, falta escopo), coordenador com chave de org e
permissão por marca, grupos de marcas para agendar/publicar/relatar, comparativo de carteira.
Aceite: um comando do coordenador em lote toca N marcas permitidas e nenhuma fora delas.

Ordem recomendada: F0 → F1 → F2 → F3 → F4 → F5 → F6 → F7. F3 e F4 podem trocar de lugar se
a venda de entrada (só automações) for prioridade comercial.

---

## 10. IA: um agente por marca, um coordenador por carteira

- Hoje `ai_settings` é 1 por `user_id` e `ai_agents` são do usuário. Passa a haver **agente
  por marca**, com base de conhecimento, tom, gatilhos e WhatsApp próprios — é o que o
  mLabs chama de "legenda por cliente" e o que aqui vira "atendimento por cliente".
- O **coordenador** (API/MCP) recebe `org_id` na chave e uma lista de `brand_ids`. Sem marca
  no payload, opera a org inteira se o papel permitir; com marca, só aquela.
- Custo de IA é por org/marca (`usage_counters.metric = 'ai_reply'`, mais `ai_usage` já
  existente para tokens e dólares). O limite do plano conta **respostas**, não tokens, porque
  é o que o cliente entende.
- Skills e aprendizados (`ai_skills`, `ai_lessons`) ganham `brand_id`: aprendizado de uma
  marca não vaza para outra. Isso é requisito de agência, não luxo.
- Modo pessoal usa o mesmo motor com uma marca; o painel esconde o seletor.

---

## 11. Riscos e decisões em aberto

| Risco | Mitigação |
|---|---|
| Vazamento entre organizações | teste de isolamento como gate de deploy; escopo único, nunca filtro ad hoc |
| Migração parcial deixar consulta lendo `user_id` | F0 congela a lista; F2 só termina com a lista zerada |
| Limite mal calibrado travar cliente bom | 80% avisa, 100% bloqueia ação nova, nunca apaga; ajuste manual no `/admin` |
| Downgrade virar perda de dado | excedente em read-only, exportação sempre liberada |
| White label virar segundo produto | portal é uma rota, não um app; sem fila, sem webhook, sem IA própria |
| LGPD: dado do cliente da agência | org é controladora, Plugchat operadora; exportação e exclusão por marca |
| Preço por marca afastar o pequeno | pacote Automações barato + trial Completo de 14 dias |

Decisões que faltam (precisam do dono, não do código):
1. **Gateway**: Asaas (Pix/boleto fácil, BR) ou Stripe (assinatura madura, cartão). Recomendo
   Asaas para o público brasileiro, Stripe se houver plano de expansão.
2. **Unidade de cobrança**: marca (recomendado) ou canal. Marca conversa com o jeito que a
   agência pensa; canal pune quem usa várias redes.
3. **Número de canais por marca**: 1 por rede (recomendado, igual ao mLabs) ou N livres.
4. **Trial**: 14 dias de Completo (recomendado) ou Automações sem prazo.
5. **Portal**: incluído a partir de Agência 3 (recomendado) ou add-on desde o Completo.

---

## 12. Anexo: tela atual → tela nova

| Hoje | Continua | Ganha |
|---|---|---|
| `/` início | sim | seletor de marca, resumo da carteira no modo agência |
| `/inbox` | sim | filtro por marca, permissão `inbox` |
| `/atendente` | sim | agente por marca |
| `/automations` | sim | módulo `automations`, limite de automações ativas |
| `/funil` | sim | módulo `crm`, funil por marca (já é por conta) |
| `/posts` | sim | módulo `posts`, aprovação por link, calendário por marca |
| `/anuncios` | sim | módulo `ads` |
| `/estudio` | sim | `brands` como pai do kit |
| `/painel` | sim | módulo `reports`, comparativo de marcas |
| `/conectar` | sim | limite de canais, conexão por marca |
| `/settings` | sim | vira `/agencia` para dono/admin; ajustes pessoais ficam |
| — | nova | `/agencia` (marcas, equipe, permissões, plano, uso) |
| — | nova | `/portal/[slug]` (cliente da agência, read-only) |
| — | nova | `/aprovacao/[token]` (público, sem login) |
| — | nova | `/admin` (interno da plataforma) |

---

## 13. Anexo: onde `org_id` e `brand_id` entram nas tabelas de hoje

- **Direto por marca** (dado do cliente): `contacts`, `messages`, `tags`, `custom_fields`,
  `crm_*`, `social_posts`, `post_uploads`, `automations`, `automation_versions`,
  `flow_runs`, `ai_agents`, `ai_skills`, `ai_lessons`, `email_campaigns`, `meta_ads_*`,
  `threads_*`, `whatsapp_numbers`, `brand_kits`.
- **Por organização** (configuração e dinheiro): `ai_settings` (vira por marca + defaults da
  org), `coordinator_keys`, `coordinator_audit`, `app_settings` (chaves de plataforma),
  `subscriptions`, `usage_counters`.
- **Globais** (não mudam): `users`, `sessions` (ganha org ativa), `login_attempts`,
  `webhook_events` (resolvem escopo pelo `ig_account_id`).

Regra: se a linha descreve um cliente, tem `brand_id`; se descreve a operação da agência, tem
`org_id`; se descreve a plataforma, não tem nenhum dos dois.
