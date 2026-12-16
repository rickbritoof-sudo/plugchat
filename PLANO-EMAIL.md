# REA — o módulo de e-mail marketing do SendMails.io, e o que o Plugchat faz com isso

Relatório de engenharia reversa de superfície pública + plano de construção. Nada foi alterado no
código: `main` continua em `dbfc978`, árvore limpa. O alvo é `app.sendmails.io` (app) e
`sendmails.io` (site, docs). O objetivo não é clonar um ESP — é descobrir quais peças um sistema
de e-mail precisa ter para não queimar domínio, e encaixar essas peças no que o Plugchat já tem.

Rótulos, como manda o método: **visto** = está na página ou na resposta HTTP, com trecho;
**inferido** = dedução plausível; **desconhecido** = atrás de login, fora de alcance.

---

## 1. A fronteira primeiro: o que é local e o que é nuvem

A regra do REA decide o valor da análise. O SendMails **não tem nada local**. Não há binário, não há
app desktop, não há formato de arquivo. É um SaaS: tudo o que ele faz acontece no servidor dele, com
o banco dele, o IP dele e a reputação dele.

| Peça | Onde vive | Serve para o Plugchat? |
|---|---|---|
| Modelo de dados (listas, campos, segmentos, campanhas) | servidor deles | **sim** — é a parte que se copia como arquitetura |
| Máquina de estados da campanha e da fila | servidor deles | **sim** — o Plugchat já tem uma versão menor |
| Rotação de servidores de envio / "fitness" | servidor deles | **sim**, se um dia houver SMTP próprio |
| Entrega, reputação de IP, DKIM/DMARC, bounce | infra deles + DNS do cliente | **não** — isso é do provedor (Resend, SES), não do código |
| Cobrança por faixa de inscritos | nuvem | **sim** como modelo comercial |
| Código, telas, marca, textos | nuvem | **não** — nada foi copiado |

O que sobra depois do corte é o desenho: **quais objetos existem, em que ordem eles se movem, e
quais eventos precisam ser registrados para que o cliente confie no número que vê na tela.** É isso
que este relatório entrega.

Uma segunda consequência, e ela é a mais importante: o SendMails **não envia pelo domínio dele por
padrão**. Ele obriga o cliente a conectar SES, Mailgun, SparkPost, Gmail ou similar, com as chaves
dele. A razão é simples — quem envia 50 mil e-mails por um domínio compartilhado sem DKIM próprio
não fica no ar. O Plugchat hoje envia por Resend com um remetente configurado em `app_settings`.
Isso resolve até certo volume e vira o teto depois. O plano abaixo trata disso explicitamente.

---

## 2. Superfície observada

### 2.1 Site e documentação (público, sem login)

| URL | Estado | Achado |
|---|---|---|
| `sendmails.io/` | 200 | promete 6 módulos: Email Marketing, Automação, CRM de contatos, Popup Builder, Webform, Verificação de e-mail |
| `sendmails.io/pricing/` | 200 | 3 planos, eixo único = nº de inscritos (ver §7) |
| `sendmails.io/docs/` | 200 | 6 categorias, 68 artigos — a documentação inteira do produto |
| `sendmails.io/api-integration/` | 200 | aponta para a doc de API dentro do app |
| `support.sendmails.io` | — | não respondeu; a base é o `/docs` |

A documentação é a fonte mais rica. 68 artigos, cada um descrevendo **exatamente** onde clicar e o
que preencher — ou seja, o mapa funcional do app sem precisar entrar nele.

### 2.2 App (atrás de login)

| Rota | Resposta | Leitura |
|---|---|---|
| `/` | 302 → `/login` | app inteiro fechado |
| `/login` | 200, 20.153 bytes | formulário com `_token`, `email`, `password`, `remember` |
| `/campaigns` | 302 → `/login` | existe |
| `/lists` | 302 → `/login` | existe |
| `/subscribers` | 302 → `/login` | existe |
| `/segments` | 302 → `/login` | existe |
| `/templates` | 302 → `/login` | existe |
| `/automation` | 302 → `/login` | existe |
| `/forms` | 302 → `/login` | existe |
| `/email-verification` | 302 → `/login` | existe |
| `/statistics` | 302 → `/login` | existe |
| `/account/api` | 302 → `/login` | existe |
| `/account/profile`, `/account/billing` | 302 → `/login` | existem |
| `/dashboard` | 404, 0 byte | **não existe** — o "home" é outra coisa |
| `/settings`, `/users`, `/team`, `/crm`, `/popups`, `/webhooks`, `/tools` | 404 | não existem com esse nome |

Duas coisas se aprende com 302 vs 404: (a) a lista de módulos reais, sem chute; (b) o app **não tem
tela de "dashboard"** — entra-se direto no trabalho, e "settings" é `/account/*`. Não há rota de
time/usuários: **uma conta = um login**. Também não há `webhooks` como página, apesar de o plano
"Pro" prometer "Outgoing Webhooks" — está dentro de configuração de lista/campanha.

O código de resposta é 404 com corpo vazio e `Content-Length: 0` para rota inexistente, e 404 com
página HTML de 7.259 bytes para borda. Isso é infraestrutura de rota separada do app — padrão de
framework com tabela de rotas explícita.

### 2.3 Assinatura da stack

| Sinal | Evidência | Conclusão |
|---|---|---|
| `_token` como campo oculto | `<form ... method="POST" action="https://app.sendmails.io/login">` + `_token` | CSRF de framework PHP (Laravel-like); **inferido** |
| jQuery 3.6.4 + Bootstrap bundle + Select2 + validate | `/core/js/jquery-3.6.4.min.js`, `/core/bootstrap/js/bootstrap.bundle.min.js` | renderização no servidor, JS de página; **visto** |
| `/core/*` | caminho de assets próprio, versionado (`functions.js?v=2`) | monólito com bundle próprio; **visto** |
| `api_token` na query string | `https://app.sendmails.io/api/v1/lists?api_token=...` | API por token de conta, sem OAuth; **visto** |
| `POST /api/v1/login-token` → `/login/token/{token}` | doc de API | login de uso único, gerado programaticamente — o "entrar como" de suporte; **visto** |
| `data-control="form-with-captcha"` | HTML do login | captcha no formulário de entrada; **visto** |
| `list_uid`, `subscribe_confirmation`, `sign_dkim`, `/notification` com `type=sent\|bounced\|reported\|failed` | doc de API | vocabulário de uma família conhecida de apps PHP de e-mail marketing; linhagem exata **desconhecida** (docs do fornecedor não acessíveis) |

O ponto prático da assinatura: **é um monólito PHP com jQuery, não um SPA.** Toda a lógica de fila,
segmentação e automação roda no servidor; a tela é formulário. Isso explica a velocidade com que
eles lançaram 6 módulos e a ausência de tempo real. Para o Plugchat, que já é Next + React, a lição
não é copiar a stack — é copiar **onde a lógica mora** (servidor, fila, cron), porque é lá que ela
sobrevive a aba fechada.

---

## 3. O modelo de dados, reconstruído

A doc de API entrega os objetos com nomes de campo. Isto é o schema deles, deduzido de parâmetros
reais — não inventado.

```
list (uid, name, from_email, from_name,
      contact{company, state, address_1, address_2, city, zip, phone, country_id, email, url},
      subscribe_confirmation, send_welcome_email, unsubscribe_notification)
  ├── field (tag, label, type ∈ text|number|datetime, default_value)
  ├── subscriber (uid, email, status ∈ subscribed|unsubscribed|unconfirmed,
  │               tags[], field_values{})
  └── segment (name, match ∈ all|any, conditions[])
campaign (uid, list_uid, segment?, name, subject, from_email, from_name, reply_to,
          track_open, track_click, sign_dkim, skip_failed_messages)
  └── states: draft → run → (pause ⇄ resume) → done
automation (trigger presets + e-mails com atraso)
sending_server (SMTP ou API: SES, Mailgun, SparkPost, Gmail, Workspace, GoDaddy, Namecheap, Hostinger, Outlook)
verification_server (provedor + api key + limit base/time unit)
blacklist (global, import .txt)
```

Cinco decisões de desenho que valem dinheiro:

1. **Lista é o contêiner, não o contato.** O contato existe **dentro** de uma lista. Não há "contato
   global com N listas" — o mesmo e-mail em duas listas são dois registros. É mais simples de
   programar e mais fácil de explicar ("sua lista"), e evita o problema de exclusão compartilhada.
2. **O bloco de contato da lista não é decoração.** `contact{company, address_1, city, zip, phone}`
   existe para preencher o rodapé que a lei exige (CAN-SPAM/GDPR: endereço físico no e-mail). Ele é
   **obrigatório por lista**, não opcional.
3. **Três estados de inscrito, e só três.** `subscribed`, `unsubscribed`, `unconfirmed`. O import
   só aceita esses três valores; qualquer outro é ignorado. Isso mantém a contagem do plano
   confiável e o bounce sob controle.
4. **Segmento é condição empilhada com `all`/`any`, avaliada em tempo real.** Sem tabela de
   associação — o segmento é uma consulta salva. O mesmo desenho do `contact_segments` que o
   Plugchat já tem (`filter jsonb`).
5. **Fragmentação deliberada entre "lista" e "campanha".** A campanha aponta para uma lista (e
   opcionalmente um segmento), congela o público no disparo e nunca mais muda. É o que permite
   pausar/retomar sem perder quem já recebeu.

O que **não** existe no modelo deles: tag como objeto de primeira classe (tag é string solta no
inscrito), campo por conta (campo é por lista), e histórico de alteração de inscrito. Três coisas
que o Plugchat já resolve melhor — `tags` tem cor e id, `custom_fields` é por conta, e o funil
guarda o movimento.

---

## 4. O ciclo de vida de um envio

Reconstruído dos artigos de campanha, estatística e API:

```
rascunho
  └─ escolher lista (e segmento) + assunto + from + reply-to + track_open/click + dkim
     └─ RUN  ──► público congelado, fila criada
        ├─ pause / resume (API)        estado persistido, não perde posição
        ├─ envio por servidor rotativo (ver §6)
        ├─ eventos por destinatário: sent | bounced | reported | failed
        └─ fim ──► estatística agregada
```

Os eventos de entrega **não** vêm do remetente: vêm do servidor de envio, chamando de volta
`POST /api/v1/notification` com `message_id`, `type`, `bounce_type` (quando `bounced`) e
`report_type` (quando `reported`). É o laço de retorno que fecha o sistema. Sem ele, o app sabe o
que mandou e não sabe o que chegou — e continua mandando para endereço morto até o domínio cair.

O rastreamento é declarado por campanha (`track_open`, `track_click`) e produz, na tela de
estatística: taxa de abertura, taxa de clique, taxa de descadastro, série de 24 h, top links, top
países, mapa. **Inferido** com base forte: abertura = pixel 1×1 servido no carregamento; clique =
reescrita do link para um redirecionador do domínio de rastreio (existe artigo dedicado a "Custom
Tracking Domains", que só faz sentido se houver esse redirecionador).

O detalhe que separa amador de profissional: **o domínio de rastreio é configurável e separado do
domínio de envio.** `track.cliente.com` aponta para eles, com o certificado deles. Assim o pixel e o
clique não sujam a reputação do domínio que assina o e-mail.

---

## 5. Os gatilhos de automação

Lista completa do que a doc cobre (cada um tem artigo próprio):

| Gatilho | Comportamento observado |
|---|---|
| Inscrito entra na lista | sequência de boas-vindas, e-mails com atraso |
| Inscrito sai da lista | e-mail de despedida |
| Data e hora específicas | disparo em data agendada para todos os inscritos |
| Aniversário | usa o campo de data do inscrito, envia no dia |
| Recorrente semanal/mensal | promoção de evento/webinar, repete no calendário |
| Abertura/clique | jornada alternativa para quem abriu e para quem não abriu (**inferido** a partir do texto de introdução) |

O que **não** aparece na doc: condição sobre compra, tag, campo personalizado, webhook de entrada, ou
ramificação por segmento. Automação lá é **lista de e-mails com atraso entre eles**, não um grafo com
condições. É a diferença mais importante entre os dois produtos: o Plugchat já tem motor de fluxo
com condição, espera, tag, etapa de funil e resposta privada. **O Plugchat é mais forte aqui e não
deve regredir para o modelo deles.**

O que falta no Plugchat é o outro lado: nenhum nó de fluxo envia e-mail. Hoje o e-mail só é
**capturado** (pergunta de fluxo com validação de endereço) e depois usado numa campanha manual. O
`0036_email_status.sql` já registra o consentimento dado "por um toque de botão num fluxo" — a
intenção existe, o envio não.

---

## 6. Infra de envio: a parte que decide se o e-mail chega

Quatro mecanismos, todos documentados:

1. **Servidor de envio plugável.** 9 provedores com passo a passo: Amazon SES (SMTP e API), Mailgun,
   SparkPost/MessageBird, Gmail, Google Workspace, GoDaddy, Namecheap, Hostinger, Outlook. Cada um
   com suas credenciais e suas cotas.
2. **Rotação de remetentes.** Vários servidores conectados à mesma conta; a campanha distribui os
   envios entre eles. O artigo lista os motivos: entregabilidade, distribuição de carga, múltiplos
   IPs, teste A/B de provedor. A associação é **servidor ↔ lista**, não global.
3. **"Fitness"** — existe artigo na FAQ sobre "Fitness and Server Rotation", ou seja, um score por
   servidor que influencia a escolha. **Inferido**: taxa de bounce/entrega por servidor nos últimos
   envios. Sem o texto do artigo (slug mudou), não afirmo a fórmula.
4. **Servidor de verificação plugável.** ZeroBounce, Emailable, DeBounce, EmailListValidation,
   EmailChecker, "Local Mail". Cada um com chave e **limite próprio**: "2.000 e-mails a cada cinco
   minutos" — `limit base` + `limit time unit`. A verificação roda em lote sobre a lista e devolve
   entregável/não entregável antes do disparo.

E a peça de higiene: **blacklist global**. Independente de campanha, automação ou lista, ninguém
naquela lista recebe nada. Import por `.txt`, um e-mail por linha. É a última barreira antes do
descadastro virar reclamação.

Para o Plugchat, a ordem de importância é: (1) registrar bounce/reclamação, (2) supressão global,
(3) domínio próprio verificado, (4) rotação de provedor. Rotação é luxo de quem já tem volume; hoje
o Plugchat tem 20 e-mails/dia por padrão e teto de 500 — está a meses de distância do problema que
a rotação resolve.

---

## 7. O modelo comercial

Eixo único: **quantos inscritos você guarda**. Todo o resto é ilimitado em todos os planos.

| Plano | Preço | Inscritos | Tudo o mais |
|---|---|---|---|
| Basic | US$ 25/mês (50% no anual) | 50.000 | ilimitado |
| Pro | US$ 40/mês | 250.000 | ilimitado |
| Unlimited | US$ 50/mês | ilimitado | ilimitado |
| Lifetime (early bird) | US$ 149 uma vez | 10.000 → 10.000.000 (faixas) | ilimitado |

O que está listado como ilimitado em **todos** os planos: campanhas, servidores SMTP, automações,
segmentação, campos personalizados, popups, webforms, rastreamento de abertura e clique, importação
em massa, analytics, integração de validação, domínios de rastreio próprios, filtros avançados, API,
webhooks de saída.

A lição comercial, em uma frase: **eles cobram pelo tamanho da audiência e liberam a ferramenta
inteira, porque o custo marginal de uma feature é zero e o custo marginal de um inscrito é
armazenamento + risco de reputação.** Isso faz o cliente crescer para cima sem brigar por módulo.

O Plugchat está num ponto diferente: a IA atendente tem custo marginal real por resposta. Então o
modelo híbrido faz sentido — **módulos por plano (o que o `PLANO-ACESSOS.md` já desenhou) + faixa de
contatos/e-mails por plano**. Não copiar "tudo ilimitado": aqui isso é prejuízo, não marketing.

---

## 8. O que o Plugchat já tem

Levantado no código, com arquivo e linha. Isto não é opinião — é o estado real.

| Peça | Onde | Estado |
|---|---|---|
| Tabela de campanha e fila | `db/migrations/0045_email_campaigns.sql` | `email_campaigns` (draft/approved/sending/sent/cancelled) + `email_sends` (queued/sent/failed/skipped), único por (campanha, contato) |
| Estado de consentimento | `db/migrations/0036_email_status.sql` | `contacts.email_status` ∈ none/captured/opted_in/declined/unsubscribed, com trigger que sincroniza o campo `email` |
| Configuração | `src/server/email.ts:47` | from name/address, texto de consentimento, limite diário (padrão 20, teto 500), chave só no env |
| Aprovação que congela público | `src/server/email.ts:155` | `approveCampaign` materializa os `opted_in` em `email_sends`; nunca remonta |
| Descadastro | `email.ts:196` + `src/app/api/email/unsubscribe/route.ts` | token assinado, validade de 5 anos, `List-Unsubscribe` + `List-Unsubscribe-Post: One-Click` |
| Envio | `email.ts:270` (`resendMailer`) | Resend por HTTPS; erro não vaza a chave |
| Fila | `email.ts:325` (`runEmailQueue`) | 10 por ciclo, respeita o limite de 24 h, pula quem mudou de estado no meio |
| Worker | `src/server/worker.ts:118` | chamado a cada ciclo, erro isolado |
| Tela | `src/app/[lang]/(app)/settings/email/page.tsx` | configuração + campanhas, no vocabulário `OpsPanel`/`OpsPill`/`OpsRow` |
| Testes | `src/server/email.test.ts` | 100+ linhas cobrindo consentimento, fila e descadastro |
| Segmentos | `db/migrations/0035_contact_segments.sql` | nome + `filter jsonb`, salvo por usuário |
| Campos personalizados | `0034_tag_colors_field_types.sql` | 8 tipos, incluindo e-mail e data |
| Motor de fluxo | `src/server/flow-*`, `src/components/flow/*` | condição, espera, tag, etapa, mensagem — **sem nó de e-mail** |

O núcleo é honesto e melhor que o da maioria dos concorrentes em uma coisa específica: **o
consentimento é um estado explícito do contato, não um checkbox na campanha.** O SendMails tem
`subscribe_confirmation` na lista (duplo opt-in da lista inteira). O Plugchat tem estado por pessoa,
com histórico — o que a LGPD pede quando alguém perguntar "por que você me mandou isso?". Isso não se
joga fora.

---

## 9. O buraco: o que falta, em ordem de risco

| # | Falta | Consequência hoje | Gravidade |
|---|---|---|---|
| 1 | **Bounce e reclamação** | `runEmailQueue` marca `failed` com o texto do erro do Resend e segue. Endereço morto continua na fila da próxima campanha. Reclamação (spam) nem chega. | **crítica** — é o que queima domínio |
| 2 | **Supressão global** | Descadastro é por contato, mas nada impede reinserir o mesmo e-mail por import ou por outro contato. | alta |
| 3 | **Nó de e-mail no fluxo** | Consentimento é coletado no fluxo, e o e-mail só sai em campanha manual. A jornada que mais converte (boas-vindas em 1 minuto) não existe. | **alta** — é o produto |
| 4 | **HTML / template** | Corpo é texto puro, 5.000 caracteres, `{nome}` como única variável. Nenhuma marca aplicada. | alta — é o que o cliente vê |
| 5 | **Rastreamento** | Zero abertura, zero clique. O painel mostra "enviados", não "lidos". | alta — sem número não há renovação |
| 6 | **Identidade de envio por conta** | Um `from` global em `app_settings`. Numa agência, o cliente A recebe do domínio do cliente B. | alta no modo agência |
| 7 | **Abstração de provedor** | Resend fixo no código. Sem SES/Mailgun, sem SMTP próprio. | média |
| 8 | **Público por segmento** | Campanha só fala com "todos os opted_in da conta". O segmento salvo não é usado no envio. | média |
| 9 | **Guarda de reputação** | Nada pausa uma campanha com 20% de bounce. | média |
| 10 | **API/MCP de e-mail** | O coordenador cria anúncio, mas não cria campanha. | média |

O #1 merece uma frase própria: **o Resend não é um remetente burro.** Ele emite `email.bounced`,
`email.complained` e `email.delivered` por webhook. O Plugchat não tem rota para receber isso, então
paga pelo envio e descarta a informação que o provedor manda de graça. É o item de maior retorno por
linha de código de todo este relatório.

---

## 10. O que não copiar

1. **Contato dentro da lista.** O Plugchat tem contato por conta e canal, com um funil em cima. Copiar
   "contato por lista" seria criar um segundo cadastro de pessoa. Errado.
2. **Automação como sequência linear.** O motor deles não tem condição. O do Plugchat tem. Não regredir.
3. **Tudo ilimitado por assinatura.** Com IA no produto, custo marginal não é zero.
4. **jQuery e formulário de página inteira.** Stack deles, não nossa.
5. **O bloco de endereço como campo de lista.** A informação é necessária (rodapé legal), mas no
   Plugchat o lugar é a marca/estúdio (`brand_kits`), não a lista de e-mails.
6. **Rotação de SMTP.** Complexidade de quem envia milhões. O Plugchat resolve com um provedor bom e
   um domínio verificado.

---

## 11. Plano de construção no Plugchat

Regra que vale para todas as fases: **nada muda em API, banco ou rota existente sem migração
aditiva.** `email_campaigns` e `email_sends` continuam; ganham colunas e tabelas irmãs. Nenhuma
tela some. Nenhuma chave de i18n nova sem as três versões (pt/es/en) no mesmo commit.

### F1 — Fechar o laço de entrega (o mais importante, o mais barato)

**Migração `0052_email_delivery.sql`**

```sql
-- Eventos de entrega que o provedor devolve. Uma linha por evento, sem sobrescrever:
-- a primeira abertura e o primeiro clique são derivados, não gravados por cima.
create table if not exists email_events (
  id bigserial primary key,
  send_id uuid not null references email_sends(id) on delete cascade,
  campaign_id uuid not null references email_campaigns(id) on delete cascade,
  contact_id uuid not null references contacts(id) on delete cascade,
  kind text not null check (kind in ('delivered','bounced','complained','opened','clicked','unsubscribed')),
  url text,                       -- só em 'clicked'
  detail text,                    -- bounce type/subtype do provedor
  created_at timestamptz not null default now()
);
create index if not exists email_events_send on email_events (send_id, kind);
create index if not exists email_events_campaign on email_events (campaign_id, kind, created_at desc);

-- Supressão global: o e-mail que nunca mais recebe nada, em nenhuma conta.
create table if not exists email_suppressions (
  email text primary key,         -- normalizado em minúsculas
  reason text not null check (reason in ('bounced','complained','unsubscribed','manual')),
  created_at timestamptz not null default now()
);

-- Primeira abertura / primeiro clique, para a tela não pagar agregação a cada carregamento.
alter table email_sends add column if not exists delivered_at timestamptz;
alter table email_sends add column if not exists opened_at timestamptz;
alter table email_sends add column if not exists clicked_at timestamptz;
alter table email_sends add column if not exists bounced_kind text;  -- 'hard' | 'soft' | null
```

**Rota `POST /api/webhooks/resend`** — verifica assinatura Svix, `200` imediato, processa
`email.delivered`, `email.bounced`, `email.complained`, `email.opened`, `email.clicked`. Idempotente
por `(send_id, kind)`. Bounce duro e reclamação gravam em `email_suppressions` e viram
`contacts.email_status = 'unsubscribed'` — a pessoa não recebe mais nada, nem em outro contato com o
mesmo endereço.

**Guardas de reputação** em `runEmailQueue`: antes de continuar uma campanha, se
`bounced / enviados > 5%` ou `complained / enviados > 0,1%`, a campanha vai para `paused` com motivo
gravado. Não apaga, não cancela — para e avisa no painel.

**Aceite:** um bounce simulado marca `bounced_kind='hard'`, cria supressão, e uma segunda campanha
**não** tenta aquele endereço. Um clique no link de descadastro existente grava
`kind='unsubscribed'`.

### F2 — E-mail como canal do fluxo

Novo nó `send_email` no motor de fluxo, com `template_id`, `subject`, `delay`, e a mesma marca de
`step` que os outros nós usam. Regras:

- só envia se `contacts.email_status = 'opted_in'` e o endereço não estiver suprimido;
- grava em `email_sends` com `campaign_id` nulo e `flow_run_id` preenchido (coluna nova, nullable);
- respeita o mesmo limite diário e o mesmo `mailer`, para não existir um segundo caminho de envio.

**Aceite:** fluxo de comentário → DM → captura de e-mail → boas-vindas em 5 minutos, com o e-mail
aparecendo na mesma tela de campanhas e contando no limite.

### F3 — Template com a marca

`email_templates` (id, user_id, ig_account_id, name, subject, html, text, brand_kit_id, version).
Editor mínimo: blocos fixos (cabeçalho com logo da marca, título, texto, botão, rodapé legal) montados
a partir do `brand_kits` — cor primária, logo, nome. Nada de drag-and-drop livre: o que quebra e-mail
em cliente de e-mail é liberdade. Variáveis: `{nome}`, `{primeiro_nome}`, `{marca}`, `{link}`.

**Aceite:** um template renderizado no Gmail web, Outlook web e Apple Mail sem quebra de layout, com
o rodapé contendo endereço e link de descadastro de um clique.

### F4 — Rastreamento

Pixel `GET /api/t/o/[token]` (GIF 1×1, `no-store`) e clique `GET /api/t/c/[token]?u=<b64url>&s=<hmac>`
→ valida assinatura → grava evento → `302` para o destino. Assinatura impede usar o Plugchat como
redirecionador aberto. Domínio de rastreio próprio fica para depois; no começo, `/api/t/*` no domínio
do app basta.

Regra de honestidade no painel: abertura é **aproximada** (proxy de imagem do Gmail abre o pixel
sozinho). O número mostrado é "aberturas", não "pessoas que leram". Clique é confiável.

**Aceite:** abrir o e-mail no Gmail web e no celular grava 1 evento, não 3 (dedupe por
`(send_id,'opened')`).

### F5 — Identidade de envio por conta

`email_identities` (ig_account_id, from_name, from_address, reply_to, domain, verified_at,
provider, credential_ref). Resolve a primeira linha; cai na global de `app_settings` se não houver.
Numa agência, cada marca manda do próprio domínio.

**Aceite:** duas contas com identidades diferentes e um e-mail de cada saindo do `from` certo.

### F6 — Público por segmento

`email_campaigns.segment_id` nullable. `approveCampaign` aplica o `filter jsonb` do
`contact_segments` na materialização — o público continua congelado na aprovação, só que menor.

**Aceite:** campanha para o segmento "lead quente" materializa exatamente os contatos que o filtro
retorna no momento da aprovação, e não os que entrarem depois.

### F7 — API e coordenador

`GET/POST /campaigns`, `POST /campaigns/{id}/approve|cancel`, `GET /campaigns/{id}/stats`,
`GET /suppressions`, `POST /suppressions` no `API_COORDENADOR.md`, com as mesmas travas do painel
(aprovação explícita, limite, supressão). Ferramenta MCP equivalente.

**Aceite:** criar campanha pela API, aprovar, e ver o resultado em `/settings/email`.

### Ordem

`F1 → F2 → F3 → F4 → F5 → F6 → F7`.

F1 e F2 podem trocar se a prioridade for "jornada que vende" em vez de "proteção de domínio". F3
antes de F4 porque rastrear um e-mail feio não resolve nada. F5 só depois do modo agência
(`PLANO-ACESSOS.md`, F4) existir — antes disso, identidade por conta é o mesmo que global.

---

## 12. Decisões que precisam do dono

1. **Provedor**: continuar só Resend, ou abrir SES/Mailgun? Recomendo Resend até 50 mil/mês e SES a
   partir daí (custo 10× menor, trabalho 10× maior).
2. **Rastreamento ligado por padrão?** Recomendo sim, com aviso de que abertura é aproximada.
3. **E-mail é módulo de plano ou vem em todos?** Recomendo módulo `email`, incluso de "Completo"
   para cima, com limite de contatos/e-mails por faixa.
4. **Limite conta o quê**: envios do mês ou contatos com e-mail? Recomendo contatos (é o que o
   cliente entende e o que o SendMails usa), com teto de envios como guarda técnica.
5. **Rodapé legal**: endereço vem do `brand_kit` ou de um campo novo por conta? Recomendo
   `brand_kits`, que já é o lugar da identidade visual.

---

## 13. Riscos

| Risco | Mitigação |
|---|---|
| Queimar o domínio de envio | F1 antes de qualquer aumento de volume; teto diário; pausa automática por bounce |
| Pixel inflar abertura | rotular como aproximada; dedupe por envio; clique como métrica principal |
| Redirecionador aberto no domínio do app | assinatura HMAC obrigatória no link de clique |
| Supressão global vazar entre contas | é por e-mail, não por conta — de propósito; documentar na política |
| Cliente importar lista comprada | duplo opt-in por lista + supressão + pausa por reclamação |
| LGPD | guardar prova de consentimento (`email_status_at` já existe), retenção de eventos, exclusão por contato |
| Segundo caminho de envio (fluxo vs campanha) | um único `Mailer` e um único contador; nada de `fetch` direto para o Resend fora de `email.ts` |

---

## Anexo — evidência bruta

Rotas com 302 para `/login` (existem): `/campaigns`, `/lists`, `/subscribers`, `/segments`,
`/templates`, `/automation`, `/forms`, `/email-verification`, `/statistics`, `/account/api`,
`/account/profile`, `/account/billing`. Rotas 404: `/dashboard`, `/settings`, `/users`, `/team`,
`/crm`, `/popups`, `/webhooks`, `/tools`, `/sending-servers`.

Formulário de login: `<form data-control="form-with-captcha" role="form" method="POST"
action="https://app.sendmails.io/login">` com campos `_token`, `email`, `password`, `remember`.

Assinatura de API: `https://app.sendmails.io/api/v1/lists?api_token=YOUR_API_TOKEN`.
Login de uso único: `POST /api/v1/login-token` → `https://app.sendmails.io/login/token/{token}`.
Callback de entrega: `POST /api/v1/notification` com `message_id`, `type ∈ sent|bounced|reported|failed`,
`bounce_type`, `report_type`, `description`.

Plano Basic, texto literal: "50,000 Subscribers / Drag & Drop Email Builder / Unlimited Email
Campaigns / Unlimited SMTP Servers / Unlimited Workflow Automations / Unlimited Segmentation /
Unlimited Custom Fields / Unlimited Lead Capture Popups / Unlimited Lead Webforms / Open & Click
Tracking / Import Bulk Contacts / Simple & Powerful Analytics / Email Validation Integration /
Custom Tracking Domains / Advance Filters / API Integrations / Outgoing Webhooks".

Verificação de e-mail: "Set the limit value to 2000. Set the limit base to 5 and the limit time unit
to minutes. This means you'll validate 2,000 emails every five minutes."

Blacklist: "Regardless of the campaign or automation you run, emails will not be sent to these
contacts."
