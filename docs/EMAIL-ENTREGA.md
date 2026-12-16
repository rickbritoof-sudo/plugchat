# Entrega de e-mail | contrato técnico da fila, da supressão e da sequência

[Plano de produto](PLANO-PLATAFORMA.md) · [Arquitetura](ARQUITETURA-PLATAFORMA.md) · [Execução](BACKLOG-PLATAFORMA.md) · [Motor](ENGINE-SPEC.md)

Base `285867c`, ramo `codex/organizacoes-local`, 53 migrações. O pacote de planejamento foi escrito
sobre `d29bffe`; este anexo assume o que já entrou depois disso: `0049_organizations.sql` criou
`organizations`, `organization_members`, `brands` e as duas colunas de `ig_accounts`, e
`0050_installation_owner.sql` separou o dono da instalação. Nada neste documento foi aplicado ao
código.

**Posição no pacote.** Não abre frente nova. Detalha o que o [BACKLOG](BACKLOG-PLATAFORMA.md) já
chama de E01 a E05 e acrescenta dois itens opcionais (E06, E07). O texto de
[Sequências e entrega de e-mail](ARQUITETURA-PLATAFORMA.md#sequências-e-entrega-de-e-mail) define
seis etapas; aqui cada etapa ganha tabela, rota, invariante e prova. Onde este anexo divergir do
plano, vale o plano.

```mermaid
flowchart LR
    A["E01 isolamento<br/>e concorrência"] --> B["E02 origem<br/>e oportunidade"]
    B --> C["E03 nó de e-mail<br/>no motor"]
    C --> D["E04 eventos<br/>e supressão"]
    D --> E["E05 coordenador<br/>e medição"]
    D -.opcional.-> F["E06 modelo<br/>com a marca"]
    D -.opcional.-> G["E07 rastreio<br/>de abertura e clique"]
```

---

## 1. Por que estas peças, e não outras

Referência externa: `app.sendmails.io` e a documentação pública em `sendmails.io/docs` (68 artigos).
Rotulagem do método: **visto**, **inferido**, **desconhecido**.

| Peça | Por que entra | Rótulo |
|---|---|---|
| Consentimento é estado da pessoa, com data | A doc deles trata opt-in como opção da lista (`subscribe_confirmation`); o Plugchat já tem estado por contato. Estado por pessoa é o que sobrevive a uma pergunta de LGPD. | visto |
| Supressão separada da lista | "Regardless of the campaign or automation you run, emails will not be sent to these contacts." Supressão é global à conta, não ao público. | visto |
| Evento de entrega vindo do provedor | `POST /api/v1/notification` com `type ∈ sent\|bounced\|reported\|failed` e `bounce_type`. Sem esse laço, o produto sabe o que mandou e não o que chegou. | visto |
| Estado incerto separado de falha | Eles expõem `sent`, `bounced`, `reported`, `failed` — nenhum "não sei". É a lacuna que a [arquitetura](ARQUITETURA-PLATAFORMA.md) já manda cobrir com reconciliação. | visto + inferido |
| Identidade de envio por marca | Eles obrigam o cliente a conectar o próprio SES/Mailgun/Gmail. Quem envia por domínio alheio não controla a reputação. | visto |
| Um nó de e-mail no motor, não um segundo motor | O motor deles é sequência linear com espera. O nosso tem condição. O e-mail entra como nó, não como produto paralelo. | visto |
| Supressão e remetente por marca | Consequência de B01/B02: duas marcas não podem compartilhar remetente nem herdar recusa uma da outra. | inferido |
| Rotação de servidores, verificador de lista, editor de newsletter | Resolvem volume e operação que o piloto não tem. Ficam fora (§9). | visto |

O que **não** se copia: contato dentro da lista (o Plugchat tem contato por conta e canal), automação
linear sem condição (o nosso motor é melhor), "tudo ilimitado por assinatura" (a IA tem custo
marginal), e a stack deles.

---

## 2. O que existe hoje e o que isso obriga

| O que existe | Implicação para E01 |
|---|---|
| [`0036_email_status.sql`](../../db/migrations/0036_email_status.sql): `contacts.email_status` ∈ `none`, `captured`, `opted_in`, `declined`, `unsubscribed`, com `email_status_at` e gatilho que sincroniza o campo `email`. | Preservar. Captura e autorização já são estados distintos — a regra da arquitetura está cumprida na base. Falta registrar **finalidade** e **texto aceito**. |
| [`0045_email_campaigns.sql`](../../db/migrations/0045_email_campaigns.sql): campanha com `user_id` e `ig_account_id`; envio com `unique (campaign_id, contact_id)`. | A marca vem do canal (`ig_accounts.brand_id`), então campanha e envio **não** ganham `brand_id`. A chave única já é a chave de idempotência de uma campanha. |
| [`email.ts:47`](../../src/server/email.ts): remetente, texto de consentimento e limite diário em `app_settings` — configuração da instalação. | Vira fallback. Identidade passa a ser por marca; sem identidade, comportamento de hoje. |
| [`email.ts:155`](../../src/server/email.ts): aprovação materializa o público em `email_sends` e congela. | Preservar. É o que a arquitetura chama de "audiência congelada na aprovação". |
| [`email.ts:325`](../../src/server/email.ts): `runEmailQueue` lê até 5 campanhas, envia 10 por ciclo, respeita o teto de 24 h. | Um worker. Dois processos podem pegar o mesmo item — falta reivindicação com prazo (§4.3). |
| [`api/email/unsubscribe/route.ts`](../../src/app/api/email/unsubscribe/route.ts): `GET` mostra botão, `POST` aplica. | Já cumpre "GET sem efeito, POST idempotente". Não mexer. |
| [`email.ts:270`](../../src/server/email.ts): Resend sobre HTTPS, chave só no ambiente. Erro do provedor cai em `failed` com o texto. | Falta `Idempotency-Key`, `provider_message_id` e o estado incerto. |
| Nenhuma rota recebe evento do provedor. | O Resend emite `email.delivered`, `email.bounced`, `email.complained`, `email.opened`, `email.clicked`. Hoje o Plugchat paga pelo envio e descarta o recibo. |
| Nenhum nó de fluxo envia e-mail. | O consentimento é coletado no `collect` e o e-mail só sai em campanha manual. A jornada que mais converte não existe. |

---

## 3. Contrato de dados

Expansão aditiva. Nenhuma coluna existente sai, nenhum valor de `status` é removido, nenhuma linha é
reescrita por migração.

```sql
-- Remetente por marca. Sem linha aqui, vale a configuração da instalação (comportamento de hoje).
create table if not exists email_identities (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  brand_id uuid not null,
  from_name text not null default '',
  from_address text not null,
  reply_to text,
  domain text,
  verified_at timestamptz,
  provider text not null default 'resend',
  provider_ref text,
  created_at timestamptz not null default now(),
  unique (brand_id, from_address),
  foreign key (organization_id, brand_id) references brands (organization_id, id) match full
);
```

O `foreign key` composto é o mesmo padrão de `ig_accounts`: a marca é sempre filha da organização
certa, e a combinação errada não entra. Não existe `brand_id is null` significando "todas".

```sql
-- Supressão com escopo explícito, nunca NULL como "todas as marcas".
create table if not exists email_suppressions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  brand_id uuid,
  scope text not null check (scope in ('organization', 'brand')),
  email text not null,
  reason text not null check (reason in ('bounced', 'complained', 'unsubscribed', 'manual')),
  detail text,
  created_at timestamptz not null default now(),
  check ((scope = 'organization' and brand_id is null)
      or (scope = 'brand' and brand_id is not null))
);
create unique index email_suppressions_org on email_suppressions (organization_id, email)
  where scope = 'organization';
create unique index email_suppressions_brand on email_suppressions (brand_id, email)
  where scope = 'brand';
```

A recusa vale **na marca**: quem saiu do Café Norte não autorizou a Clínica Lume. A reclamação vale
**na organização** e é espelhada no provedor: endereço que marca spam queima o domínio, não a lista.

```sql
-- Livro de eventos do provedor. A chave é o id do evento, para reentrega não duplicar efeito.
create table if not exists email_provider_events (
  provider text not null,
  event_id text not null,
  send_id uuid references email_sends(id) on delete set null,
  kind text not null,
  received_at timestamptz not null default now(),
  payload jsonb not null default '{}'::jsonb,
  primary key (provider, event_id)
);

create table if not exists email_events (
  id bigint generated always as identity primary key,
  send_id uuid not null references email_sends(id) on delete cascade,
  campaign_id uuid references email_campaigns(id) on delete cascade,
  flow_run_id uuid,
  contact_id uuid not null references contacts(id) on delete cascade,
  kind text not null check (kind in ('delivered', 'bounced', 'complained', 'opened', 'clicked', 'unsubscribed')),
  url text,
  detail text,
  created_at timestamptz not null default now()
);
create index if not exists email_events_campaign on email_events (campaign_id, kind, created_at desc);
create unique index email_events_first_open on email_events (send_id) where kind = 'opened';
create unique index email_events_click on email_events (send_id, md5(coalesce(url, ''))) where kind = 'clicked';

-- Estado do envio: os valores de hoje continuam válidos. Entram dois.
alter table email_sends drop constraint if exists email_sends_status_check;
alter table email_sends add constraint email_sends_status_check
  check (status in ('queued', 'sending', 'accepted', 'unknown', 'sent', 'failed', 'skipped'));
alter table email_sends
  add column if not exists claimed_at timestamptz,
  add column if not exists claimed_by text,
  add column if not exists accepted_at timestamptz,
  add column if not exists provider_message_id text,
  add column if not exists delivered_at timestamptz,
  add column if not exists opened_at timestamptz,
  add column if not exists clicked_at timestamptz,
  add column if not exists bounced_kind text;
create unique index if not exists email_sends_provider on email_sends (provider_message_id)
  where provider_message_id is not null;

-- Proveniência do consentimento: qual texto a pessoa aceitou, para qual finalidade, em que tela.
alter table contacts
  add column if not exists email_consent_version text,
  add column if not exists email_consent_source text;

-- Campanha: público por segmento (opcional) e motivo de pausa automática.
alter table email_campaigns
  add column if not exists segment_id uuid references contact_segments(id) on delete set null,
  add column if not exists paused_reason text;
```

Invariantes:

1. **Marca derivada, nunca copiada.** Campanha e envio chegam à marca por
   `ig_account_id → ig_accounts.brand_id`. Um filho cujo canal já determina a marca não recebe duas
   colunas a mais sem razão de integridade.
2. **Aprovar exige marca.** Canal sem marca atribuída não aprova campanha nem publica sequência —
   é a regra de "mapeamento pendente" de [B01](BACKLOG-PLATAFORMA.md). O dono vê o motivo, não um erro.
3. **Uma linha por endereço normalizado.** `lower(btrim(email))` na comparação. O endereço original
   fica em `contacts.email` para exibição.
4. **Nenhuma migração liga cobrança.** Contadores por marca só existem quando C03 existir; até lá, o
   teto de 24 h de `app_settings` continua sendo o limite real e adicional.

---

## 4. As seis etapas, com o que fazer em cada uma

### 4.1 Origem

- Mudança de etapa, ação explícita de fluxo e criação manual geram inscrição. A inscrição guarda
  marca, versão da sequência, oportunidade e data prevista em UTC.
- Uma inscrição por (oportunidade, versão, regra). Reentrada só com regra explícita.
- Enquanto o canal não tiver marca, a sequência não inscreve ninguém: registra pendência.

**Prova.** Entrar duas vezes na mesma etapa não cria duas inscrições nem dois envios.

### 4.2 Elegibilidade

Conferir, nesta ordem, imediatamente antes de enfileirar **e** imediatamente antes de enviar:

1. marca do canal e vínculo ativo da pessoa que pediu;
2. `contacts.email_status = 'opted_in'` para a finalidade **comercial**;
3. ausência em `email_suppressions` (marca, depois organização);
4. endereço válido e não vazio, normalizado;
5. oportunidade aberta, quando a origem for o funil;
6. cota disponível.

Captura não é autorização. Não unir pessoas por telefone ou e-mail — a arquitetura já proíbe, e a
tentação aqui é grande porque o mesmo endereço aparece em dois contatos.

**Prova.** Contato com e-mail capturado e sem opt-in aparece na prévia como excluído **com motivo**,
não como destinatário.

### 4.3 Execução

- Reivindicar com prazo: `update ... set status = 'sending', claimed_at = now(), claimed_by = $worker
  where id in (select id ... for update skip locked) returning *`. Item reivindicado há mais de 10
  minutos volta para `queued` — worker morto não trava a fila.
- Campanha avulsa e sequência disputam o **mesmo** orçamento de frequência. Uma marca não monopoliza
  o ciclo: o limite por ciclo é dividido entre campanhas com fila.
- Reserva de cota é atômica e ocorre antes do envio; falha definitiva libera a reserva.

**Prova.** Dois workers simultâneos não enviam o mesmo item; matar um worker no meio não perde nem
duplica.

### 4.4 Entrega

- Enviar com `Idempotency-Key: <email_sends.id>`. Repetir a chamada com a mesma chave não gera
  segundo e-mail. **Verificar em homologação** se o provedor honra a chave e por quanto tempo — a
  arquitetura exige essa checagem antes de habilitar o recurso.
- Sucesso grava `accepted` + `provider_message_id`. Timeout grava `unknown`. Nunca `failed` por
  timeout.
- `unknown` só sai desse estado por evento do provedor ou por consulta ao provedor. Reenvio
  automático é proibido enquanto o estado for incerto.
- Evento do provedor entra por `POST /api/webhooks/resend`, com assinatura verificada, corpo bruto,
  resposta `200` imediata e gravação em `email_provider_events` pela chave `(provider, event_id)`.

Mapeamento dos eventos:

| Evento do provedor | `email_sends` | `email_events` | Supressão |
|---|---|---|---|
| `email.delivered` | `delivered`, `delivered_at` | `delivered` | — |
| `email.bounced` (permanente) | `failed`, `bounced_kind='hard'` | `bounced` | organização, `reason='bounced'` |
| `email.bounced` (temporário) | volta a `queued` com contador de tentativa | `bounced` | — |
| `email.complained` | `failed`, `bounced_kind='complaint'` | `complained` | organização, `reason='complained'` + `email_status='unsubscribed'` |
| `email.opened` | `opened_at` só na primeira vez | `opened` | — |
| `email.clicked` | `clicked_at` só na primeira vez | `clicked`, com `url` | — |

- Bounce duro e reclamação também gravam `contacts.email_status = 'unsubscribed'` com
  `email_status_at`, porque a pessoa pediu para sair na prática.
- Guarda de reputação: antes de seguir uma campanha, se `bounced / aceitos > 5%` ou
  `complained / aceitos > 0,1%`, a campanha vai para pausada com `paused_reason`, e o painel mostra o
  número que disparou. Não apaga, não cancela.

**Prova.** Um bounce duro cria supressão de organização e a campanha seguinte não tenta o endereço.
Um evento repetido não altera contador.

### 4.5 Saída

- Venda, perda, descadastro, cancelamento e bloqueio encerram a recuperação. O motivo é gravado.
- Resposta observada pausa e cria tarefa humana. **Sem detecção de resposta no piloto**: o Resend não
  faz entrada de e-mail; portanto o `Reply-To` aponta para gente, e a resposta é registrada à mão.
  Não prometer o que não existe — regra explícita da arquitetura.
- Campanha cancelada não admite novas reservas; o que já foi aceito pelo provedor não é "desenviado".
- Passos atrasados não são reativados em massa.

**Prova.** Venda antes do lembrete encerra a inscrição e não sobra envio elegível.

### 4.6 Operação

- No piloto, teto de 24 h continua sendo o limite real (`DEFAULT_DAILY_LIMIT = 20`,
  `MAX_DAILY_LIMIT = 500`, `BATCH_PER_CYCLE = 10`). Nada de prometer volume antes de medir.
- O painel mostra: fila mais antiga, aceitos, entregues, recusados, reclamações, incertos e motivo da
  pausa. Contagem agregada por marca, nunca por pessoa.
- Log não guarda corpo de mensagem, token nem chave. `provider_message_id` e id de evento bastam para
  conciliar.

---

## 5. O nó `send_email` no motor

Acrescenta um nó ao contrato do [ENGINE-SPEC](ENGINE-SPEC.md). O motor continua sendo um só.

```jsonc
{ "id": "email1", "type": "send_email",
  "template": "welcome",          // ou "subject" + "body" livres
  "subject": "Uma pergunta rápida", "body": "{{primeiro_nome}}, ...",
  "delay_minutes": 5,              // espera persistida, não timer em memória
  "next": "step2" }
```

Regras fechadas, no formato do contrato existente:

1. `cleanGraph` aceita `send_email` como tipo conhecido; `template` só com `\w` e `-`, até 40;
   `subject` até 150; `body` até 5.000; `delay_minutes` inteiro de 0 a 10.080 (sete dias); ausente
   vira 0.
2. Envio só ocorre com `email_status = 'opted_in'`, endereço não suprimido e marca atribuída. Fora
   disso, o nó registra o motivo e segue para `next` — não falha a execução.
3. A chave de deduplicação é `(flow_run_id, node_id)`, gravada em `email_sends` com `campaign_id`
   nulo. É a mesma regra de "um evento não gera dois envios".
4. O nó usa o mesmo `Mailer` e o mesmo orçamento de frequência da campanha. Um segundo caminho de
   envio é proibido: nada de `fetch` para o provedor fora de `email.ts`.
5. Espera é data persistida em UTC. Reinício do worker não perde nem adianta o passo.
6. Grafo publicado não muda sem nova versão.

**Prova.** Fluxo comentário → DM → captura de e-mail → boas-vindas em 5 minutos: o e-mail sai uma vez,
aparece na mesma tela de campanhas, conta no teto e não sai de novo se o worker reiniciar.

---

## 6. Rotas novas

| Rota | Método | Função | Cuidado |
|---|---|---|---|
| `/api/webhooks/resend` | POST | eventos de entrega | assinatura obrigatória, corpo bruto, `200` rápido, idempotente por `event_id` |
| `/api/t/o/[token]` | GET | pixel de abertura | GIF 1×1, `no-store`, só a primeira abertura conta |
| `/api/t/c/[token]` | GET | clique | destino assinado por HMAC; sem assinatura, `400`. Nunca redirecionador aberto |
| `/api/email/unsubscribe` | GET/POST | já existe | não alterar |

---

## 7. Onde isso cai no backlog

| ID | O que já estava | O que este anexo acrescenta |
|---|---|---|
| **E01** | Isolar campanhas, remetentes, supressões e limites; revisar concorrência | Tabelas de identidade e supressão (§3), reivindicação com prazo (§4.3), `Idempotency-Key`, estados `accepted`/`unknown`, aprovação bloqueada sem marca |
| **E02** | Origem, oportunidade, responsável, tarefa, linha do tempo | Inscrição com versão e data em UTC; dedupe por (oportunidade, versão, regra) |
| **E03** | Modelo no editor com espera, condição de saída, e-mail e tarefa | Contrato do nó `send_email` (§5) e atualização do ENGINE-SPEC |
| **E04** | Eventos de entrega, recusa, reclamação e resposta; supressão e conflito entre canais | Webhook, livro de eventos, mapa de estados, guarda de reputação, regra de escopo da supressão |
| **E05** | Coordenador e medição | `GET/POST /campaigns`, `approve`, `cancel`, `stats`, `suppressions` em `API_COORDENADOR.md`, com as mesmas travas do painel |
| **E06** *(opcional)* | — | Modelo com a marca: blocos fixos a partir do `brand_kit`, sem editor livre; variáveis `{{primeiro_nome}}`, `{{marca}}`; rodapé legal com endereço e descadastro |
| **E07** *(opcional)* | — | Rastreio de abertura e clique, com o texto honesto: abertura é aproximada (proxy de imagem abre o pixel), clique é confiável |

E06 e E07 ficam **depois** de E04. Rastrear um e-mail que queima domínio não resolve nada. E06 antes
de E07 porque um e-mail feio rastreado continua feio.

---

## 8. Aceite

Usa a base de teste do [plano de execução](BACKLOG-PLATAFORMA.md): Alfa (clínica e café) e Beta
(clínica de mesmo nome, outro fuso).

**Cenário de e-mail, estendido do E.** Dez oportunidades da clínica Alfa: quatro autorizadas com
endereços distintos, duas só com endereço capturado, uma recusada, uma descadastrada, uma já ganha e
uma com endereço repetido de uma elegível.

| Verificação | Resultado exigido |
|---|---|
| Prévia da sequência | 4 destinatários únicos; 6 exclusões com motivo legível |
| Mesmo endereço no café (outra marca) | permitido; recusa da clínica não bloqueia o café |
| Mesmo endereço com reclamação | bloqueado nas duas marcas da organização, e no provedor |
| Aprovação sem marca no canal | recusada com pendência, não com erro |
| Dois workers no mesmo ciclo | nenhum envio duplicado |
| Worker morto após reivindicar | item volta para a fila em 10 min, sem duplicar |
| Timeout do provedor | estado `unknown`; nenhum reenvio automático |
| Evento repetido do provedor | contador não muda |
| Bounce duro | `bounced_kind='hard'`, supressão de organização, próxima campanha não tenta |
| 6% de bounce numa campanha | campanha pausada com motivo, restante preservado |
| Venda antes do lembrete | inscrição encerrada, zero envio elegível |
| Descadastro por link | `GET` não muda nada; `POST` idempotente; segunda campanha ignora a pessoa |
| Reinício do worker com espera pendente | boas-vindas saem no horário certo, uma vez |
| Beta | nenhum total, endereço, contador ou URL de mídia da Alfa aparece em lugar nenhum |

**Comandos** (do BACKLOG): `npx tsc --noEmit`, `npm run lint`, `npm run build`,
`npx vitest run --pool=threads --no-file-parallelism`, mais PGlite e Postgres de homologação.

---

## 9. Fora do piloto

| Peça | Por quê |
|---|---|
| Rotação de servidores SMTP e "fitness" | resolve volume que o piloto não tem; exige IP e reputação próprios |
| Servidor próprio de e-mail | a arquitetura já adia; Resend até medir custo por envio |
| Verificador de lista (ZeroBounce e afins) | comprar lista não é o caso; opt-in resolve na origem |
| Editor de newsletter com arrastar e soltar | E06 é modelo com blocos fixos; editor livre quebra em cliente de e-mail |
| Detecção automática de resposta | o provedor atual não lê entrada; fica tarefa humana e registro manual |
| Domínio de rastreio próprio | só quando houver volume; `/api/t/*` no domínio do app basta no piloto |
| Webhook de saída por marca | depois de E05, e só com assinatura e repetição idempotente |

---

## 10. Decisões do dono

| Até | Escolha | Recomendação de trabalho |
|---|---|---|
| E01 | Supressão por marca ou por organização? | Recusa por marca; reclamação por organização. É o que separa relação comercial de reputação. |
| E01 | Identidade por marca desde o início ou só no modo agência? | Criar a tabela já; usar fallback da instalação enquanto não houver linha. Sem tela nova no modo pessoal. |
| E03 | Qual sequência estrear? | Proposta enviada → lembrete em 48 h → tarefa em 72 h, como já está no plano. |
| E04 | Limite de bounce para pausar | 5% duro, 0,1% de reclamação. Ajustar após o piloto, com número medido. |
| E06 | Quem escreve o modelo | Fixo por marca a partir do `brand_kit`; texto editável, layout não. |
| E07 | Rastreio ligado por padrão? | Sim, com aviso de que abertura é aproximada. Clique é a métrica de decisão. |

---

## 11. Restrições que este trabalho respeita

- Rotas, APIs, webhooks, esquema legado e interruptores ficam. Nada de atualização automática.
- Sem renomear Vercel, trocar domínio, mexer em OAuth ou `PUBLIC_URL`.
- Nenhuma migração ativa cobrança. Nenhuma migração apaga dado.
- Interface nova exige pt, es e en. Se os termos mudarem, `src/lib/terms.ts`, `TERMS.md` e
  `TERMS_VERSION` mudam juntos.
- Dados fictícios e provedores simulados nos testes. Nenhum envio real fora de homologação.
- Commit em português, fracionado. Produção exige autorização explícita do dono.
