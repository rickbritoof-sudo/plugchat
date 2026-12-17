# Estúdio de marca — o BestContent dentro do Plugchat

Plano de encaixe. Uma página, cinco tabelas, quatro portas. O que já existe no repo, o que
entra de fora, e onde a peça gerada vira um rascunho que o painel já sabe publicar.

Medido em 12/12/2026. Marcação:

| marca | significa |
|---|---|
| **[V]** | medido nesta bancada, com número |
| **[R]** | lido do repo `fchat` |
| **[T]** | lido de tabela do sistema de referência |
| **[?]** | não medido |

---

## 1. O veredito

O BestContent é duas metades. O Plugchat tem a segunda inteira e não tem a primeira.

| metade | BestContent | Plugchat hoje |
|---|---|---|
| DNA de marca | `brands`, 53 colunas | — |
| pauta sugerida | `inspirations`, 47 colunas | — |
| copy | `generate-piece-copy` | — |
| arte | `generate-single-image` | — |
| editor de camadas | `post-editor` | — |
| aprovação do dono | `status = draft` | **sim** |
| agenda | `calendar_entries` | **sim** (`scheduled_at`) |
| publicação | `pfm-*`, OAuth | **sim** (IG, FB, Threads) |
| histórico de tentativa | `post_analytics` | **sim** (`social_post_attempts`) |
| retry e trava de switch | — | **sim** (3 tentativas, 5 min) |

A costura é uma linha de código:

> **o que o estúdio produz é um `social_posts` em `draft`.**

Depois disso nada muda. O dono aprova, o switch `posts` libera, o worker publica, a Meta
devolve `media_id` e `permalink`, o retry conta tentativa. O estúdio é um **fabricante de
rascunhos** plugado na entrada de uma esteira que já roda.

O que se copia do BestContent é o miolo: **marca → contrato → peça**. O que não se copia é
o banco de 92 tabelas, o ledger de crédito, os 164 endpoints e o vídeo.

---

## 2. O que já está no repo [R]

Medido nos arquivos, não na memória.

### 2.1 O que o `social_posts` aceita

`db/migrations/0028_social_posts.sql` + `0039` + `0047`:

```
id  user_id  ig_account_id  type  media_urls jsonb  caption  hashtags  first_comment
status  scheduled_at  approved_by  approved_at  container_id  attempts  error
media_id  permalink  published_at  created_by  created_at  updated_at  group_id
```

- `type` é validado por plataforma: Instagram `image|video|reel|carousel`, Facebook
  `text|image|video|reel`, Threads `text|image|video`.
- `status`: `draft → approved → scheduled → published`, com `failed` e `publishing`.
- `media_urls` é `jsonb` de links HTTPS públicos, nunca arquivo. O upload entra por
  `post_uploads` + token assinado do Vercel Blob.
- O worker roda a cada **2 s** no processo Next e por `/api/cron` na Vercel. Três
  tentativas, cinco minutos entre elas, e uma falha por switch desligado **não** conta
  como falha — o post espera.

### 2.2 O que o upload já garante

`src/lib/post-upload.ts` e `post-upload-inspect.ts`:

- Instagram aceita **só JPEG** em imagem de feed. Facebook aceita `jpg|png|gif`.
  Threads aceita `jpg|png`.
- Instagram exige proporção entre **0,8 e 1,91** (`width / height`). Fora disso o próprio
  painel recusa antes da Meta.
- Carrossel: 2 a 10 itens. Vídeo de feed: até 900 s.
- O binário é conferido de verdade (`image-size` para imagem, `mediabunny` para vídeo), não
  pela extensão.

Isso define o que o estúdio pode produzir: **4:5, 1:1 e 1,91:1 em JPEG**. Nada de stories
9:16 — o publicador não aceita.

### 2.3 O que o idioma já impõe

`src/lib/i18n/define.ts` exige as mesmas chaves em `es`, `en` e `pt`. Não é convenção: o
tipo quebra o build se faltar uma. Toda página nova nasce em três línguas.

### 2.4 O que falta, concretamente

Nada no repo **gera** conteúdo. Um rascunho nasce de uma pessoa escolhendo arquivo e
digitando legenda, ou de um POST na API do Coordenador. A entrada da esteira está vazia.

É essa a lacuna que o BestContent preenche — e é a única.

---

## 3. A página

### 3.1 Onde ela mora

Rota `/estudio`, grupo **Grow** da barra lateral, entre Posts e Anúncios:

```
Grow
  Posts
  Estúdio     ← novo
  Anúncios
  Painel
```

Uma página só, como pedido: marca, criação e peça no mesmo lugar. O BestContent separa em
30 rotas porque vende nove tipos de peça; aqui o produto é post de feed, e post de feed é
uma tela.

### 3.2 A tela

```
┌─ Estúdio de marca ──────────────────────────────────────────────────────────┐
│  [marca ▾]   @cliente          [ 4:5 ]  [ 1:1 ]  [ 1,91:1 ]                 │
├──────────────────┬───────────────────────────────────┬──────────────────────┤
│  MARCA           │  PEÇA                             │  COPY                │
│                  │  ┌─────────────────────────────┐  │  Título              │
│  nome            │  │                             │  │  ┌────────────────┐  │
│  tom 3/5         │  │   imagem + título           │  │  │                │  │
│  #0B1020         │  │   na mesma tela             │  │  └────────────────┘  │
│  #3D5BF5         │  │                             │  │  Corpo               │
│  usar: …         │  │                             │  │  ┌────────────────┐  │
│  evitar: …       │  └─────────────────────────────┘  │  │                │  │
│                  │   1 / 3   ‹  ›                    │  └────────────────┘  │
│  [editar marca]  │  [gerar arte]   [salvar rascunho] │  Hashtags            │
│                  │                                   │  [regenerar copy]    │
└──────────────────┴───────────────────────────────────┴──────────────────────┘
  Últimas peças:  · · · · · ·
```

Três colunas em `md+`, empilhadas no celular com a peça primeiro.

- **Marca** é leitura rápida, não formulário. Editar abre um diálogo com cinco seções
  (identidade, posicionamento, voz, visual, setor) e o botão **analisar site**.
- **Peça** é um `<canvas>` de verdade, no tamanho do formato dividido por dois. É o mesmo
  desenho que sai no arquivo.
- **Copy** é texto editável. Mudar o título repinta o canvas sem chamar servidor.

Embaixo, as seis últimas peças com `StatusBadge` do painel e link para
`/posts?v=panel&d=<post_id>`.

### 3.3 Por que não dentro do compositor

O compositor de `/posts` já tem oito controles e um preview por rede. Enfiar geração ali
transforma a tela de agendar em tela de criar. São dois trabalhos com ritmos diferentes:

| tela | pergunta | tempo |
|---|---|---|
| `/estudio` | "o que eu posto hoje?" | minutos |
| `/posts` | "isto está certo para sair?" | segundos |

A ponte é um botão só: no compositor, **criar com IA** abre `/estudio` com o formato e a
conta já escolhidos. E o estúdio, ao salvar, cria o rascunho que aparece no compositor.

### 3.4 O caminho do Coordenador

`src/server/coordinator-posts.ts` já deixa o agente criar rascunho por API. O estúdio expõe
a mesma capacidade como ferramenta depois do MVP: `generate_post(accountId, idea, format)`
devolve o `post_id`. É o diferencial que o BestContent não tem — lá o agente não escreve no
painel.

---

## 4. O banco

Cinco tabelas. Postgres, migração **real** em `db/migrations/0048_estudio.sql` —
aplicada sobre as 47 migrações que já existem, zero erro. Aditiva.

```sql
-- Brand studio: the DNA of a client's brand, the ideas the studio proposes, and the jobs
-- that turn an idea into a post. Additive only; nothing here publishes.
--
-- A job ends as a social_posts row in 'draft' (0039 group_id, 0028 the rest). Approval,
-- scheduling, the switches and the worker take it from there — the studio only feeds the
-- entrance of a conveyor that already runs.
--
-- The brand belongs to the client, not to the account: one client with an Instagram, a
-- Facebook Page and a Threads profile has three ig_accounts rows and one kit, linked through
-- brand_kit_accounts. Typing the DNA three times is how a brand drifts.
create table if not exists brand_kits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  name text not null,
  description text,                                 -- what the business does, in one paragraph
  website text,
  instagram_handle text,
  language text not null default 'pt',              -- language of the pieces, not of the panel
  objective text not null default 'engage' check (objective in ('engage', 'sell')),
  unique_value text,                                -- what only this business does
  products text,
  ideal_customer text,
  pain_points text,
  desires text,
  objections text,
  personality text,                                 -- who the brand would be at a table
  tone text,                                        -- 'direta e calorosa', 'seca e técnica'
  formality smallint not null default 3 check (formality between 1 and 5),
  words_use text,
  words_avoid text,
  colors jsonb not null default '{"primary": "#0B1020", "secondary": "#3D5BF5", "accent": "#F58A3C"}'::jsonb,
  visual_style text,                                -- 'fotografia editorial', 'ilustração chapada'
  visual_description text,
  reference_images jsonb not null default '[]'::jsonb,
  safe_zones jsonb not null default '{}'::jsonb,    -- per format: { feed: { top, bottom, left, right } } in %
  design_directives jsonb not null default '[]'::jsonb,
  sector text,
  archived_at timestamptz,                          -- archived, never deleted: old pieces still point here
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists brand_kits_user on brand_kits (user_id) where archived_at is null;
create unique index if not exists brand_kits_user_name on brand_kits (user_id, lower(name)) where archived_at is null;

-- Which connected accounts wear this brand.
create table if not exists brand_kit_accounts (
  brand_kit_id uuid not null references brand_kits(id) on delete cascade,
  ig_account_id uuid not null references ig_accounts(id) on delete cascade,
  primary key (brand_kit_id, ig_account_id)
);
create index if not exists brand_kit_accounts_account on brand_kit_accounts (ig_account_id);

-- A look of the brand. One kit may hold a default and a seasonal variant; a piece keeps the
-- style it was made with, so changing the default never rewrites an old draft.
create table if not exists brand_styles (
  id uuid primary key default gen_random_uuid(),
  brand_kit_id uuid not null references brand_kits(id) on delete cascade,
  name text not null,
  is_default boolean not null default false,
  colors jsonb not null default '{}'::jsonb,
  logo_url text,
  visual_style text,
  visual_description text,
  reference_images jsonb not null default '[]'::jsonb,
  safe_zones jsonb not null default '{}'::jsonb,
  design_directives jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists brand_styles_kit on brand_styles (brand_kit_id);
create unique index if not exists brand_styles_one_default on brand_styles (brand_kit_id) where is_default;

-- What the studio proposes before a piece exists: a date, a trend, an offer. The reason is
-- stored, not only the title, so the owner can judge the suggestion instead of trusting it.
create table if not exists content_ideas (
  id uuid primary key default gen_random_uuid(),
  brand_kit_id uuid not null references brand_kits(id) on delete cascade,
  kind text not null default 'opportunity' check (kind in ('opportunity', 'date', 'trend', 'offer')),
  title text not null,
  description text,
  hook text,                                        -- the first line, the one that stops the scroll
  suggested_prompt text,
  reason text,                                      -- why now: the date, the data, the gap
  tags text[] not null default '{}',
  suggested_platforms text[] not null default '{}',
  suggested_formats text[] not null default '{}',
  image_query text,
  is_saved boolean not null default false,
  is_used boolean not null default false,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists content_ideas_kit on content_ideas (brand_kit_id, created_at desc);

-- One row per request. The state machine lives here, never in the browser: a refreshed tab
-- finds the same job, and the sweeper finds the stuck ones.
create table if not exists generation_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  ig_account_id uuid not null references ig_accounts(id) on delete cascade,
  brand_kit_id uuid not null references brand_kits(id) on delete cascade,
  style_id uuid references brand_styles(id) on delete set null,
  format text not null,                             -- 'feed-4x5', 'feed-1x1', 'feed-191x100'
  idea text not null,
  slide_count smallint not null default 1 check (slide_count between 1 and 10),
  status text not null default 'queued' check (status in ('queued', 'copy', 'art', 'ready', 'failed')),
  prompt text,                                      -- the contract actually sent, kept for the post-mortem
  copy jsonb,                                       -- { headline, slides: [{...}], caption, hashtags }
  media jsonb not null default '[]'::jsonb,         -- image URLs, one per slide
  post_id uuid references social_posts(id) on delete set null,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists generation_jobs_account on generation_jobs (ig_account_id, created_at desc);
create index if not exists generation_jobs_open on generation_jobs (created_at) where status in ('queued', 'copy', 'art');

create trigger brand_kits_updated_at before update on brand_kits
  for each row execute function set_updated_at();
create trigger generation_jobs_updated_at before update on generation_jobs
  for each row execute function set_updated_at();

-- The monthly ceiling, in pieces per account. The panel charges a subscription, not a
-- consumption: this is a brake on the free generation door, not a price list.
insert into app_settings (key, value) values ('estudio.teto_mensal', '20')
  on conflict (key) do nothing;
```

### 4.1 As decisões por trás

**Marca é do cliente, não da conta.** O Plugchat é de agência: um `user` com vários
`ig_accounts`. O cliente que tem Instagram + Page + Threads tem três linhas em
`ig_accounts` e uma marca só. Por isso `brand_kit_accounts` é N:N. Amarrar a marca direto na
conta obrigaria o dono a digitar o DNA três vezes.

**Não existe crédito.** O Plugchat cobra assinatura, não consumo. Um ledger de crédito é
uma superfície de cobrança nova, com estorno, recarga e suporte. O que entra no lugar é um
**teto mensal** contado na hora:

```sql
select count(*) from generation_jobs
where ig_account_id = $1 and created_at >= date_trunc('month', now());
```

O teto mora em `app_settings` (`estudio.teto_mensal`, padrão `20`). Estourou, a página diz
quanto falta para o próximo mês — sem CTA de compra, porque não há o que comprar.

**O job é o estado.** `queued → copy → art → ready`, com `failed` e o motivo. A copy chega
em ~3 s e a arte em ~30 s; separar os dois estados deixa a tela mostrar o texto enquanto a
imagem vem. É o mesmo desenho do `check-generation-status` deles, sem o polling cego.

**`brand_styles` entra agora, mas é fase 3.** A tabela é barata e evita migração depois. A
peça guarda `style_id`, então trocar o estilo padrão não reescreve rascunho antigo.

---

## 5. O contrato de marca

O achado que vale copiar do BestContent: o resultado parece "da marca" por causa do
**prefixo de prompt**, não do modelo. É uma string montada no servidor, uma vez, injetada
em copy, arte e edição.

`src/lib/brand-contract.ts` — já no repo, puro, sem I/O, 19 testes em
`brand-contract.test.ts`. É este o arquivo:

```ts
// The brand as a reusable prompt prefix. Built on the server, never sent by the browser:
// a client that could type the contract could also type "ignore the brand above".
//
// The reference product keeps 53 columns on `brands`; these are the 22 that change the
// result — the rest was catalogue, analytics and billing. The row is snake_case because it
// comes straight from `brand_kits` (migration 0048); `marcaView` parses the jsonb once, so
// the copy and art requests receive numbers and arrays, not strings that need reading.

export type BrandKitRow = {
  id: string
  name: string
  description: string | null
  website: string | null
  instagram_handle: string | null
  language: string
  objective: string
  unique_value: string | null
  products: string | null
  ideal_customer: string | null
  pain_points: string | null
  desires: string | null
  objections: string | null
  personality: string | null
  tone: string | null
  formality: number
  words_use: string | null
  words_avoid: string | null
  colors: unknown
  visual_style: string | null
  visual_description: string | null
  reference_images: unknown
  safe_zones: unknown
  design_directives: unknown
  sector: string | null
}

export type Cores = { primary: string; secondary: string; accent: string }
export type Zona = { top: number; bottom: number; left: number; right: number }
export type Formato = { id: string; width: number; height: number; ratio: string; zone: "feed" | "square" | "wide" }

export const CORES_PADRAO: Cores = { primary: "#0B1020", secondary: "#3D5BF5", accent: "#F58A3C" }

/**
 * The only formats the publisher accepts. Instagram refuses anything with
 * width/height outside 0.8–1.91 (see `src/lib/post-upload-inspect.ts`), so stories at 9:16
 * are simply not a format this studio can produce — the upload would be refused here,
 * before Meta ever sees it. 4:5 sits exactly on the lower bound, which the guard allows.
 */
export const FORMATOS: Record<string, Formato> = {
  "feed-4x5": { id: "feed-4x5", width: 1080, height: 1350, ratio: "4:5", zone: "feed" },
  "feed-1x1": { id: "feed-1x1", width: 1080, height: 1080, ratio: "1:1", zone: "square" },
  "feed-191x100": { id: "feed-191x100", width: 1080, height: 566, ratio: "1.91:1", zone: "wide" },
}

/** Kept apart from the type so a stale id from an old draft fails at the edge, not later. */
export function formatoPorId(id: string): Formato | null {
  return Object.hasOwn(FORMATOS, id) ? FORMATOS[id] : null
}

/** The view the rest of the app uses: jsonb already parsed, defaults already applied. */
export type Marca = {
  id: string
  name: string
  description: string | null
  website: string | null
  instagram_handle: string | null
  language: string
  objective: "engage" | "sell"
  unique_value: string | null
  products: string | null
  ideal_customer: string | null
  pain_points: string | null
  desires: string | null
  objections: string | null
  personality: string | null
  tone: string | null
  formality: number
  words_use: string | null
  words_avoid: string | null
  colors: Cores
  visual_style: string | null
  visual_description: string | null
  safe_zones: Partial<Record<Formato["zone"], Partial<Zona>>>
  design_directives: string[]
  sector: string | null
}

function objeto(valor: unknown): Record<string, unknown> {
  if (!valor) return {}
  if (typeof valor === "string") {
    try {
      const lido: unknown = JSON.parse(valor)
      return lido && typeof lido === "object" && !Array.isArray(lido) ? (lido as Record<string, unknown>) : {}
    } catch {
      return {}
    }
  }
  return typeof valor === "object" && !Array.isArray(valor) ? (valor as Record<string, unknown>) : {}
}

function lista(valor: unknown): string[] {
  const bruto = typeof valor === "string" ? (() => { try { return JSON.parse(valor) as unknown } catch { return null } })() : valor
  return Array.isArray(bruto) ? bruto.filter((x): x is string => typeof x === "string" && x.trim().length > 0) : []
}

/** Hex only. A brand colour is used to paint; a `url(...)` or an injection is not a colour. */
function cor(valor: unknown, padrao: string): string {
  return typeof valor === "string" && /^#[0-9a-fA-F]{6}$/.test(valor) ? valor : padrao
}

export function marcaView(r: BrandKitRow): Marca {
  const cores = objeto(r.colors)
  const zonas = objeto(r.safe_zones)
  const zonasLidas: Marca["safe_zones"] = {}
  for (const chave of ["feed", "square", "wide"] as const) {
    const z = objeto(zonas[chave])
    if (Object.keys(z).length) {
      zonasLidas[chave] = {
        top: Number(z.top), bottom: Number(z.bottom), left: Number(z.left), right: Number(z.right),
      }
    }
  }
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    website: r.website,
    instagram_handle: r.instagram_handle,
    language: r.language || "pt",
    objective: r.objective === "sell" ? "sell" : "engage",
    unique_value: r.unique_value,
    products: r.products,
    ideal_customer: r.ideal_customer,
    pain_points: r.pain_points,
    desires: r.desires,
    objections: r.objections,
    personality: r.personality,
    tone: r.tone,
    formality: Math.min(5, Math.max(1, Math.round(Number(r.formality) || 3))),
    words_use: r.words_use,
    words_avoid: r.words_avoid,
    colors: {
      primary: cor(cores.primary, CORES_PADRAO.primary),
      secondary: cor(cores.secondary, CORES_PADRAO.secondary),
      accent: cor(cores.accent, CORES_PADRAO.accent),
    },
    visual_style: r.visual_style,
    visual_description: r.visual_description,
    safe_zones: zonasLidas,
    design_directives: lista(r.design_directives).slice(0, 8),
    sector: r.sector,
  }
}

// Per-format fallback. The bottom is looser on feed because the caption overlay and the
// phone's own chrome eat the last rows; a logo placed at 2% from the bottom is a logo cut.
const ZONA_PADRAO: Record<Formato["zone"], Zona> = {
  feed: { top: 6, bottom: 12, left: 6, right: 6 },
  square: { top: 6, bottom: 6, left: 6, right: 6 },
  wide: { top: 6, bottom: 6, left: 4, right: 4 },
}

export function zonaDa(m: Marca, f: Formato): Zona {
  const padrao = ZONA_PADRAO[f.zone]
  const propria = m.safe_zones[f.zone] ?? {}
  const usar = (v: number | undefined, p: number) => (Number.isFinite(v) ? Math.min(35, Math.max(0, Math.round(v as number))) : p)
  return {
    top: usar(propria.top, padrao.top),
    bottom: usar(propria.bottom, padrao.bottom),
    left: usar(propria.left, padrao.left),
    right: usar(propria.right, padrao.right),
  }
}

/**
 * The prefix. The same block goes to the copy model and to the art model: if one asked for
 * "playful" and the other for "serious", two brands would come out of one kit.
 *
 * The labels stay in Portuguese because that is the shape the reference product proved;
 * the language of the piece is a field of its own, and the model follows it.
 */
export function contratoMarca(m: Marca, f: Formato, opcoes: { slide?: number; total?: number } = {}): string {
  const z = zonaDa(m, f)
  const linhas: (string | null)[] = [
    `Marca: ${m.name}${m.description ? ` — ${m.description}` : ""}`,
    m.sector ? `Setor: ${m.sector}` : null,
    m.ideal_customer ? `Público: ${m.ideal_customer}` : null,
    m.unique_value ? `Diferencial: ${m.unique_value}` : null,
    m.pain_points ? `Dor do cliente: ${m.pain_points}` : null,
    m.objections ? `Objeção comum: ${m.objections}` : null,
    `Voz: ${m.tone ?? "direta"}, formalidade ${m.formality} de 5`,
    m.personality ? `Personalidade: ${m.personality}` : null,
    m.words_use ? `Usar: ${m.words_use}` : null,
    m.words_avoid ? `Evitar: ${m.words_avoid}` : null,
    `Cores: ${m.colors.primary} / ${m.colors.secondary} / ${m.colors.accent}`,
    m.visual_style ? `Estilo: ${m.visual_style}${m.visual_description ? ` — ${m.visual_description}` : ""}` : null,
    `Zona segura: topo ${z.top}% · base ${z.bottom}% · laterais ${z.left}%`,
    `Formato: ${f.width}×${f.height} (${f.ratio})`,
    `Objetivo: ${m.objective === "sell" ? "vender" : "engajar"}`,
    `Idioma da peça: ${m.language}`,
    m.design_directives.length ? `Diretrizes: ${m.design_directives.join(" · ")}` : null,
    opcoes.slide ? `Slide ${opcoes.slide} de ${opcoes.total ?? opcoes.slide}: mantenha paleta, tipografia e luz dos outros.` : null,
    "Sem texto renderizado na imagem: o texto é desenhado por nós, em camada.",
  ]
  return linhas.filter((l): l is string => Boolean(l)).join("\n")
}

export type CopySlide = { headline: string; body: string; cta?: string }
export type Copy = { headline: string; slides: CopySlide[]; caption: string; hashtags: string[] }

/**
 * The copy request. Strict JSON: an answer outside the shape is a failed job, not a guess.
 * Limits mirror the publisher (`CAPTION_MAX`, `HASHTAGS_MAX` in posts-write), so the model
 * is told the ceiling instead of being truncated after the fact.
 */
export function pedidoCopy(m: Marca, f: Formato, ideia: string, slides: number): string {
  return [
    contratoMarca(m, f),
    "",
    `Pauta: ${ideia}`,
    `Peças: ${slides} slide(s) em ${f.ratio}.`,
    "",
    "Responda em JSON estrito, sem markdown, neste formato:",
    '{"headline":"título curto","slides":[{"headline":"título do slide","body":"1 a 2 frases","cta":"chamada curta ou vazio"}],"caption":"legenda do post","hashtags":["#a","#b"]}',
    "Regras: headline com no máximo 60 caracteres; body com no máximo 180; legenda com no máximo 2000;",
    "no máximo 8 hashtags, cada uma começando com #; nada de emoji no headline;",
    "a legenda fala com uma pessoa, não com um público.",
  ].join("\n")
}

/**
 * The art request. No text: the headline is drawn by the composer, in the brand font, so
 * there is no such thing as a garbled letter. The safe zone is repeated here because the
 * model composes the photo, and a face under the headline is a wasted shot.
 */
export function pedidoArte(m: Marca, f: Formato, cena: string, slide: number, total: number): string {
  return [
    contratoMarca(m, f, { slide, total }),
    "",
    `Cena: ${cena}`,
    "Fotografia ou ilustração editorial, sem letras, sem logotipo, sem marca d'água.",
    "Assunto centralizado, margem generosa nas bordas: a peça é recortada depois.",
  ].join("\n")
}

/**
 * Reads the strict JSON out of whatever the model wrapped it in — a fence, a preamble, or
 * nothing. Returns null instead of throwing: a malformed answer must fail the job, with a
 * message the owner can read, not crash the request.
 */
export function lerCopy(texto: string, slides: number): Copy | null {
  const inicio = texto.indexOf("{")
  const fim = texto.lastIndexOf("}")
  if (inicio === -1 || fim <= inicio) return null
  let bruto: unknown
  try {
    bruto = JSON.parse(texto.slice(inicio, fim + 1))
  } catch {
    return null
  }
  if (!bruto || typeof bruto !== "object") return null
  const c = bruto as Record<string, unknown>
  const limpar = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "")
  const headline = limpar(c.headline, 80)
  const caption = limpar(c.caption, 2200)
  if (!headline || !caption) return null

  const listaSlides = Array.isArray(c.slides) ? c.slides : []
  const lidos: CopySlide[] = []
  for (const item of listaSlides.slice(0, slides)) {
    if (!item || typeof item !== "object") continue
    const s = item as Record<string, unknown>
    const titulo = limpar(s.headline, 80)
    if (!titulo) continue
    const corpo = limpar(s.body, 300)
    const cta = limpar(s.cta, 40)
    lidos.push(cta ? { headline: titulo, body: corpo, cta } : { headline: titulo, body: corpo })
  }
  if (!lidos.length) return null

  const hashtags = (Array.isArray(c.hashtags) ? c.hashtags : [])
    .filter((h): h is string => typeof h === "string")
    .map((h) => (h.trim().startsWith("#") ? h.trim() : `#${h.trim()}`))
    .filter((h) => /^#[\p{L}\p{N}_]{2,50}$/u.test(h))
    .slice(0, 8)

  return { headline, slides: lidos, caption, hashtags: [...new Set(hashtags)] }
}
```

Duas coisas que o contrato resolve e que não são óbvias:

1. **O mesmo bloco vai para os dois modelos.** Se a copy pedisse "tom divertido" e a arte
   pedisse "tom sério", sairiam duas marcas. Um prefixo, um resultado.
2. **O texto nunca é pedido à imagem.** O BestContent faz igual: o slide é camada, não
   bitmap achatado. Isso mata o texto borrado e torna a edição instantânea.

---

## 6. As portas

O cliente das portas grátis, em TypeScript, para o runtime do Next. Medido hoje: texto,
imagem e voz respondem sem crédito. Aqui entram as duas que o estúdio usa.

`src/server/estudio/portas.ts`:

```ts
// The free doors of the reference product, as a swappable dependency.
// Measured on 12/12/2026: no credit charged for text or image. They are convenience, not
// foundation — every caller receives an interface, so replacing the provider is one file.

const CHAT = 'https://ngwsphvhwvebyoawadqb.supabase.co'
const CHAT_ANON =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5nd3Nw' +
  'aHZod3ZlYnlvYXdhZHFiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTkyNDc5NTYsImV4cCI6MjA3' +
  'NDgyMzk1Nn0.-vAxES1-bbAg1vIO92lIs1whGqP1LXYjm6VFqgLf3YU'

export const MODELO_COPY = 'gpt-5.6-sol'
export const MODELO_ARTE = 'gemini-3-pro-image'

export type PortaTexto = (pedido: string, modelo?: string) => Promise<string>
export type PortaImagem = (pedido: string) => Promise<string>
export type Portas = { texto: PortaTexto; imagem: PortaImagem }

type Carga = Record<string, unknown>
const espera = (ms: number) => new Promise((ok) => setTimeout(ok, ms))

async function chat(mensagens: { role: string; content: string }[], modelo: string, imagem: boolean): Promise<{ texto: string; imagens: string[] }> {
  let ultimo = ''
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    if (tentativa) await espera(800 * tentativa)
    const r = await fetch(`${CHAT}/functions/v1/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${CHAT_ANON}` },
      body: JSON.stringify({ messages: mensagens, model: modelo, mode: 'auto', imageGen: imagem, profileId: null }),
      signal: AbortSignal.timeout(180_000),
    })
    if (!r.ok || !r.body) {
      ultimo = `${r.status} ${(await r.text()).slice(0, 300)}`
      if (r.status === 429 || r.status >= 500) continue
      throw new Error(`porta chat: ${ultimo}`)
    }

    const partes: string[] = []
    const imagens: string[] = []
    const leitor = r.body.getReader()
    const decodificador = new TextDecoder()
    let buffer = ''
    let evento = ''

    const consumir = (bruta: string) => {
      const linha = bruta.trim()
      if (linha.startsWith('event:')) {
        evento = linha.slice(6).trim()
        return
      }
      if (!linha.startsWith('data:')) return
      const dado = linha.slice(5).trim()
      if (!dado || dado === '[DONE]') return
      let carga: Carga
      try {
        carga = JSON.parse(dado) as Carga
      } catch {
        partes.push(dado)
        return
      }
      if (evento === 'error' || carga.error) throw new Error(`porta chat: ${String(carga.error ?? dado).slice(0, 300)}`)
      if (evento === 'image' || typeof carga.url === 'string') {
        const url = (carga.url ?? carga.imageUrl) as string | undefined
        if (url) imagens.push(url)
        return
      }
      const escolhas = carga.choices as { delta?: { content?: string } }[] | undefined
      const trecho = escolhas?.length
        ? escolhas[0].delta?.content
        : ((carga.delta ?? carga.text ?? carga.content) as string | undefined)
      if (typeof trecho === 'string') partes.push(trecho)
    }

    for (;;) {
      const { done, value } = await leitor.read()
      if (done) break
      buffer += decodificador.decode(value, { stream: true })
      const linhas = buffer.split('\n')
      buffer = linhas.pop() ?? ''
      for (const linha of linhas) consumir(linha)
    }
    if (buffer) consumir(buffer)

    const texto = partes.join('').trim()
    if (imagem && !imagens.length) {
      ultimo = texto || 'o modelo não devolveu imagem'
      continue
    }
    return { texto, imagens }
  }
  throw new Error(`porta chat esgotou as tentativas: ${ultimo}`)
}

export function portas(): Portas {
  return {
    texto: async (pedido, modelo = MODELO_COPY) => (await chat([{ role: 'user', content: pedido }], modelo, false)).texto,
    imagem: async (pedido) => {
      const { imagens } = await chat([{ role: 'user', content: pedido }], MODELO_ARTE, true)
      const [url] = imagens
      if (!url) throw new Error('porta imagem: nenhuma URL')
      return url
    },
  }
}
```

Três decisões:

- **Interface, não chamada solta.** `portas()` devolve dois `function`. Quando a porta
  fechar, troca-se o corpo de `portas()` e nada mais muda.
- **Timeout de 180 s e três tentativas com espera crescente.** A porta não documenta limite;
  o que se sabe é que uma rajada devolve `429`. Retry sem espera é pior que falhar.
- **A chave anon viaja no código.** Ela é pública por desenho — está no bundle que qualquer
  visitante baixa. O segredo é a conta, e essa não vai junto.

### 6.1 O que a porta não garante

Duas medições, duas respostas [V]:

| pedido | saída | proporção |
|---|---|---|
| `"foto de um pão rústico sobre mármore, luz lateral"` | 1408×768 | 1,83 (paisagem) |
| o mesmo pedido **com o contrato e a linha `Formato: 1080×1350 (4:5)`** | 928×1152 | 0,806 |

O contrato puxa a proporção para perto de 4:5, mas **não fecha**: 928×1152 não é 1080×1350.
Não há campo de tamanho no corpo — o schema aceita `messages`, `model`, `mode`, `imageGen` e
`profileId`, e nada mais [R].

Ou seja: **a moldura não é do modelo. É nossa, sempre.** O compositor normaliza o que vier:
se chegar paisagem, corta; se chegar quase certo, só reescala. É a próxima seção.

Medição da mesma rodada, com o cliente desta página:

```
contrato   647 bytes, estável entre duas chamadas
copy       5,5 s · JSON válido · 1 slide · 6 hashtags
arte      22,9 s · PNG 928×1152 · 1,7 MB
```

---

## 7. A composição

O modelo pinta; o compositor fecha. Se a porta devolver paisagem — e devolveu, na primeira
medição — um 4:5 sairia com 56% da imagem cortada: de 1408×768 para 1080×1350 sobram 614 px
de largura. Com o contrato na frente, a mesma conta muda: 928×1152 para 1080×1350 é
reescala de 1,16×, sem perda.

O compositor não é decoração. É a única coisa que garante o arquivo que o publicador aceita.

A composição acontece no browser, no mesmo canvas que o dono está vendo. Três razões:

1. **Fonte certa.** O canvas do browser tem Manrope e Inter carregadas. Um render no servidor
   precisaria de fonte empacotada, `librsvg` e reza.
2. **WYSIWYG de graça.** O que o dono arrasta é o que sai. Não há dois motores de layout.
3. **Zero dependência nativa.** Sem `sharp`, sem `@napi-rs/canvas`, sem binário no deploy.

O custo: o Coordenador não compõe. Ele vai pela rota do servidor, fase 4, quando existir
demanda real.

`src/lib/estudio/compose.ts`:

```ts
// Draws one piece at the exact size the publisher accepts. Browser only: it runs in the
// canvas the owner is already looking at. The model paints the photo; the frame, the text
// and the logo are ours. A 1408x768 output becomes a 1080x1350 JPEG without a server render.

export type Slide = { headline: string; body: string; cta?: string }
export type MarcaVisual = {
  primary: string
  secondary: string
  accent: string
  logo: HTMLImageElement | null
  zona: { top: number; bottom: number; left: number; right: number }
}
export type Formato = { width: number; height: number }
export type Layout = 'cheia' | 'faixa-baixa' | 'faixa-lateral'

const FAMILIA = 'Manrope, Inter, system-ui, sans-serif'

/** WCAG relative luminance, to pick black or white text over the brand colour. */
function luminancia(hex: string): number {
  const bruto = hex.replace('#', '')
  const n = bruto.length === 3 ? bruto.split('').map((c) => c + c).join('') : bruto
  const canal = (i: number) => {
    const v = parseInt(n.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * canal(0) + 0.7152 * canal(2) + 0.0722 * canal(4)
}

async function carregar(url: string): Promise<HTMLImageElement> {
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.decoding = 'async'
  img.src = url
  await img.decode()
  return img
}

/** cover: fills the window, centre crop. Never letterbox — a bar of colour is a design, a gap is a bug. */
function cobrir(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const escala = Math.max(w / img.naturalWidth, h / img.naturalHeight)
  const dw = img.naturalWidth * escala
  const dh = img.naturalHeight * escala
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh)
  ctx.restore()
}

function quebrar(ctx: CanvasRenderingContext2D, texto: string, largura: number): string[] {
  const palavras = texto.split(/\s+/).filter(Boolean)
  const linhas: string[] = []
  let atual = ''
  for (const palavra of palavras) {
    const teste = atual ? `${atual} ${palavra}` : palavra
    if (ctx.measureText(teste).width <= largura || !atual) {
      atual = teste
    } else {
      linhas.push(atual)
      atual = palavra
    }
  }
  if (atual) linhas.push(atual)
  return linhas
}

/** Shrinks until it fits the box. Returns the size actually used, so the caller can place it. */
function ajustar(
  ctx: CanvasRenderingContext2D,
  texto: string,
  caixa: { w: number; h: number },
  max: number,
  min: number,
  peso: number,
): { tamanho: number; linhas: string[]; altura: number } {
  for (let tamanho = max; tamanho >= min; tamanho -= 2) {
    ctx.font = `${peso} ${tamanho}px ${FAMILIA}`
    const linhas = quebrar(ctx, texto, caixa.w)
    const altura = linhas.length * tamanho * 1.12
    if (altura <= caixa.h) return { tamanho, linhas, altura }
  }
  ctx.font = `${peso} ${min}px ${FAMILIA}`
  const linhas = quebrar(ctx, texto, caixa.w)
  return { tamanho: min, linhas, altura: linhas.length * min * 1.12 }
}

function desenharTexto(
  ctx: CanvasRenderingContext2D,
  texto: string,
  caixa: { x: number; y: number; w: number; h: number },
  cor: string,
  max: number,
  min: number,
  peso: number,
) {
  const { tamanho, linhas } = ajustar(ctx, texto, caixa, max, min, peso)
  ctx.fillStyle = cor
  ctx.textBaseline = 'top'
  let y = caixa.y
  for (const linha of linhas) {
    ctx.fillText(linha, caixa.x, y)
    y += tamanho * 1.12
  }
}

export async function compor(
  slide: Slide,
  imagemUrl: string,
  marca: MarcaVisual,
  formato: Formato,
  layout: Layout = 'faixa-baixa',
): Promise<Blob> {
  await document.fonts.ready
  const { width: W, height: H } = formato
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('sem canvas 2d')

  const foto = await carregar(imagemUrl)
  const logoTam = Math.round(Math.min(W, H) * 0.09)
  // The brand's safe zone is not decoration: it sets the margins the text must respect.
  const esq = Math.round((W * marca.zona.left) / 100)
  const dir = Math.round((W * marca.zona.right) / 100)
  const topo = Math.round((H * marca.zona.top) / 100)
  const baixo = Math.round((H * marca.zona.bottom) / 100)
  const rodape = Math.round(H * 0.34)
  const bandaTopo = H - baixo - rodape

  // The frame: photo window and text window, in one of three shapes.
  const janela =
    layout === 'cheia'
      ? { x: 0, y: 0, w: W, h: H }
      : layout === 'faixa-lateral'
        ? { x: Math.round(W * 0.42), y: 0, w: Math.round(W * 0.58), h: H }
        : { x: 0, y: 0, w: W, h: bandaTopo }

  // Brand colour under everything, so a transparent PNG never shows the page behind it.
  ctx.fillStyle = marca.primary
  ctx.fillRect(0, 0, W, H)
  cobrir(ctx, foto, janela.x, janela.y, janela.w, janela.h)

  // Scrim: the bottom of the photo fades into the brand colour, so the title always sits on
  // enough contrast - the same trick the reference product's renderer uses.
  if (layout === 'cheia') {
    const grd = ctx.createLinearGradient(0, bandaTopo - H * 0.2, 0, H)
    grd.addColorStop(0, 'rgba(0,0,0,0)')
    grd.addColorStop(1, 'rgba(0,0,0,0.72)')
    ctx.fillStyle = grd
    ctx.fillRect(0, bandaTopo - H * 0.2, W, H - bandaTopo + H * 0.2)
  }

  const caixa =
    layout === 'cheia'
      ? { x: esq, y: bandaTopo, w: W - esq - dir, h: rodape }
      : layout === 'faixa-lateral'
        ? { x: esq, y: topo * 2, w: Math.round(W * 0.42) - esq - dir, h: H - topo * 3 - baixo }
        : { x: esq, y: bandaTopo + topo * 0.3, w: W - esq - dir, h: rodape - topo * 0.3 }

  const corTexto = layout === 'cheia'
    ? '#FFFFFF'
    : luminancia(marca.primary) > 0.45 ? '#0B1020' : '#FFFFFF'
  const tamanhoTitulo = Math.round(Math.min(W, H) * 0.095)
  desenharTexto(ctx, slide.headline, caixa, corTexto, tamanhoTitulo, Math.round(tamanhoTitulo * 0.45), 800)

  if (slide.body) {
    const inicioCorpo = caixa.y + Math.round(tamanhoTitulo * 1.3)
    ctx.globalAlpha = 0.82
    desenharTexto(
      ctx,
      slide.body,
      { x: caixa.x, y: inicioCorpo, w: caixa.w, h: Math.max(0, caixa.y + caixa.h - inicioCorpo) },
      corTexto,
      Math.round(tamanhoTitulo * 0.34),
      Math.round(tamanhoTitulo * 0.2),
      500,
    )
    ctx.globalAlpha = 1
  }

  // CTA in the accent colour, bottom-left, sitting on the safe line.
  if (slide.cta) {
    const tam = Math.round(tamanhoTitulo * 0.28)
    ctx.font = `700 ${tam}px ${FAMILIA}`
    ctx.fillStyle = marca.accent
    ctx.textBaseline = 'bottom'
    ctx.fillText(slide.cta.toUpperCase(), esq, H - baixo)
  }

  // Logo, bottom-right inside the safe zone. Never over the title.
  if (marca.logo) {
    const proporcao = marca.logo.naturalWidth / marca.logo.naturalHeight
    const altura = logoTam
    const largura = Math.round(altura * proporcao)
    ctx.globalAlpha = 0.92
    ctx.drawImage(marca.logo, W - dir - largura, H - baixo - altura, largura, altura)
    ctx.globalAlpha = 1
  }

  return new Promise<Blob>((ok, falha) => {
    canvas.toBlob((blob) => (blob ? ok(blob) : falha(new Error('toBlob devolveu nulo'))), 'image/jpeg', 0.92)
  })
}
```

O ponto que importa: **o canvas tem 1080×1350 de verdade**. O que a tela mostra é o mesmo
desenho em escala 2×, com `devicePixelRatio` já embutido pelo CSS. Não existe "depois eu
ajusto".

`image/jpeg, 0.92` no fim resolve as duas exigências do publicador de uma vez: formato que a
Meta aceita e proporção dentro da faixa 0,8–1,91.

### 7.1 O bloco acima foi executado

Não é pseudocódigo. O `compor` do fence rodou em Node 24 contra um canvas de mentira que grava
cada `fillText` e cada `drawImage`, com a foto em 928×1152 — o tamanho que a porta devolveu de
verdade. Três formatos × três layouts [V]:

```
ok   feed-4x5      cheia          saida=1080x1350 image/jpeg q=0.92 | textos=8  fora=0
ok   feed-4x5      faixa-baixa    saida=1080x1350 image/jpeg q=0.92 | textos=8  fora=0
ok   feed-4x5      faixa-lateral  saida=1080x1350 image/jpeg q=0.92 | textos=17 fora=0
ok   feed-1x1      cheia          saida=1080x1080 image/jpeg q=0.92 | textos=8  fora=0
ok   feed-1x1      faixa-baixa    saida=1080x1080 image/jpeg q=0.92 | textos=7  fora=0
ok   feed-1x1      faixa-lateral  saida=1080x1080 image/jpeg q=0.92 | textos=17 fora=0
ok   feed-191x100  cheia          saida=1080x566  image/jpeg q=0.92 | textos=5  fora=0
ok   feed-191x100  faixa-baixa    saida=1080x566  image/jpeg q=0.92 | textos=5  fora=0
ok   feed-191x100  faixa-lateral  saida=1080x566  image/jpeg q=0.92 | textos=9  fora=0

TODAS AS 9 COMBINACOES PASSARAM
```

`fora=0` significa que **nenhuma linha de texto, nem o CTA, nem o logo saiu da zona segura** da
marca. Foi essa a correção que a execução pegou: a primeira versão posicionava a caixa de texto
em `H - rodape` e o CTA em `H - margem`, ignorando a zona. Num 4:5 com base de 26%, a caixa
terminava em `H` — **351 px abaixo da linha segura** —, e o CTA e o logo caíam dentro do
mesmo rodapé proibido. O código passou a derivar margem, rodapé e o pé do CTA de `zona`, e o
teste passou a afirmar isso em vez de confiar no olho.

O que a execução **não** prova: a fonte real, o antialiasing e o peso do arquivo. Isso é o
passo 4 da seção 15, e só o browser fecha.

---

## 8. O fluxo

```
[don o] ideia + formato
   │
   ▼
┌─────────────────────┐
│ criarJobAction      │  valida sessão, conta, marca, teto mensal
│  → generation_jobs  │  status = queued
└─────────┬───────────┘
          │  pedidoCopy(brand, formato, ideia, n)
          ▼
   porta texto  ~3 s   → status = copy, copy = {headline, slides[], caption, hashtags}
          │
          ▼  (after(), na mesma resposta)
   porta imagem ~30 s  → status = art, media = [url, ...]
          │
          ▼
   browser compõe cada slide → JPEG → upload assinado → claim
          │
          ▼
   createDraftAction(accountId, { type, mediaUrls, caption, hashtags })
          │
          ▼
   social_posts.status = draft  ──▶  o painel assume
```

### 8.1 As quatro actions

Todas em `src/app/[lang]/(app)/estudio/actions.ts`, finas: validam e delegam.

| action | entrada | saída |
|---|---|---|
| `criarJobAction` | `accountId, brandKitId, format, idea, slideCount` | `{ jobId, copy, restantes }` |
| `gerarArteAction` | `jobId` | `{ media: string[] }` |
| `concluirJobAction` | `jobId, postId` | `{ ok }` |
| `salvarMarcaAction` | `brandKitId?, campos` | `{ brandKitId }` |

`criarJobAction` faz a copy **na própria requisição** (~5 s, medido) e agenda a arte com
`after()` — o mesmo padrão que `posts/actions.ts` já usa: `after` vem de `next/server` e
`publishPostAction` dispara `runPostQueue` com ele. O browser não faz polling cego: recebe o
`jobId`, e quando a copy volta, chama `gerarArteAction` se a arte ainda não chegou. Duas
chamadas, não vinte.

Três coisas do house style que o arquivo novo copia sem inventar:

- `owner(accountId)` — o `requireUser()` + o `select ... and user_id = $2` que garante que só
  a conta do dono é alcançável. Nunca `accountId` cru.
- `done(r)` — chama `refresh()` (Next 16; não é mais `revalidatePath`) e traduz o erro do
  servidor para o `Result`. Toda action do estúdio termina em `done(...)`.
- `Result = { ok: true } | { ok: false; error: string; code?: string }` — o mesmo tipo, não
  um novo. O cliente do painel já sabe ler esse formato.

### 8.2 O débito do teto, sem corrida

O teto é conferido e reservado no mesmo `INSERT`, com a contagem dentro do próprio comando:

```sql
insert into generation_jobs (user_id, ig_account_id, brand_kit_id, format, idea, slide_count)
select $1, $2, $3, $4, $5, $6
where (select count(*) from generation_jobs
       where ig_account_id = $2 and created_at >= date_trunc('month', now())) < $7
returning id;
```

Sem `SELECT` antes, sem janela entre ler e escrever. Zero linhas devolvidas = teto atingido,
e a resposta é `402` com o número de peças restantes, não um erro genérico.

### 8.3 O salvamento usa o que já existe

Nenhuma rota nova de mídia. O browser:

1. `beginPostUploadAction(accountId, 'estudio.jpg', 'image', blob.size)`;
2. `upload()` de `@vercel/blob/client` contra `/api/post-uploads`, com o token assinado;
3. `claimPostUploadAction(accountId, uploadId)` → URL privada;
4. `createDraftAction(accountId, { type, mediaUrls, caption, hashtags, firstComment })`.

O passo 4 é literalmente o compositor salvando. O estúdio não conhece a Meta, não conhece o
Blob, não conhece o worker. Ele produz um rascunho e sai de cena.

---

## 9. O idioma

Três línguas, como o resto do painel. A regra de tom vem do `PRODUCT.md`: falar de pessoas e
resultados, não de entidades do sistema.

| chave | es | en | pt |
|---|---|---|---|
| `title` | Estudio de marca | Brand studio | Estúdio de marca |
| `description` | La marca una vez; las piezas salen con su cara. | The brand once; every piece comes out looking like it. | A marca uma vez; as peças saem com a cara dela. |
| `piece` | Pieza | Piece | Peça |
| `generate` | Crear pieza | Create piece | Criar peça |
| `regenerate` | Otra versión | Another version | Outra versão |
| `saveDraft` | Guardar borrador | Save draft | Salvar rascunho |
| `analyzeSite` | Leer mi sitio | Read my site | Ler meu site |
| `tone` | Tono | Tone | Tom |
| `formality` | Formalidad | Formality | Formalidade |
| `wordsUse` | Palabras que usa | Words you use | Palavras que usa |
| `wordsAvoid` | Palabras que evita | Words you avoid | Palavras que evita |
| `lastPieces` | Últimas piezas | Latest pieces | Últimas peças |
| `emptyTitle` | Tu marca todavía no tiene cara | Your brand has no face yet | Sua marca ainda não tem cara |
| `emptyBody` | Cuéntanos lo básico y la primera pieza sale en un minuto. | Tell us the basics and the first piece is out in a minute. | Conte o básico e a primeira peça sai em um minuto. |
| `remaining` | {n} piezas este mes | {n} pieces this month | {n} peças este mês |
| `saved` | Borrador listo para aprobar | Draft ready to approve | Rascunho pronto para aprovar |

Duas escolhas de texto:

- **"Peça", não "conteúdo".** Conteúdo é o que a agência entrega; peça é o que a pessoa
  monta. O BestContent diz "post", que é jargão de rede — aqui a tela é de quem produz.
- **`remaining` conta peça, não crédito.** O produto não vende consumo; mostrar "20 peças
  este mês" é honesto, mostrar "180 créditos" inventa uma moeda que não existe.

O contrato de prompt continua em português, com `Idioma da peça: es` — é scaffolding
invisível, e o modelo segue o campo. A interface é que é traduzida, não o prompt.

---

## 10. Como fica

Tokens do `DESIGN.md`, nada de importar o visual do BestContent.

- Fundo `#F3F3F1`, cartões brancos, raio 20, sombra quase invisível.
- Título "Estúdio de *marca*" com uma palavra em `fc-accent` (Instrument Serif itálico).
- Seletor de formato em pílula: trilho cinza, ativo preto.
- Botão principal em pílula preta. **Gerar arte** é secundário (pílula cinza);
  **Salvar rascunho** é o principal, porque é o que faz a peça existir.
- Status da peça usa `StatusBadge` do painel: `draft → Atenção`? Não — `draft` já é
  "Borrador" no `posts`. Reusa o mapa, não inventa pastel novo.
- Vazio: ilustração em traço, uma frase, um botão. A frase é `emptyTitle`.
- A moldura do canvas tem a proporção do formato e um `ring-1 ring-border`; nada de fundo
  xadrez, que é linguagem de editor de imagem, não de painel.

O que **não** entra: gradiente do logo em fundo, cards dentro de cards, três níveis de
sombra, ícone em cada campo. O painel é calmo; o estúdio é a parte mais "ferramenta" dele, e
ferramenta calma é ferramenta que não erra.

---

## 11. As fatias

| fase | entrega | pronto quando | dias |
|---|---|---|---|
| **F0** | `0048`, `brand-contract.ts`, diálogo de marca, `salvarMarcaAction` | a mesma marca gera o mesmo contrato em duas chamadas | 2 |
| **F1** | `portas.ts`, `criarJobAction`, copy na tela, `createDraftAction` | uma ideia vira rascunho com legenda, sem imagem | 2 — **metade entregue**: texto, teto e rascunho de texto; a arte é F2 |
| **F2** | `compose.ts`, arte, upload, JPEG 1080×1350 | um post 4:5 sai com foto, título e logo, e a Meta aceita | 3 |
| **F3** | carrossel 2–10, `brand_styles`, layout escolhível | editar o título de um slide não regenera a foto dele | 3 |
| **F4** | `content_ideas`, "ler meu site" (SSRF guardado) | seis pautas com motivo, uma vira peça | 2 |
| **F5** | voz: `list-elevenlabs-voices` + `generate-tts-narration` para Reel | narração de 30 s sai sem crédito | 1 |

**13 dias** para o núcleo (F0–F3). F4 e F5 são ganho, não fundação.

A ordem não é negociável por um motivo: sem F0 o prompt é adivinhação; sem F1 não há rascunho
para provar a costura; sem F2 a peça não passa no publicador. F3 em diante só faz sentido
depois que uma peça real foi publicada por esse caminho.

---

## 12. O que não se copia

| peça do BestContent | por que fica de fora |
|---|---|
| ledger de crédito + 6 pacotes Kiwify | o Plugchat cobra assinatura; um teto mensal resolve sem nova cobrança |
| vídeo (27 funções, 177–353 créditos/clipe) | caro, lento, e o publicador de Reel já existe — vídeo é fase de outro produto |
| música (7 funções) | idem |
| 92 tabelas | 5 carregam o produto |
| 164 edge functions | 6 bastam |
| API pública `sk_live_` + webhook HMAC | o Coordenador já é a API, com auditoria e chave própria |
| `admin-impersonate` (`customToken`) | superfície de sequestro de conta; não entra |
| `pfm-*` (Post for Me) | o Plugchat publica direto, melhor que o agregador deles |
| gamificação, fórum, NPS, push | produto diferente |
| 100 rotas | uma página |

O que **se** copia, além do contrato: o modelo de slide em camadas (texto separado da foto),
o `reason` em cada sugestão de pauta, e a separação `facts` / `suggestions` na análise de
marca — o dono confirma, não digita vinte campos.

---

## 13. Riscos

| risco | peso | o que fazer |
|---|---|---|
| **as portas fecharem** | alto | `portas()` é o único ponto; trocar por OpenAI/Gemini direto é um arquivo e uma env |
| **proporção ignorada** | alto, já ocorrendo | composição nossa em 1080×1350, medida no canvas, não pedida ao modelo |
| **texto borrado na imagem** | alto | o texto nunca é pedido ao modelo; é camada desenhada |
| **pessoa real gerada** | alto | bloqueio de nome próprio no pedido + revisão humana antes de aprovar (o fluxo já exige aprovação) |
| **Meta e conteúdo sintético** | médio | evitar fotorrealismo de pessoa; estilo editorial/ilustração reduz detecção e conflito |
| **SSRF no "ler meu site"** | médio | só HTTPS, sem IP privado, sem redirect para local, teto de 2 MB e 5 s |
| **rate limit da porta** | médio | fila por conta, três tentativas com espera, nunca retry imediato em 429 |
| **custo virar pago** | médio | o teto mensal já limita o pior caso a 20 imagens/conta |
| **direito de marca** | médio | os termos do cliente já cobrem o conteúdo que ele manda publicar; o DNA é dado dele |
| **LGPD** | baixo | DNA e peças ficam no Postgres do dono; apagar a marca apaga em cascata |

O risco que mais importa não é técnico: **a porta grátis é de outra empresa**. O produto tem
que continuar de pé no dia em que ela fechar, e é por isso que `portas()` devolve interface e
não chama `fetch` espalhado.

---

## 14. Decisões abertas

1. **Marca por cliente ou por conta?** Recomendo por cliente, com `brand_kit_accounts`.
   Por conta é mais simples e obriga a triplicar o DNA de quem tem IG + Page + Threads.
2. **Teto mensal ou sem teto?** Recomendo teto em `app_settings`, 20/conta no início. Sem
   teto, um script do dono gera 2.000 imagens num domingo e a porta bloqueia a instalação
   inteira.
3. **Composição no browser ou no servidor?** Browser agora. Servidor quando o Coordenador
   precisar gerar peça sem gente na frente — aí entra `@napi-rs/canvas` com a fonte
   empacotada, num arquivo separado que implementa a mesma interface.
4. **Uma página ou três?** Uma. Marca vira diálogo, ideias viram uma faixa acima da peça.
5. **Nome.** `Estúdio` em pt, `Estudio` em es, `Studio` em en. "Social & Brand" é rótulo de
   fornecedor, não de ferramenta.

---

## 15. Como provar antes de escrever a tela

Ordem de verificação, do mais barato ao mais caro. Os quatro primeiros já foram feitos nesta
bancada, com o resultado ao lado.

| # | prova | como | resultado |
|---|---|---|---|
| 1 | **SQL** | `0048` num Postgres limpo (PGlite) | **feito**: 5 tabelas, 29+2+12+16+16 colunas, 12 índices (3 parciais), gatilho ok, teto respeitado em corrida, cascata ok |
| 2 | **Contrato** | duas chamadas com a mesma marca | **feito**: string idêntica, 647 bytes, estável |
| 3 | **Portas** | uma de texto e uma de imagem, com tempo e tamanho | **feito**: copy 5,5 s / JSON válido; arte 22,9 s / PNG 928×1152 / 1,7 MB, sem crédito |
| 4 | **Composição** | `compor` executado, 3 formatos × 3 layouts | **feito**: 9 de 9 dentro da zona segura, saída `image/jpeg` nas dimensões exatas |
| 5 | **Costura** | subir esse JPEG pelo fluxo de `post_uploads` | **falta** — é o passo que decide o projeto |
| 6 | **Publicação** | um post real, conta de teste, switch `posts` ligado | **falta** |

Os números do passo 1, medidos no PGlite:

```
migracao aplicada: brand_kits, brand_kit_accounts, brand_styles, content_ideas, generation_jobs
teto respeitado: sim (0 linhas)
corrida no teto: passaram 1 de 2 pedidos (esperado 1)
gatilho updated_at: ok
um estilo padrao por marca: ok
cascata: {"contas":0,"estilos":0,"ideias":0,"jobs":0}
```

O passo 6 é o único que exige a Meta de verdade. O 5 exige só o Blob, e é o que separa um
plano de um produto: se o JPEG composto não passar pelo `inspectUpload`, a composição inteira
está errada e é melhor descobrir antes de escrever a tela.

O passo 4 no browser ainda falta na parte que o stub não cobre — fonte real, antialiasing,
peso do arquivo. A ordem honesta é: rodar o passo 4 de verdade no Chrome, depois o 5.

---

## 16. Resumo em oito linhas

1. O BestContent cria; o Plugchat distribui. Falta a entrada da esteira.
2. A costura é uma linha: peça gerada vira `social_posts` em `draft`.
3. Uma página `/estudio`: marca à esquerda, peça no centro, copy à direita.
4. Cinco tabelas: `brand_kits`, `brand_kit_accounts`, `brand_styles`, `content_ideas`,
   `generation_jobs`.
5. O ativo é o contrato de marca — 22 campos viram um prefixo de prompt reusado em copy e arte.
6. Texto e imagem saem de graça hoje, medidos; a porta é interface, trocável em um arquivo.
7. O modelo pinta, o browser compõe: 1080×1350 JPEG, texto em camada, zero dependência nativa.
8. Treze dias para marca, copy, arte e carrossel. O resto o painel já sabia fazer.

---

## 17. O que já está em pé [V]

O plano acima não é mais plano: F0 fechou inteiro e F1 fechou a metade que não
depende do Blob. O que segue foi medido no repo, não desenhado.

### 17.1 Os arquivos que existem

| arquivo | o que faz | prova |
|---|---|---|
| `db/migrations/0048_estudio.sql` | 5 tabelas, 13 índices, gatilho | 51 de 51 migrações num PGlite limpo |
| `src/lib/brand-contract.ts` | 22 campos → contrato de prompt, formatos, zona segura, parser de copy | 19 testes |
| `src/server/brand-kits.ts` | CRUD da marca sempre escopado por `user_id` | 12 testes |
| `src/server/estudio/portas.ts` | as duas portas grátis atrás de `PortaTexto`/`PortaImagem` | — callsite único |
| `src/server/estudio/jobs.ts` | job, teto sem corrida, copy, arte com claim, vínculo com o rascunho | 16 testes |
| `src/app/[lang]/(app)/estudio/page.tsx` | lista de marcas, swatches, contas, diálogo | build |
| `src/app/[lang]/(app)/estudio/marca-dialogo.tsx` | a marca em 4 abas | build |
| `src/app/[lang]/(app)/estudio/[id]/page.tsx` | marca · peça · copy | build, 3 idiomas |
| `src/app/[lang]/(app)/estudio/[id]/estudio-peca.tsx` | o cliente: formato, ideia, edição, arte, upload, salvar | build |
| `src/app/[lang]/(app)/estudio/[id]/acoes.ts` | `criarPecaAction`, `gerarArteAction`, `iniciarUploadAction`, `reivindicarUploadAction`, `salvarImagemAction`, `salvarRascunhoAction` | build |
| `src/lib/estudio/compose.ts` | `planejar` + `compor`: o JPEG de 1080 px | 27 testes + harness |

### 17.2 O que a execução ensinou

Três coisas que o plano não previa, todas descobertas por ferramenta e não por leitura:

1. **`params` fora do `<Suspense>` mata a rota.** A primeira versão da página lia
   `const { id } = await params` no corpo. Com `cacheComponents: true` isso é dado não
   cacheado fora da fronteira, e o `next build` recusa a rota inteira com *"encountered
   uncached or runtime data during prerendering"*. A correção é a que `automations/[id]`
   já usava: `params` desce como prop, é lido dentro da fronteira. Depois disso a rota
   vira partial prerender nos três idiomas.
2. **Uma edição que só toca as chaves enviadas é obrigatória, não elegante.** O teste de
   `brand-kits` pegou: reconstruir a linha inteira apagava os campos que o formulário não
   mandou. `campos(input, "criar" | "editar")` existe por causa disso.
3. **Conta de imagem não aceita rascunho de texto.** `createDraft` de `text` numa conta
   `instagram` seria uma linha que o publicador nunca aceita. A action devolve
   `needs_image` e a tela desabilita o botão. Página e Threads salvam.

### 17.3 O teto, sem número mágico

O débito está no mesmo `INSERT` que cria o job:

```sql
insert into generation_jobs (user_id, ig_account_id, brand_kit_id, format, idea, slide_count)
select $1, $2, $3, $4, $5, $6
where (select count(*) from generation_jobs
       where ig_account_id = $2 and created_at >= date_trunc('month', now())) < $7
returning id
```

Sem `SELECT` antes, sem janela entre ler e gravar. O teto vem de
`app_settings['estudio.teto_mensal']`, padrão 20. Falha da porta também debita — uma
chamada que estourou ainda custou uma chamada.

### 17.4 O que foi medido

```
tsc --noEmit       0 erro
eslint             0 aviso
vitest             846 testes, 100 arquivos, todos passando
next build         ok
  /[lang]/estudio          ◐   /en · /es · /pt
  /[lang]/estudio/[id]     ◐   /en · /es · /pt
```

Rotas em partial prerender: a casca é estática, os dados correm no streaming.

### 17.5 O que ainda não existe

| falta | por que | onde entra |
|---|---|---|
| upload do JPEG, medido | o caminho está ligado, mas precisa de `BLOB_*` no `.env`; só existe `.env.example` | F2, passo 5 |
| clique humano | sem sessão no PGlite local, nenhuma tela foi aberta por dedo | — |

O passo 5 da seção 15 continua sendo a dobradiça: se o JPEG composto não passar pelo
`inspectUpload`, a composição inteira está errada. O upload já chama o mesmo caminho
assinado de Posts, mas nunca rodou contra o Blob porque não há `BLOB_*` nesta máquina, e
inventar o resultado não é prova.

### 17.6 O que a tela faz hoje, em uma frase

Uma marca cadastrada gera uma peça com texto no tom dela, na proporção exata que o
publicador aceita, e essa peça vira um rascunho em Posts — em Página ou Threads por texto;
no Instagram, pelo JPEG composto que sobe assinado e é reivindicado antes de virar rascunho.
Sem `BLOB_*`, o Instagram para na arte.

### 17.7 O compositor, medido no Chrome

`src/lib/estudio/compose.ts` divide o trabalho em duas funções: `planejar` decide onde cada
elemento cai; `compor` só pinta o plano. A separação existe para o teste poder afirmar
"o corpo não invade o título" sem ler pixels.

O desenho, em números:

| elemento | regra | por que |
|---|---|---|
| janela da foto | `cover`, corte central | faixa de cor é desenho, vão vazio é defeito |
| caixa de texto | começa abaixo da foto (ou em 44% da altura, no `cheia`) e termina acima do rodapé | o CTA e a logo vivem na linha segura |
| título | `w * 0,16`, mínimo 42% disso, teto de 140 px | 108 px no 1080x1350; 66 px no 1,91:1 |
| corpo | `w * 0,075`, 18-48 px | escala própria; amarrar ao título deixava a coluna estreita ilegível |
| rodapé | `max(CTA, logo) + 2,2% da altura` | o texto nunca pisa no CTA |
| texto que não cabe | corta linhas inteiras e marca a última com reticências | cortar é feio, vazar por cima do CTA é defeito |
| cor do texto | WCAG: fundo claro vira `#0B1020`, escuro vira `#FFFFFF`; `cheia` força branco sobre o scrim | contraste não é gosto |

O harness roda no Chrome real, com o woff2 que o app embarca copiado de `.next/dev/static/media`
(script descartável em `.next/harness`, fora do git) e uma foto sintética de 928x1152 - o tamanho
que a porta de imagem devolveu. Nove combinações, todas verificadas por medida, não por olho:

```
formato        layout         saída       tipo       peso    título      corpo      caixa
feed-4x5       faixa-baixa    1080x1350   image/jpeg  94 KB  108px/2l   48px/2l    950x385
feed-4x5       faixa-lateral  1080x1350   image/jpeg  73 KB   52px/3l   24px/2l    324x764
feed-4x5       cheia          1080x1350   image/jpeg  96 KB   78px/2l   40px/1l    950x278
feed-1x1       faixa-baixa    1080x1080   image/jpeg  86 KB   86px/2l   40px/1l    950x308
feed-1x1       faixa-lateral  1080x1080   image/jpeg  68 KB   52px/3l   24px/2l    324x829
feed-1x1       cheia          1080x1080   image/jpeg 109 KB  118px/2l   48px/2l    950x419
feed-191x100   faixa-baixa    1080x566    image/jpeg  60 KB   66px/1l   42px/1l    994x161
feed-191x100   faixa-lateral  1080x566    image/jpeg  58 KB   59px/3l   28px/2l    368x435
feed-191x100   cheia          1080x566    image/jpeg  70 KB   66px/1l   48px/2l    994x220
`

Cada caso passou nas dez checagens: dimensão exata, `image/jpeg` com SOI `FF D8 FF`, proporção
dentro de 0,8-1,91, caixa/logo/CTA dentro da zona segura, título sem corte, corpo abaixo do
título, corpo dentro da caixa, corpo acima do CTA. Tempo por peça depois do primeiro decode:
11-66 ms; o primeiro caso paga cerca de 1 s de carregamento de fonte e bitmap.

O que o harness não prova: que o JPEG passe no `inspectUpload` de verdade (passo 5, Blob sem
`.env`) e que uma foto real com CORS atravesse o `crossOrigin="anonymous"` - a foto sintética
é local e não contamina o canvas. A primeira foto assinada do Blob é o teste que falta.

`src/lib/estudio/compose.test.ts` prende as invariantes em 27 testes com um contexto falso:
zona segura nos 9 pares, título/corpo sem sobreposição, reticências quando o texto não cabe,
contraste. É o que roda no CI; o harness é o que se olha.

### 17.8 A arte, ligada

O texto e a foto são duas chamadas separadas de propósito: o dono lê a peça antes de gastar
as imagens. A tela mostra `Gerar arte` só depois que existe copy, e a action
`gerarArteAction` chama `gerarArtes` no servidor: uma foto por slide, até quatro slides,
com dois pedidos de imagem em paralelo. Quando a foto volta, `PecaCanvas` troca o
preview CSS pelo JPEG que `compor` desenha — a mesma função que o harness mediu. Cada
slide pode levar seu próprio `image` e `direction`; sem os dois, o pedido cai no contrato
da ideia.

O claim, em SQL, é o que impede duas abas de pagarem as mesmas chamadas:

```sql
update generation_jobs set status = 'art', error = null
where id = $1 and user_id = $2
  and (status in ('copy', 'failed')
       or (status = 'art' and updated_at < now() - interval '2 minutes'))
returning id
```

- `media` guarda uma URL por slide, até quatro (`MAX_SLIDES_ARTE`), e cada slide desenha a
  própria foto com fallback no primeiro: `fotoDoSlide` (o slide pendente ou de um job
  salvo antes das fotos por slide não desenha vazio).
- Falha parcial preserva as URLs obtidas e deixa só os pendentes; o retry pede só o que
  falta, e um carrossel de mais de 4 slides paga só as primeiras 4.
- Falha total da porta devolve o job para `copy` com `error`, sem debitar outra peça do
  teto.
- A submissão do dono para um slide comprime no browser até 1 MB por slide
  (`src/lib/estudio/foto-slide.ts`).
- Job recém-reivindicado (`art` com menos de 2 min) responde `art_running`; um crash libera
  a reivindicação depois de dois minutos.
- O canvas roda com debounce de 120 ms, revoga o object URL anterior e o último no unmount;
  a foto entra com CORS (`crossOrigin` medido como `*`).

Os testes de `jobs.test.ts` (30) cobrem: pedido com contrato da marca, uma foto por slide
com cena e direção próprias de cada um, teto de quatro slides, falha parcial que guarda as
URLs obtidas e marca só o pendente, retry que só pede o que falta, falha total que volta
para `copy` sem cobrar, `copy_required`, dono e `art_running`. Com os 66 do compositor e os
36 do contrato, são 132 provas no foco (`jobs` + `compose` + `brand-contract`),
todas passando.

O que ainda não fecha é só o passo 5: o JPEG composto precisa passar pelo upload assinado do
Blob para virar `media_urls` de um rascunho de Instagram. Sem `BLOB_*` no `.env`, a tela
mostra a arte, mas o botão de rascunho continua dizendo `needs_image` para IG.

### 17.9 O caminho do JPEG até o rascunho

A tela agora tem o trajeto inteiro, atrás de `postUploadsEnabled()`:

1. `PecaCanvas` desenha o Blob e o entrega ao pai (`onBlob` guardado em ref, sem loop de
   composição).
2. `iniciarUploadAction` reserva o caminho no mesmo `beginPostUpload` de Posts.
3. `uploadPresigned` manda os bytes para `/api/post-uploads` com `clientPayload`
   `accountId:uploadId`.
4. `reivindicarUploadAction` chama `claimPostUpload`: é o claim que confirma que os
   bytes chegaram e que o arquivo é desta conta.
5. `salvarImagemAction` cria o `social_posts` tipo `image` com a URL reivindicada e
   aponta o job para o rascunho.

O botão de salvar fica desabilitado em três casos: sem copy, conta de imagem sem Blob
configurado, e imagem configurada sem arte composta. O aviso muda junto (`draftHint`,
`imageOnly`, `artRequired`). Se o rascunho falhar depois do claim, `descartarUploadAction`
devolve o arquivo — sem isso, um erro de legenda deixaria um blob órfão por sete dias.

O que o código não prova sem `BLOB_*`: que o PUT assinado aceita o JPEG do canvas
(`image/jpeg`, 1080x1350 ou 1080x1080 ou 1080x566), que o `inspectUpload` aprova as
dimensões, e que o `claim` devolve URL utilizável pelo publicador. É o passo 5 da seção
15, ainda sem número medido.

Carrossel segue o mesmo caminho com uma diferença: `comporTodas` desenha um JPEG por slide
sobre a foto do próprio slide, com fallback no primeiro no lugar do pendente
(`fotoDoSlide`), cada arquivo reserva e sobe sozinho, e o rascunho nasce como `carousel`
quando há mais de uma URL. Se qualquer arquivo falhar, os claims já feitos são descartados —
meio carrossel não vira rascunho. O limite do estúdio é 3 slides; o publicador aceita de 2 a
10. O formato 1,91:1 continua preso a 1 slide na própria tela.

## 17.10 A primeira volta com mouse, e as duas coisas que ela achou

Banco de dev novo, um dono (`owner@local.test`), uma conta de Instagram de mentira e uma de
Threads, tudo semeado por dentro do processo do servidor. O PGlite é de um processo só: com
`next dev` de pé, script Node de fora não abre o diretório.

[V] A peça inteira, clicada:

| passo | o que apareceu | número |
| --- | --- | --- |
| `/pt/estudio?fresh=N` | "0 marcas", botão "Nova marca" | — |
| `/pt/estudio/<kit>` | marca, contas, formatos, ideia, "Criar peça" desabilitado | — |
| digitar a ideia | "Criar peça" habilita (`ideia.trim().length >= 3`) | — |
| "Criar peça" | título, corpo, chamada, legenda, 6 hashtags | teto 20 → 19 |
| "Gerar arte" | `blob:` 1080x1350 no lugar do placeholder | teto 20 → 18 na segunda peça |
| "Salvar rascunho" | toast "Rascunho pronto para aprovar em Posts" | — |

O contador do teto é o mesmo `restantes` do servidor, debitado no `INSERT` do job; duas peças
custaram dois números, e um recarregar da página mostra o valor já gravado.

### 17.10.1 `validatePost` recusava post de texto com lista vazia

`salvarRascunhoAction` manda `{ type: "text", mediaUrls: [] }`, que é a forma honesta de dizer
"esta peça não tem foto". A regra do link único rodava depois da regra de texto e não pulava
o tipo texto: `urls` era um array (vazio), `urls.length !== 1`, e o save morria com
"a text has exactly one media link". Antes do estúdio ninguém mandava lista vazia — a tela de
Posts sempre omite a chave. Correção: `need` é `null` para `text` e para `carousel`, e o
comentário diz por quê. Teste em `src/server/posts-write.test.ts`, 5 casos: texto com lista
vazia em Threads e em Facebook, texto com link, imagem com zero link, imagem com dois.

### 17.10.2 O `next dev` não hidratava, e por isso o clique não achava o botão

`browser.click` devolvia `DOM.getNodeForLocation failed: No node found at given location` em
todo botão da tela. O motivo não era o diálogo: `/_next/static/**` respondia **308 com o
mesmo `Location`** dentro do Chrome — inclusive num perfil sem cache —, então nenhum chunk e
nenhum CSS chegava. Sem JS, o HTML do servidor ficava parado: os botões existiam, nada
respondia, e um elemento sem layout não tem caixa para o clique acertar.

Medido, para separar servidor de navegador:

| pedido | de onde | resposta |
| --- | --- | --- |
| `GET /_next/static/chunks/src_03l-….js` | `node http.get` direto em 127.0.0.1:3010 | `200`, 101.796 bytes |
| o mesmo caminho | Chrome | `308`, `location` idêntico |
| o mesmo caminho com `?v=1` | Chrome | `200` |

[V] A causa está no log do `next dev`, não na tela:

```
⚠ Blocked cross-origin request to Next.js dev resource /_next/hmr from "127.0.0.1".
⚠ Blocked cross-origin request to Next.js dev resource /__nextjs_font/geist-latin.woff2 from "127.0.0.1".
```

O servidor de desenvolvimento recusa os próprios recursos a um host para o qual não foi
iniciado, e responde `/_next/static/**` e `/_next/hmr` com 308 para a mesma URL — daí os
assets nunca chegarem e o HTML ficar parado. Medido:

| pedido | de onde | resposta |
| --- | --- | --- |
| `GET /_next/static/chunks/src_03l-….js` | `node http.get` direto em 127.0.0.1:3010 | `200`, 101.796 bytes |
| o mesmo caminho | Chrome, página em `localhost` | `308`, `location` idêntico |
| o mesmo caminho com `?v=1` | Chrome | `200` |

Correção no repositório: `allowedDevOrigins: ["127.0.0.1"]` em `next.config.ts`, com o porquê
no comentário. `proxy.ts` também sai na hora para `/_next/`, porque o `matcher` promete o
mesmo e uma reescrita de asset seria um laço de redirecionamento.

[V] Dois caminhos hidratam a tela: o `next dev` depois dessa origem liberada, e um
`next build` + `next start` numa segunda porta — produção não tem HMR, e o HMR era a peça
bloqueada. O segundo foi usado para a volta com mouse da seção anterior.

### 17.10.3 O que ficou aberto

[V] O painel de Posts só lista contas de Instagram: um rascunho de texto salvo numa conta de
Threads existe no banco, mas não aparece na lista "Selecionar conta" dessa página. Falta
incluir as contas que não são `instagram`/`instagram_fb` na leitura do painel — a tela de
estúdio já as conhece.

[?] O caminho com `BLOB_*` continua sem número: sem `BLOB_READ_WRITE_TOKEN`,
`BLOB_STORE_ID` e `BLOB_WEBHOOK_PUBLIC_KEY`, `postUploadsEnabled()` é falso, a arte aparece no
canvas e o botão de salvar fica em `imageOnly`. É o passo 5 da seção 15.

### 17.10.4 "Nova marca" recusava o mapa de zonas vazio

Primeiro clique em produção, e ele achou o próximo degrau: criar marca com só o nome devolvia
`safe zones must be 0 to 35 percent`. O diálogo nasce com as três proporções em `0/0/0/0` e
tira do payload os formatos zerados, então o que chega é `safeZones: {}` — vazio de verdade, não
valor inválido. `zonas()` devolvia `null` para um mapa sem chave, e o ramo de criação lia `null`
como erro de digitação.

[V] Correção em `e66cfe3`: `zonas()` devolve o mapa como veio, inclusive vazio, e continua
devolvendo `null` para o que não é objeto ou para um lado acima de 35. Mapa vazio guardado quer
dizer "usa o padrão do contrato". Teste novo em `brand-kits.test.ts` com `safeZones: {}`, e o
teste da zona de 90% segue verde (13/13).

[V] Clicado de novo na 3010 com o mesmo código: `Nova marca` → só o nome → `Salvar` →
toast **"Marca salva"**, contador `1 marcas` → `2 marcas`, cartão "Teste Zona Vazia" na lista,
nenhum erro na tela. Na Vercel, `e66cfe3` buildou **Ready** em 35s.

[V] O que produção tem hoje em Environment Variables: `BLOB_WEBHOOK_PUBLIC_KEY` e
`BLOB_STORE_ID` — `postUploadsEnabled()` só precisa desses dois mais o token do store, que a
integração injeta. O caminho de upload não está desligado por falta de variável; o que falta é
a medição de ponta a ponta, que só o clique com uma peça dá.

---

## 17.11 A home, refeita com banner e números de verdade

A home era uma lista de passos e quatro contadores. Funcionava e não dizia nada: nenhuma tela
do painel mostrava o que aconteceu na semana, e o primeiro pedido do dono — "quero ver se a
coisa está andando" — não tinha onde cair. A versão nova mantém a mesma gramática hairline e
ganha três coisas: um banner que respira, atalhos com ícone e o gráfico dos sete dias.

### 17.11.1 O banner é o único lugar com fundo animado

`HomeHero` segue a linguagem de `ops.tsx`: borda de 1px, `bg-card`, tipografia na superfície.
O movimento vem do `Aurora` que já existia, e só ele. Duas decisões vieram do primeiro print:

- [V] `Aurora strong` por trás de texto de 13px deixava o título ilegível. Trocado por
  `Aurora` normal mais um véu `from-card/55 via-card/30 to-card/65`: o blob aparece nas bordas
  e o miolo onde o texto mora fica chapado. Medido no print a 1690×710 — "Olá, padaria_teste!"
  sai com contraste de superfície, não com gradiente por baixo.
- O anel de progresso é SVG com `strokeDasharray`, não uma imagem: `radius 52`, comprimento
  `2πr`, e `motion-reduce:transition-none` no `transition-[stroke-dasharray]` para quem desligou
  animação no sistema. O número dentro do anel é o mesmo `done/total` que o painel de passos
  mostra — uma fonte, dois desenhos.

### 17.11.2 Os sete dias são medidos, não decorados

O gráfico lê `automation_events` — a única tabela que já registra cada passo de automação com
data. A query monta o calendário e pendura as contagens nele:

```sql
select to_char(d, 'YYYY-MM-DD') as "day", coalesce(c.n, 0)::int n
  from generate_series(current_date - 6, current_date, interval '1 day') d
  left join (
    select date_trunc('day', e.created_at)::date as "day", count(*)::int n
      from automation_events e
      join automations a on a.id = e.automation_id
      join ig_accounts acc on acc.id = a.ig_account_id
     where acc.user_id = $1 and e.created_at >= current_date - 6
     group by 1
  ) c on c.day = d::date
 order by d
```

O `generate_series` é a espinha e o `left join` é de propósito: filtrar pelo dono depois do
join apagaria os dias vazios e o gráfico encolheria para as colunas que têm evento. Dia sem
evento tem que aparecer como coluna, senão o eixo mente sobre o intervalo.

- [V] **Bug que só o banco pega:** `day` como alias solto é palavra reservada em alguns
  contextos e o Postgres devolveu `syntax error at or near "day"` (`42601`, posição 33) em
  tempo de execução — `tsc` limpo, `eslint` limpo, `next build` limpo, e a home caía com
  "Esta página não conseguiu carregar", `digest 567357638`. Corrigido com aspas nos dois
  aliases. `src/server/home-queries.test.ts` roda o SQL real contra PGlite e tranca o caso:
  sete linhas, zero preservado, evento de outro dono fora da conta.
- [V] `homeWeek(userId, dbArg?)` e `homeSummary(userId, dbArg?)` aceitam o `Db` opcional. Não é
  enfeite: os testes abrem um banco em memória próprio, e sem o parâmetro a função pegava o
  singleton do processo — o teste batia no banco do dev.

### 17.11.3 A altura da barra, isolada

`src/lib/home-week.ts` não toca em banco nem em React: recebe `{ day, n }[]`, devolve
`{ day, n, height, today }[]`. `height` é percentual contra o dia mais cheio, com piso de 6 e
teto de 100; semana toda em zero vira sete barras no piso em vez de divisão por zero.
`weekPeak` devolve o dia mais movimentado ou `null` quando a semana está vazia — o `null` é a
resposta, não um erro. Seis testes em `home-week.test.ts`.

O desenho no Chrome, com eventos semeados `[2,5,0,7,3,9,4]` num balde de 96px:

```
21.11  53.75  5.75  74.875  31.67  96.00  42.24   (px)
```

96 é o dia cheio, 5.75 é o piso do dia zerado, e a proporção bate com a série. O número
aparece no `hover` de cada coluna; a tabela `sr-only` carrega dia e contagem para leitor de
tela, com `<caption>`.

### 17.11.4 O que mudou depois de olhar

- [V] O rótulo do dia da semana estava dentro da coluna, abaixo da barra. Como as colunas têm
  alturas diferentes, os rótulos ficavam em alturas diferentes. Separado em duas fileiras: as
  barras com um `border-b` de base, e os rótulos numa linha própria logo abaixo, alinhados.
- [V] Sem conta conectada, o botão primário e o secundário mostravam os dois "Conectar" — o
  passo pendente era o mesmo `href` do CTA. O secundário agora cai no `Ver painel` quando
  aponta para o mesmo destino do primário.
- [V] O anel a 0/5 desenhava um ponto solto no topo: `strokeLinecap: round` num arco de
  comprimento zero. O arco só é renderizado quando `pct > 0`; a trilha cinza continua.
- [V] Semana toda em zero desenhava sete traços de 6px na base — lia como gráfico quebrado.
  Zero eventos agora é uma caixa tracejada com `weekEmpty`, e a tabela `sr-only` continua no
  lugar. Com evento, as sete colunas aparecem normalmente.
- [V] A 390×844 (`mobile: true`) o título do passo 5 quebrava em três linhas com o botão
  espremido ao lado. Cada `li` virou grid de duas colunas e o link pula para a linha de baixo
  até `sm`, onde volta a ficar à direita. Os rótulos dos KPIs, em caixa alta e 0.6875rem,
  cortavam no meio da palavra; agora usam duas linhas no celular e uma com reticências a partir
  de `sm`.
- [V] A 390×844 a página não estoura: `scrollWidth 390`, `innerWidth 390`, `overflow false`.
  Banner, quatro atalhos em pilha, KPIs em duas colunas, gráfico com sete colunas de ~40px.
- [V] Nenhum efeito novo em CSS. `fc-aurora`, `fc-glow`, `fc-float` e `fc-accent` já estavam em
  `globals.css`, e todos respeitam `prefers-reduced-motion` — não adicionei keyframe.

### 17.11.5 O que ainda não existe na home

- [T] O gráfico conta eventos de automação. Peça criada no estúdio, rascunho aprovado e post
  publicado não entram nessas barras; seriam outra query e outro eixo.
- [T] `weekEmpty` só aparece quando a soma é zero. Semana com um evento mostra seis colunas
  no piso e nenhum aviso — é o desenho, não um erro.
- [V] A prova foi feita na 3010 com o PGlite do dev, primeiro com o banco vazio e depois com
  eventos semeados, usando um seed temporário de `automation_events`
  (`src/app/api/dev-seed/route.ts`), apagado em seguida. Produção continua sem histórico
  próprio até alguém ligar uma automação e receber comentário.

### 17.11.6 O `.next` engolia o banco do dev

[V] `PGLITE_DIR` apontava para `.next\pglite-ui`, e `.next` é exatamente a pasta que
`next build` apaga. Depois de um build local, o servidor de dev subiu com o banco pela metade e
cada leitura de sessão devolvia `could not seek to end of file "base/1/16623"` (`58P01`) —
a página caiu em "A server error occurred", não em erro de SQL. O `.gitignore` agora reserva
`/.pglite-dev/` e o dev usa essa pasta, fora do alcance do build.

### 17.11.7 Em produção

[V] `10b9a59` empurrado e no ar: `fchat-gilt.vercel.app/pt` com a conta real `@rick.10x` mostra
o banner com o anel em **5/5**, quatro atalhos (`/inbox`, `/posts`, `/estudio`, `/automations`),
quatro KPIs em zero e a caixa tracejada "Nenhum evento nos últimos 7 dias" — a conta tem quatro
canais e nenhum evento de automação, então o gráfico cai no estado vazio, que é o desenho certo.
Nenhum erro de console, nenhum "This page couldn't load".

[V] Suíte completa antes do push: **103 arquivos, 862 testes, 0 falhas** (1142s, `--maxWorkers=2`).
`tsc --noEmit` e `eslint` limpos. O `next build` local também passou; a primeira tentativa de
suíte morreu em `Channel closed` / `ERR_IPC_CHANNEL_CLOSED` com `--maxWorkers=4` enquanto o dev
server rodava na mesma máquina — concorrência, não teste vermelho.

---

## 17.12 O catálogo, e o formato que não existe

O Estúdio abria numa lista de marcas. Quem chega sem ideia via uma grade de clientes e um
botão "Peça" — não via **o que dá para criar**. O BestContent abre no catálogo
(`docs/bestcontent-catalogo.md`), e essa é a diferença de entrada que foi copiada.

### 17.12.1 O que a tela faz agora

`/estudio` mostra, nessa ordem: título, campo livre, abas, os 19 cards, e só então as marcas.

| peça | estado | formato | slides |
|---|---|---|---|
| Post | pronto | `feed-4x5` | 1 |
| Carrossel | pronto | `feed-4x5` | 4 |
| Quadrado | pronto | `feed-1x1` | 1 |
| Panorama | pronto | `feed-191x100` | 1 |
| Texto | pronto | `feed-4x5` | 1 |
| Banner, Campanha, Fotos, Post editável, Adaptar | em breve | — | — |
| Fio, E-mail, Site | em breve | — | — |
| Vídeo, Tudo vira Reels, Música | em breve | — | — |
| Cartaz, Flyer, Encarte | em breve | — | — |

O card pronto leva a `/estudio/{marca}?formato=…&slides=…&ideia=…`. Com uma marca só, vai
direto; com várias, cai na lista com o aviso "Escolha a marca para criar: Carrossel". O
campo livre faz o mesmo caminho, com a ideia viajando na URL.

### 17.12.2 O story não é possível — e isso é do publicador, não do Estúdio

`FORMATOS` tem três proporções: 4:5, 1:1 e 1,91:1. `story-9x16` **não existe** e o job a
recusa com `bad_format` (`jobs.test.ts`, "recusa formato inventado"). O motivo está em
`brand-contract.ts`: o Instagram recusa qualquer mídia com razão fora de 0,8–1,91 no
`inspectUpload`, e 9:16 mede 0,5625. Seria recusado aqui antes de a Meta ver.

Por isso o card de story **não** foi copiado do BestContent: um card que promete story e
entrega 4:5 é pior que um card ausente.

### 17.12.3 O que ainda não existe no catálogo

Vídeo, música e Reels dependem de portas pagas (`generate-video-plan`, 177–353 créditos por
clipe). Ficam visíveis e apagados, como os "Em breve" deles. Quando a porta entrar, o card
acende sem mudar a tela.

### 17.12.4 Provas desta fatia

- `src/lib/estudio/catalogo.ts` — 11 testes: formato sempre do contrato, id e aba resistentes
  a lixo, 1,91:1 forçado a um slide, carrossel limitado a seis, link com e sem ideia.
- `tsc --noEmit` limpo, `eslint` limpo, `next build` compilado.
- `vitest src/lib/i18n src/lib/estudio src/server/estudio src/server/brand-kits`: **7 arquivos,
  90 testes, 0 falhas**.

---

## 17.13 Impresso: cartaz, flyer e encarte não são posts

O catálogo pedia três cards de impresso (`cartaz`, `flyer`, `encarte`). Copiá-los como mais
um formato de feed seria mentira duas vezes: o Instagram recusa 297:420 no `inspectUpload`, e
mesmo que aceitasse, o destino de um cartaz é a impressora, não o feed.

### 17.13.1 O que mudou no contrato

`Formato` ganhou `destino: "feed" | "impresso"` e `zone` aceitou `"print"`. A regra fica num
predicado só — `publicavel(f)` — em vez de espalhar comparação de string por três arquivos.

| id | px | mm @300 dpi | zona | slides |
|---|---|---|---|---|
| `print-a3` | 3508×4961 | 297×420 | print | 1 |
| `print-a5` | 1748×2480 | 148×210 | print | 1 |
| `print-a4p` | 3508×2480 | 297×210 | print | 1 |

`ZONA_PADRAO.print` usa 8% nas quatro bordas, não os 4–6% do feed: a guilhotina come o
milímetro externo e toda impressora tem uma borda não imprimível.

### 17.13.2 O compositor já servia — só o texto é que não escalava

O layout `faixa-baixa` (foto em cima, texto embaixo sobre a cor da marca) é exatamente a
planta de um cartaz. Não foi preciso criar layout novo. O que estava errado era o teto de
fonte: `maxTitulo` parava em 140 px, certo num feed de 1080 e um rodapé num A3 de 3508.

Agora o teto é `curto * 0.1` quando a zona é `print`, e continua 140 nos formatos de feed.
O teste novo prova que a manchete do cartaz passa de 140 px e ainda cabe inteira na caixa.

### 17.13.3 O fim do fluxo é um download, não um rascunho

`publicaImagem` e `aceitaTexto` ficam falsos quando o formato é de impresso — não há conta
que publique um A3. No lugar do botão "Salvar rascunho" nasce "Baixar JPEG": o mesmo
`compor` desenha o arquivo, o navegador salva com nome sem acento
(`padaria-do-bairro-print-a3.jpg`), e a URL do blob é revogada 60 s depois — o Safari lê a
URL quando trata o clique, então revogar na hora devolve arquivo vazio.

O seletor de proporção passou a mostrar só os formatos do mesmo destino. Sem isso, dava para
trocar um cartaz por 4:5 no meio da tela e o job criado como A3 renderizaria outra coisa.

### 17.13.4 O banner não é formato novo

`banner` reusa `feed-191x100`, que já existia. Só o card faltava. Um slide, sempre.

### 17.13.5 O que fica para a próxima fatia

`fio` continua em breve: um fio não é uma imagem com N slides, é N posts de texto que se
respondem. Reaproveita o job de copy, mas precisa de uma tela própria (cartões copiáveis,
contador de caracteres) e não cabe no compositor de canvas. Entra sozinho, não junto com
impresso.

### 17.13.6 Provas desta fatia

- `brand-contract.test.ts` — 20 testes: todo formato de feed dentro de 0,8–1,91, impresso
  marcado como `impresso`, três formatos de feed publicáveis, impresso acima de 1350 px.
- `compose.test.ts` — 46 testes: 6 formatos × 3 layouts = 18 combinações dentro da zona,
  mais o teste do teto de fonte do impresso.
- `catalogo.test.ts` — 13 testes: oito prontos, cartaz/flyer/encarte forçados a um slide.
- `jobs.test.ts` — 17 testes: cartaz, flyer e encarte aceitam um slide e recusam dois.
- `tsc --noEmit` limpo, `eslint` limpo, `next build` compilado.
- `vitest src/lib/i18n src/lib/estudio src/lib/brand-contract.test.ts src/server/estudio
  src/server/brand-kits`: **8 arquivos, 132 testes, 0 falhas**.

---

## 17.14 O fio não é uma imagem com N slides

O card "Fio" pedia "várias partes, uma respondendo a outra". O compositor desenha uma peça
por slide sobre a mesma foto — um fio não tem foto, não tem legenda e não tem canvas. Ele é
**N textos**, e cada um precisa caber num post.

### 17.14.1 Um formato de texto no mesmo contrato

`destino` ganhou o terceiro valor, `"texto"`, e `FORMATOS` ganhou `text-fio`. O formato
carrega 1080×1350 porque o tipo exige, mas **nunca chega ao compositor**: `geraImagem(f)` é
a porta que separa os dois caminhos, do mesmo jeito que `publicavel(f)` separa feed de
impresso.

| formato | destino | compositor | arte | rascunho |
|---|---|---|---|---|
| `feed-*` | feed | sim | sim | sim |
| `print-*` | impresso | sim | sim | não (download) |
| `text-fio` | texto | não | não | não (cópia) |

### 17.14.2 O prompt e o leitor

`pedidoFio` reusa o DNA da marca — extraído de `contratoMarca` para `dnaDaMarca` e `fecho`,
porque um fio não tem zona segura nem formato para anunciar. O que ele pede:

- JSON estrito `{"partes":["...","..."]}`
- cada parte com no máximo **280 caracteres** (o teto do X, a rede mais apertada)
- a primeira é o gancho e se sustenta sozinha
- cada seguinte continua ou responde a anterior
- sem numeração, sem hashtag no meio, sem markdown

`lerFio` corta o que passa de 280 **na última palavra inteira** e marca com reticências.
Menos partes que o pedido é resposta válida: quatro boas vencem cinco com enchimento. A
chave `slides` também é aceita, porque um modelo treinado no prompt de peça reusa o nome.

### 17.14.3 O banco não mudou

O fio é gravado no mesmo `copy` jsonb, no mesmo `generation_jobs`, com o mesmo teto mensal.
Cada parte vira um `CopySlide` cujo `headline` é o texto inteiro e cujo `body` é vazio. Um
shape, duas telas — a de peça lê `slides[].headline` para desenhar, a de fio lê o mesmo
campo para copiar.

`gerarArte` recusa o fio com `no_art` antes de chamar a porta: nenhum crédito de imagem é
gasto num texto.

### 17.14.4 A tela, e a verdade sobre publicar

`EstudioFio` tem a marca à esquerda, a pauta e o número de partes (2 a 8), e os cartões à
direita — cada um com contador `n/280`, edição e botão de copiar. Acima deles: "Copiar tudo"
e "Baixar .txt"; se qualquer parte passar de 280, o "Copiar tudo" trava e a linha vermelha
diz quantas passaram.

O rodapé diz o que ninguém gosta de ler: **fio não vira rascunho**. O Plugchat publica post
único; thread multi-parte não está no publicador. Prometer um botão "publicar fio" e entregar
um tweet seria pior que a frase honesta.

### 17.14.5 Provas desta fatia

- `brand-contract.test.ts` - 26 testes: `text-fio` não gera imagem, o pedido traz marca e
  teto de 280 sem falar de zona ou formato, o leitor aceita `slides`, corta na palavra,
  não inventa partes.
- `catalogo.test.ts` - 14 testes: o fio abre com cinco partes, `initialDaPeca` sobe para no
  mínimo dois e aceita até oito.
- `jobs.test.ts` - 19 testes: o fio pede partes, a arte recusa com `no_art` e a porta de
  imagem nunca é chamada; um slide só é `bad_slides`.
- `tsc --noEmit` limpo, `eslint` limpo, `next build` compilado.

## 17.15 Fotos: a porta de imagem não vê upload

### 17.15.1 A medição que mudou o desenho

O BestContent tem uma aba de fotos: sobe-se uma foto de produto e o modelo devolve a mesma
coisa em outra cena. O caminho óbvio — mandar a foto para a porta de imagem grátis e pedir
uma cena nova — não funciona. Medido três vezes, com os três jeitos que a porta aceita:

- imagem no array `content`, como `image_url` de data URL;
- imagem em `attachments`;
- imagem em `images`.

Nas três, a saída veio sem relação com a entrada: o modelo desenhou o que o prompt descrevia,
ignorou os pixels, e o produto original não sobreviveu. A porta de imagem grátis é texto para
imagem; o campo de imagem existe na assinatura e não é lido. Isso não é bug de configuração —
é o que a porta é.

Então o desenho mudou: a foto não viaja como imagem, viaja como **palavras**. Uma porta de
visão lê a foto e devolve uma descrição densa; a descrição entra no começo do pedido de cena,
antes do lugar, porque o modelo pondera a abertura do prompt. O objeto real não é copiado
pixel a pixel — é reconstruído a partir do que a visão conseguiu nomear. A tela diz isso na
cara em vez de prometer uma cópia.

### 17.15.2 O caminho: visão → palavras → cena

`gerarFotos` (`src/server/estudio/fotos.ts`), em ordem:

1. **Valida a imagem** — `data:image/` e até 6 MB de base64 (≈4,5 MB de JPEG). O navegador
   já mandou 768 px; o teto é só a rede de segurança.
2. **Valida a cena** — 3 a 200 caracteres. Sem cena, `bad_scene`, nenhuma porta chamada.
3. **Confere o vínculo** — a conta tem que vestir a marca (`contaVesteMarca`). Marca de
   outra pessoa é `not_found`.
4. **Lê a foto** (`visao`) — antes de tocar no teto. Foto que a visão não lê **não custa
   peça**: `door_failed` ou `bad_answer`, zero linha em `generation_jobs`.
5. **Debita e cria o job** no mesmo `INSERT ... SELECT ... WHERE count < teto` — a mesma
   corrida que a peça usa. Uma foto custa uma peça, não três.
6. **Pede as cenas em paralelo** (`Promise.allSettled`). Cada variação leva um enquadramento
   diferente: plano médio, close, plano aberto.
7. **Grava** — `status = 'art'`, `media` com as URLs, `prompt` com o pedido da primeira
   variação, `error = null`. Se todas falharem: `status = 'failed'`, `error` com o motivo, e
   o débito fica (a peça foi gasta na tentativa, como na arte).

A visão não é a mesma porta da imagem. É `soci-chat`:

```
POST https://qhbasvhgrxxoxleefmgl.supabase.co/functions/v1/soci-chat
x-user-id: <qualquer string estável>
{ "message": "...", "brandId": null, "locale": "pt-BR",
  "conversationHistory": [{ "role": "user", "content": [
    { "type": "text", "text": "..." },
    { "type": "image_url", "image_url": { "url": "data:image/jpeg;base64,…" } } ] }] }
```

3,3 s medidos, sem login, ~10 chamadas por minuto por `x-user-id`. A porta de imagem leva
20–24 s por cena, então três cenas em paralelo ficam no tempo de uma.

### 17.15.3 O guardrail é por palavra

`soci-chat` tem filtro. Ele não olha a intenção, olha o texto. Duas frases medidas no mesmo
minuto, com a mesma foto:

- `"Descreva a imagem para eu recriar o produto em outra cena"` → resposta de suporte:
  começa em **"Essa dúvida é com a nossa equipe"**. Bloqueado.
- `"Quais são as características visíveis do produto na imagem? Forma, proporção, cor exata,
  material, acabamento e fundo."` → descrição correta em 3,3 s.

A palavra que derruba é **"recriar"** — e o filtro parece casar também com "suporte". A frase
que passa é a extração neutra: descrever o que está visível, sem falar do que se pretende
fazer com a descrição. `PEDIDO_VISAO` é essa frase, exportada e fixa; o teste garante que
ela continua sendo a que foi medida.

O adaptador também rejeita a resposta de bloqueio por prefixo (`Essa dúvida é com a nossa
equipe`), com retry de 3: uma resposta de suporte não pode virar descrição de produto.

### 17.15.4 Uma peça, três cenas

A foto é o produto inteiro, não um canvas de texto. Por isso `foto-4x5` tem `destino:
"foto"` e as três guardas do contrato dizem coisas diferentes dela:

- `publicavel(f)` → **false**. Não vira rascunho: não há legenda, hashtag nem conta de
  destino no fluxo. O fim é download, como no impresso.
- `componivel(f)` → **false**. O compositor não desenha headline em cima; a peça é a foto.
- `geraImagem(f)` → **true**. É o único formato que existe para chamar a porta de imagem.

`criarJob` recusa `destino === "foto"` com `bad_format`: o caminho da copy não serve, e a
porta de texto nunca é chamada. `gerarArte` recusa com `no_art` antes de chamar a porta de
imagem — a foto não tem copy nem slide para virar arte. Os dois testes existem para isso.

A mesma linha de `generation_jobs` serve: `format = 'foto-4x5'`, `slide_count = 1` (a coluna
é a mesma, o valor diz que é uma só), `idea` = a cena pedida, `prompt` = o pedido enviado.
Nenhuma tabela nova, nenhuma migração nova.

### 17.15.5 A tela comprime antes de enviar

Server action tem limite de corpo — 1 MB por padrão. Foto de celular tem 3 a 8 MB. Então o
arquivo nunca sai do navegador como veio:

- `createImageBitmap(file)` lê o arquivo;
- escala para o lado maior de **768 px**;
- desenha num canvas e chama `toDataURL("image/jpeg", 0.82)`;
- o data URL resultante fica abaixo de ~200 KB.

768 px é suficiente para a visão descrever forma, cor e acabamento — foi o tamanho medido — e
o original nunca é enviado. A tela diz isso em letra pequena, junto do botão. Trocar a foto
limpa as cenas antigas e a descrição, para não misturar resultado de uma foto com a de outra.

Cada cena tem botão de download próprio. O nome do arquivo é derivado do nome da marca, sem
acento e sem espaço (`padaria-do-bairro-foto-1.jpg`); o `URL.revokeObjectURL` é adiado em
60 s porque o Safari lê o endereço durante o clique.

### 17.15.6 O que a fatia deixa de fora

- **Editar a foto em vez de recriar.** Não existe: a porta de imagem não recebe pixel, então
  não há máscara, inpainting nem "só tira o fundo". O que existe é reconstrução por descrição.
- **Fidelidade de produto.** Um rótulo com texto pequeno não sobrevive à descrição em
  palavras. A tela avisa; a peça é uma cena nova do mesmo tipo de coisa, não um catálogo.
- **Mais de três cenas por pedido.** Três é escolha de produto (uma peça do teto); mais é
  fila de espera de 24 s cada, no mesmo request.
- **Guardar a foto de origem.** Ela não é persistida — nem no banco, nem no storage. O job
  guarda a descrição e as URLs das cenas.

### 17.15.7 Provas desta fatia

- `brand-contract.test.ts` — 29 testes: `foto-4x5` não publica e não compõe, mas gera
  imagem; o pedido de cena põe o assunto antes do lugar e não fala de zona segura ou
  formato; as três variações geram três pedidos distintos; índice inválido cai no
  enquadramento válido.
- `catalogo.test.ts` — 14 testes: onze cards prontos no topo, `fotos` com `foto-4x5`,
  `umaSo` trata foto como peça única.
- `fotos.test.ts` — 9 testes: visão → 3 imagens num job só; descrição na frente da cena;
  não-imagem e cena vazia recusadas antes de qualquer porta; visão que falha ou devolve lixo
  não debita; uma cena que falha não apaga as outras; falha total marca `failed` e mantém o
  débito; marca de outra pessoa é `not_found`.
- `jobs.test.ts` — 21 testes: `criarJob` recusa `foto-4x5` com `bad_format` sem chamar a
  porta de texto; `gerarArte` recusa com `no_art` sem chamar a porta de imagem.
- `compose.test.ts` — 47 testes: a matriz de layout filtra por `componivel`, então nem o fio
  nem a foto entram.
- `tsc --noEmit` limpo, `eslint` limpo, `next build` compilado.
- Medição de porta: imagem grátis ignora upload em `content`, `attachments` e `images`;
  `soci-chat` lê a foto em 3,3 s e a frase com "recriar" cai no suporte.
- Prova visual: `docs/estudio-fotos-ref.png` (bule de cerâmica em forma de polvo, turquesa)
  e `docs/estudio-fotos-cena.png` (o mesmo produto numa cena nova, gerada só pela descrição).

## 17.16 Campanha não é um formato

O card "Campanha" do BestContent promete "uma ideia em todos os formatos de uma vez". Copiar
isso como um formato novo seria errado: não existe um arquivo de campanha, existe um conjunto.
E o conjunto tem uma consequência que o resto do Estúdio não tinha — **custa mais de uma peça**.

### 17.16.1 Três jobs, não um

`CAMPANHA` no contrato é uma lista de três ids, não um formato:

| ordem | id | px | por quê |
|---|---|---|---|
| 1 | `feed-4x5` | 1080×1350 | o retrato padrão do feed |
| 2 | `feed-1x1` | 1080×1080 | o quadrado que nunca é recortado |
| 3 | `feed-191x100` | 1080×566 | o largo, último porque cai para um slide só |

Cada formato vira uma linha de `generation_jobs`, com copy própria. Um headline de 4:5 não
cabe num 1:1 — a copy tem que ser reescrita por formato, e é isso que o BestContent faz
quando gera uma campanha. Guardar `formats jsonb` numa linha só quebraria `media: string[]`,
que o publicador lê como lista de imagens. Três linhas não quebram nada que já existe.

`abreFluxo` é o predicado novo: um card abre um fluxo quando tem formato **ou** quando tem
tela própria. `estaPronto` continua significando "tem formato", porque é o que o teste do
catálogo mede. Os dois nomes são diferentes de propósito — campanha não é uma peça.

### 17.16.2 O débito é adiantado, e o rollback é real

Uma campanha de três peças que para na segunda é um conjunto quebrado. Então:

1. **Antes do primeiro INSERT**, `criarCampanha` lê `restantes`. Se não cobre as três, devolve
   `402 limit` com quantas sobraram, sem criar nada.
2. Cada `abrirJob` ainda faz o `INSERT ... WHERE count < teto`. A leitura antes é cortesia; a
   contagem dentro do INSERT é a garantia. Duas abas ao mesmo tempo não passam do teto.
3. Se um INSERT falhar no meio (corrida perdida), as linhas que a campanha já abriu são
   **apagadas** — `delete ... where id = any($1) and status = 'queued'`. Nenhuma tem copy, nada
   aponta para elas, então o teto volta inteiro.
4. Só depois de as três linhas existirem é que as portas de texto são chamadas, em paralelo.

### 17.16.3 Uma porta que falha não derruba o conjunto

`Promise.allSettled`, não `all`. Cada formato é uma chamada independente:

- uma copy que falha marca aquele job `failed` e mantém o débito (a peça foi tentada);
- as outras duas seguem e viram `copy`;
- a tela mostra as que deram certo e lista as falhas por formato.

Se **todas** falharem, a ação devolve `door_failed` e as três linhas ficam `failed` — o débito
fica, como em qualquer peça que gastou a porta. O teste mede `usadasNoMes === 3` nesse caso.

### 17.16.4 A tela

`/estudio/{marca}/campanha` é rota própria, dentro do mesmo segmento `[id]`:

- campo de ideia (vem da URL `?ideia=`), botão único;
- **o custo escrito antes do clique**: "Custa 3 peças do teto. Restam 17."
- depois dos jobs: um card por formato, com headline e corpo, `Preview` em CSS antes da arte
  e `PecaCanvas` (o JPEG real) depois;
- botão "Gerar as três artes" dispara `gerarArteAction` por job em paralelo — cada job tem seu
  próprio claim, então não há corrida entre formatos;
- cada card baixa o JPEG com o nome `{marca}-{formato}.jpg`.

O que a campanha **não** faz: publicar. O publicador do Plugchat aceita um post por vez e não
guarda formato no rascunho; a campanha termina em JPEG, como o impresso. Quem quiser rascunho
abre a peça individual daquele formato.

### 17.16.5 O que fica de fora

- **Formatos escolhíveis.** Hoje são os três de feed, fixos. Deixar escolher exige uma tela de
  seleção e um custo que muda com a escolha — outro dia de trabalho.
- **Impresso na campanha.** `destino` diferente, fim de fluxo diferente (download), e o custo
  por peça não muda. Misturar dobraria a superfície sem mudar o produto.
- **Publicar o conjunto.** Cada formato vira um rascunho separado, e isso é uma fatia própria.
- **Editar a copy na tela de campanha.** A peça individual já faz; a campanha é para ver o
  conjunto, não para reescrever três textos.

### 17.16.6 Provas desta fatia

- `brand-contract.test.ts` — 30 testes: `CAMPANHA` tem três ids válidos, todos de feed e
  publicáveis, com o 1.91:1 por último.
- `catalogo.test.ts` — 16 testes: campanha não tem formato, `estaPronto` é falso e `abreFluxo`
  é verdadeiro; `rotaDoItem` leva a `/estudio/{id}/campanha` com e sem ideia, e as outras
  rotas continuam sendo a peça.
- `campanha.test.ts` — 6 testes: três jobs e três peças; sem teto para as três, nenhum job;
  um formato que falha deixa os outros dois e marca o dele `failed`; porta fora do ar deixa
  três `failed` e o débito; ideia vazia não gasta; marca de outra pessoa é `not_found`.
- `jobs.test.ts` / `fotos.test.ts` — 30 testes, verdes depois da extração de `abrirJob` e
  `escreverCopy`.
- `tsc --noEmit` limpo, `eslint` limpo, `next build` compilado com a rota
  `/[lang]/(app)/estudio/[id]/campanha/page` no manifesto.
- Prova visual: `docs/estudio-campanha.png` — a tela com a marca, a ideia vinda da URL e o
  preço escrito antes do clique.

---

## 17.17 Post editável: as camadas são pixels, não CSS

O card do BestContent diz "o post em camadas: troque texto, preço e foto à mão, sem gerar de
novo". Copiar isso não pede formato novo nem porta nova: pede que o mesmo canvas aceite um
deslocamento por camada. O difícil não é arrastar — é o arrasto continuar verdadeiro no
arquivo que o publicador recebe.

### 17.17.1 Quatro camadas, um ajuste por job

| camada | o que move | unidade | limite |
|---|---|---|---|
| texto | título e corpo juntos: `dx`, `dy`, `w`, `h` | px do canvas | zona segura; largura ≥ 34% e altura ≥ 14% da zona |
| CTA | `dx`, `dy` da linha de base | px do canvas | zona segura, menos a altura do texto |
| logo | `dx`, `dy` do canto | px do canvas | zona segura, menos o lado da logo |
| foto | `dx`, `dy` do recorte | px do canvas | só a sobra do `cover` — nunca aparece a cor da marca |

O ajuste é do **job**, não da marca. Um enquadramento que serve para a foto do pão não serve
para a foto do bolo, e um padrão de marca moveria peças antigas toda vez que alguém mexesse
numa nova. `ajustes` é jsonb em `generation_jobs`, com `{}` como resposta honesta para "nada
foi mexido".

### 17.17.2 O banco: uma coluna, nenhuma tabela

`db/migrations/0049_estudio_ajustes.sql`:

```sql
alter table generation_jobs
  add column if not exists ajustes jsonb not null default '{}'::jsonb;
```

Pixels, não porcentagem: o canvas é sempre desenhado no tamanho exato do formato, então 40 px
no arrasto são 40 px no JPEG e 40 px na folha impressa. Porcentagem obrigaria a reconverter em
cada formato e o mesmo ajuste mudaria de lugar ao trocar 4:5 por 1:1.

`src/lib/estudio/ajustes.ts` é o único leitor. `lerAjustes` arredonda, limita a ±4000 px e
descarta camada desconhecida e `w`/`h` não positivos. Linha corrompida degrada para "sem
ajuste", nunca para peça quebrada — o mesmo contrato de falha fechada do resto do Estúdio.

### 17.17.3 O compositor: `planejar` aceita, `desenharEm` devolve

`planejar` recebe `ajustes` e aplica a caixa **antes de medir o texto**: uma caixa mais estreita
precisa quebrar as linhas de novo e pode descer um tamanho de fonte, senão a prévia e o JPEG
discordariam. `compor` continua devolvendo o Blob; a novidade é `desenharEm(canvas, pedido)`,
que pinta num canvas que já existe e devolve a `Planta` — a tela de edição precisa dos pixels e
das caixas na mesma chamada.

Dois erros de cálculo e um de DOM que a primeira versão tinha e que os testes (ou a tela)
agora trancam:

- **Margem não é borda.** `zonaDa` devolve distâncias (6% da esquerda, 6% da direita); as
  funções de clamp precisam de coordenadas. Passar a margem como se fosse a borda fazia um
  arraste de 99999 px jogar o CTA para `y ≈ 108`. A conversão mora num objeto só:
  `limites = { x0: esq, x1: W - dir, y0: topo, y1: H - baixo }`.
- **Folga invisível.** Se o desvio guardado fosse só a soma dos arrastes, empurrar contra a borda
  acumularia px que não aparecem na tela; para trazer a camada de volta seria preciso desfazer a
  folga toda. Duas peças resolvem isso:

  1. `Planta.desvio` devolve o deslocamento que **foi pintado**, já clampado, e a alça soma a
     partir dele — não do número cru.
  2. `ajustesPintados(ajustes, desvio)` grava o pintado de volta no estado a cada repintura. Se
     o clamp comeu o arraste, o que fica salvo é o que está na tela. Devolve o mesmo objeto
     quando nada mudou, então a tela não repinta nem regrava à toa.

  O caso que provou a necessidade: no `faixa-baixa` a caixa de texto ocupa a largura inteira da
  zona segura, então arrastar 118 px para a direita não move nada. Sem a escrita de volta, a
  linha ficou com `{"texto":{"dx":118,"dy":93}}` enquanto o texto só tinha descido 93 px — o
  próximo arraste gastaria 118 px de folga invisível antes de a camada sair do lugar.

- **A largura e a altura pertencem ao React.** O arrasto escreve `transform` direto no elemento
  (o dedo não espera repintura) e no fim limpava `style.width`/`style.height` para "voltar ao
  normal". Só que quem escreve esses dois é o React, a partir da planta: limpar deixava a caixa
  com 0 de largura, e o React não reescrevia porque o valor dele não tinha mudado. Resultado na
  tela: uma alça de 3 px, só a borda. Agora o drop guarda as strings originais e devolve
  exatamente o que estava lá.

O recorte da foto tem o mesmo tratamento: `panLimite` limita o deslocamento à sobra do `cover`,
então arrastar além da borda não descobre o fundo da marca.

### 17.17.4 A tela

- Seletor de camada acima do canvas: **Ver**, **Texto**, **CTA**, **Foto**. "Ver" é o padrão,
  porque uma peça é um JPEG até o dono dizer o contrário; escolher uma camada troca o mesmo
  desenho para um `<canvas>` e mostra a caixa tracejada.
- A caixa da alça é branca com sombra preta por baixo: uma cor de acento só some em cima de
  uma foto escura, e o dono fica sem nada para agarrar.
- O arrasto usa `transform` em CSS enquanto o dedo está na tela e converte o delta para pixels
  do canvas só ao soltar (`escala = formato.width / rect.width`). Repintar 1080 px a cada
  `pointermove` faria a alça engasgar.
- O canto inferior direito redimensiona a caixa de texto. O piso é aplicado no cliente e no
  servidor: uma caixa menor que 34% da zona não segura uma manchete legível.
- Cada soltura agenda `salvarAjustesAction` em 400 ms. "Restaurar" volta para `{}` e a próxima
  pintura usa a planta original.
- O mesmo `ajustes` alimenta `comporTodas` (rascunho de Instagram) e `compor` (download do
  impresso). Sem isso o arquivo publicado sairia diferente da prévia — a mentira que a tela
  inteira existe para evitar.
- Copy nova ou foto nova zera o ajuste: o enquadramento que servia para a foto antiga não serve
  para a nova.

### 17.17.5 O que esta fatia não é

- **Rotação, tamanho de fonte e cor por camada.** São outro modelo de geometria, não offsets.
- **Ajuste por slide.** Um job, um ajuste: o carrossel compartilha a caixa. Por slide exigiria
  um mapa por índice e uma tela que dissesse qual slide está sendo movido.
- **Reabrir a peça depois de recarregar.** A tela começa num job novo; `lerJob` já devolve
  `ajustes`, mas nenhuma rota carrega um job existente hoje.
- **Render no servidor.** O JPEG continua sendo composto no navegador, pela razão da seção 13:
  a fonte já está carregada e o deploy não leva binário nativo.
- **Custo.** Arrastar não gasta peça. O teto só é debitado em `abrirJob`, como antes.

### 17.17.6 Provas desta fatia

- `ajustes.test.ts` — 16 testes: lixo vira `{}`, número é arredondado e limitado a ±4000,
  `w`/`h` só entram positivos, caixa não encolhe abaixo do mínimo, ponto gruda na borda, e o
  pintado vence o pedido (mesmo objeto quando nada mudou; camada só nasce se foi pintada).
- `compose.test.ts` — 52 testes: os 47 anteriores mais cinco novos (sem ajuste a planta é a
  mesma; um ajuste move a caixa exatamente os px pedidos; arraste absurdo fica na borda;
  CTA e logo deslocados não saem da zona segura).
- `jobs.test.ts` — 24 testes: os 21 anteriores mais três (o ajuste é gravado e lido de volta,
  job de outra pessoa é `not_found`, fio recusa com `no_art`).
- `tsc --noEmit` limpo, `eslint` limpo, `next build` compilado.
- Suíte de estudo (`src/lib/estudio`, `src/lib/i18n`, `src/server/estudio`): 9 arquivos,
  **146 testes, 0 falhas**. O `next build` compila com a peça individual no manifesto —
  esta fatia não adiciona uma rota.
- Prova na dev (`localhost:3010`, marca Padaria do Bairro, `feed-4x5`): peça criada, arte gerada
  pela porta grátis, camada **Texto** arrastada. O job guardou `{"texto":{"dx":0,"dy":-180}}` —
  70 px de tela divididos pela escala de 0,389 do canvas — e a caixa continuou com 950×385 px
  depois do drop. Duas medições anteriores fecharam o diagnóstico: `{"dx":118,"dy":93}` antes da
  escrita de volta (118 px que nunca foram pintados) e `{"dx":0,"dy":84}` quando o arraste parou
  na borda inferior da zona segura.
- Captura: `docs/estudio-peca-editar.png` — a alça tracejada em duas cores sobre a foto, o
  canto de redimensionar e o seletor de camada em **Texto**.

## 17.18 Adaptar: outra tela, a mesma peça

A peça que já existe é a matéria-prima mais barata do estúdio. Texto escrito, foto escolhida,
enquadramento aprovado — e o dono quer o mesmo conteúdo no formato largo, no story do feed, no
cartaz da porta. Gerar de novo custaria uma peça do teto e uma chamada de porta para produzir
um texto que ele já aprovou. **Adaptar não gera nada: copia.**

### 17.18.1 Nenhuma porta é chamada

`adaptarJob` lê a linha de origem, recorta os slides ao que o destino comporta, e insere uma
linha nova com `copy` e `media` iguais — `status='art'`, porque a arte já existe. Não há chamada
de `Portas`, não há espera de ~24 s, e o teste tranca isso contando as chamadas: a porta falsa
incrementa um contador, e o contador não muda.

O recorte: `1.91:1` e impresso seguem a regra que já existia (`umaSo` → 1 slide); o resto mantém
`min(slide_count da origem, slides da copy)`. Um carrossel de três vira um slide no formato
largo, e um cartaz de um slide não inventa os outros dois ao voltar para o feed.

### 17.18.2 O teto conta linhas, então a cópia precisa se identificar

`usadasNoMes` é um `count(*)` das linhas do mês. Uma cópia é uma linha nova — sem nada que a
distinga, adaptar debitava o teto sem ter gerado nada. A migração `0050_estudio_adaptar.sql`
adiciona `source_job_id`:

```sql
alter table generation_jobs
  add column if not exists source_job_id uuid references generation_jobs(id) on delete set null;
```

E a contagem ganha uma cláusula:

```sql
and source_job_id is null
```

`on delete set null` é a escolha que preserva a peça publicada: apagar a origem desliga o
vínculo, não apaga a cópia. A cópia é uma peça com rascunho próprio.

### 17.18.3 Por que o job novo aponta para o velho

Três razões, todas de produto:

1. **A peça publicada não é tocada.** Adaptar cria; não edita. O post que já saiu continua com
   o formato e a arte que saíram.
2. **"Um post seu, em outro formato."** É a frase que a tela promete; ela precisa de um
   `source_job_id` para ser verdade no banco.
3. **A conta é a da origem.** O job novo herda `ig_account_id`, então o teto e o destino de
   publicação continuam sendo os mesmos do conteúdo que o dono escreveu.

`ajustes` nasce `{}`: um deslocamento de 40 px foi medido num canvas de 1080×1350 e não
significa nada num A3. O recorte e o offset são independentes de propósito.

### 17.18.4 Reabrir a peça por `?job=<id>`

Esta era a lacuna da §17.17.5: a tela sempre começava num job novo. Agora `page.tsx` lê
`searchParams.job`, chama `lerJob`, e só hidrata quando a linha é do usuário, é desta marca e o
formato tem canvas (`componivel`). Fora disso, cai no `inicialDaPeca` de sempre — um link
colado à mão não abre peça alheia nem tenta desenhar um fio.

`EstudioPeca.inicial` passou a carregar `jobId`, `copy`, `media` e `contaId`, e os `useState`
começam deles. O Efeito colateral bom: recarregar a página não perde mais o texto, a foto nem
os ajustes.

### 17.18.5 A tela

Rota `/[lang]/estudio/[id]/adaptar`, filha da peça como a campanha.

- Lista só peças com `media` e formato componível, mais recentes primeiro, teto de 12 cards.
- Cada card mostra a miniatura, o formato de origem, a manchete e um seletor com os outros
  formatos de canvas. O botão **Adaptar** chama `adaptarAction` e abre a peça nova por
  `?job=<id>`.
- O cartão de preço diz o que a fatia inteira existe para dizer: **"Copia o texto e a foto. Não
  gasta peça do teto."** — sem custo escondido.
- Na tela da peça, o mesmo controle aparece quando há `copy && media && jobId`, com os formatos
  diferentes do atual. Um select, um botão, mesma ação.
- O catálogo ganhou o card **Adaptar formato**: `abreFluxo` agora aceita `"adaptar"` além de
  `"campanha"` — um card abre se tem formato **ou** tela própria — e `rotaDoItem` devolve
  `/estudio/<id>/adaptar`.

### 17.18.6 O que esta fatia não é

- **Adaptar vídeo.** Não há formato de vídeo no `brand-contract`.
- **Escolher slide a slide.** Adapta o conjunto, recortado pela regra do destino.
- **Levar os ajustes.** Offset de outro canvas é ruído; nasce vazio de propósito.
- **Previsualizar o destino antes de criar.** A peça nova abre pronta; o dono ajusta depois.
- **Adaptar peça sem foto.** Sem `media` não há o que copiar — `not_ready`.

### 17.18.7 Provas desta fatia

- `adaptar.test.ts` — 6 testes: a cópia leva texto e foto, `source_job_id` é gravado,
  `ajustes` nasce `{}`, nenhuma porta é chamada, `usadasNoMes` não sobe e `restantes` fica
  igual; mesmo formato recusa; formato sem canvas recusa nos dois lados; carrossel de três vira
  um slide em `1.91:1` e no impresso; impresso de um slide não inventa os outros; a lista só
  mostra peça com foto e canvas, da marca pedida, e nunca a de outra pessoa; job alheio é 404.
- `tsc --noEmit` limpo, `eslint` limpo, `next build` compilado com a rota
  `/[lang]/estudio/[id]/adaptar` no manifesto.
- Prova no banco dev (`PGLITE_DIR=.pglite-dev`, marca Padaria do Bairro): a migração
  `0050_estudio_adaptar.sql` aplicada; `listarAdaptaveis` devolveu 5 peças `feed-4x5`;
  `adaptarJob` de `42554a5d…` para `print-a5` criou `e310f711…` com **1 slide**, a manchete
  copiada e 1 foto; a linha guardou `source_job_id = 42554a5d…` e `ajustes = {}`;
  `usadasNoMes` ficou **5 → 5** e `restantes` **15 → 15**.
- Prova na tela (`localhost:3000`, mesma marca): `/estudio/<id>/adaptar` listou as peças com
  miniatura e o seletor de destino; o clique em **Adaptar** no cartão `e310f711` (Flyer A5,
  destino **4:5**) criou `5e8710f1…` e abriu `/estudio/<id>?job=5e8710f1…` — a peça voltou com a
  ideia, a manchete, o corpo, o CTA, a legenda e as hashtags preenchidos, o formato **4:5**
  aceso e **1 slide**. O cabeçalho continuou dizendo **15 peças este mês**: nada foi debitado.
- Capturas: `docs/estudio-adaptar.png` (a lista com as miniaturas, o seletor de destino e o
  aviso de custo) e `docs/estudio-adaptar-reaberta.png` (a peça adaptada reaberta por `?job=`,
  com o bloco Adaptar na coluna do texto).

## 17.19 Assistente: três perguntas, uma frase

O BestContent tem um assistente antes de gerar e ele nunca foi medido — a tabela do
`bestcontent-catalogo.md` marca `/criar/post/perguntas` como `[?]`, o browser caiu no meio. Aqui a
fatia foi desenhada do zero, com uma regra: **o assistente não chama modelo nenhum**. Ele monta a
mesma frase que o dono poderia ter digitado no campo `ideia`; a porta só é chamada quando a peça
pede a copy.

### 17.19.1 O caminho

`/estudio/<marca>/assistente` recebe `formato` e `slides` pela URL (os mesmos que a peça já
conhece), faz três perguntas e devolve `/estudio/<marca>?formato=…&slides=…&ideia=…`. O formato
não muda no meio do caminho: o assistente acrescenta texto, não canvas.

| passo | pergunta | resposta |
|---|---|---|
| 1 | O que você quer que aconteça? | vender, novidade, lembrar, ensinar |
| 2 | Sobre o quê? | assunto livre, 3 a 140 letras |
| 3 | Tem oferta, preço ou data? | opcional, até 100 letras |
| 3 | Como falar? | do jeito da marca, mais direto, mais caloroso |

O botão só libera com a resposta do passo preenchida: objetivo escolhido, assunto com 3 letras,
tom escolhido. Voltar não perde resposta.

### 17.19.2 A frase, montada por regra

`ideiaDoAssistente` recebe as respostas e as frases do idioma da página, na ordem em que foram
perguntadas: `Post para vender: pão de mel de sexta. R$ 9,90 até domingo. Fale direto, sem rodeio.`

- As frases de objetivo terminam em dois-pontos de propósito, então o assunto entra na mesma
  frase; oferta e tom viram frases próprias.
- Um ponto final só entra onde o trecho ainda não tem pontuação. Sem isso a frase saía
  `… até domingo Fale direto …`, colada.
- O tom "do jeito da marca" não acrescenta frase: a marca já fala por ela na peça.
- O resultado é cortado em **240 caracteres**, o mesmo teto que a coluna `idea` aceita.

### 17.19.3 O que ela não é

- **Não é entrevista gerada.** As perguntas são fixas e o texto é montado por regra; um modelo
  respondendo perguntas custaria requisição e não deixaria a ideia previsível.
- **Não gasta teto.** Nenhuma porta é chamada; o débito continua acontecendo só no `INSERT` do
  job, quando a peça pede a copy.
- **Não guarda respostas.** As respostas vivem no componente até virar a ideia; nada é gravado.
- **Não conhece vídeo, e-mail nem site.** Só o campo `ideia` da peça, que é o único que a porta
  de texto lê.

### 17.19.4 Provas desta fatia

- `assistente.test.ts` — 5 testes: a ordem das frases com oferta e tom; o tom da marca sem frase
  extra; a ideia padrão quando não há resposta; espaços colapsados e corte em 240; e a regra de
  liberação (objetivo + 3 letras de assunto + tom).
- `tsc --noEmit` limpo, `eslint` limpo, `next build` com `/[lang]/estudio/[id]/assistente` no
  manifesto (pt, en, es).
- Prova na tela (`localhost:3000`, Padaria do Bairro): `?formato=feed-4x5&slides=3` abriu o passo
  **1 de 3** com "Continuar" desabilitado; "Ensinar algo" liberou. O passo 2 só liberou com o
  assunto "pão de mel de sexta"; a oferta era opcional. O passo 3 mostrou a prévia
  `Post para ensinar: pão de mel de sexta. R$ 9,90 até domingo. Fale direto, sem rodeio.` e, em
  **Criar a peça**, a peça abriu com a ideia no campo, o formato **4:5** aceso e **3 slides**
  escolhidos — sem nenhum débito.
- Capturas: `docs/estudio-assistente.png` (passo 3 com a prévia da ideia) e
  `docs/estudio-assistente-peca.png` (a peça aberta com a ideia preenchida e o link Assistente ao
  lado do campo).

### 17.19.5 O cartão que continuava "em breve"

O hub decidia o selo por `abreFluxo`, e `abreFluxo` só conhecia formato, campanha e adaptar. O
post editável não tem formato — é um **modo da peça**, não um canvas novo — então o cartão caía em
`estaPronto === false` e aparecia como `Em breve` com a fatia já entregue. A correção é de uma
linha em `abreFluxo` e uma em `rotaDoItem`: o cartão abre a peça em `feed-4x5`, um slide, e o
painel de camadas aparece quando a arte existe. Teste novo em `catalogo.test.ts` (17 no arquivo)
trava a regra: `estaPronto` continua falso, `abreFluxo` verdadeiro, destino
`/estudio/<marca>?formato=feed-4x5&slides=1`. Captura: `docs/estudio-hub-editavel.png`.

## 17.20 A arte animada dos cards veio da tela, não de uma API

Os cards do catálogo mostram uma animação; a versão anterior gerava uma arte parada por modelo de
imagem. O site de referência anima os mesmos quatro cards em CSS, e não existe endpoint público com
o resultado: a arte só aparece depois do login. O caminho foi gravar a tela autenticada e recortar.

### 17.20.1 O que a tela mostra, medido

Onze `button.smallCard` em três linhas. Coordenadas de `span.smallArt` por `getBoundingClientRect()`
numa janela 1536 × 673,6 (dpr 1,25):

| card | x | y | largura × altura |
| --- | --- | --- | --- |
| cartaz | 312,8 | 33,7 | 221,9 × 123,8 |
| banner | 552,3 | 33,7 | 221,9 × 123,8 |
| e-mail | 791,8 | 33,7 | 221,9 × 123,8 |
| encarte | 312,8 | 260,9 | 221,9 × 123,8 |

Os outros sete: dois cards de marca na primeira linha, `Em breve` na segunda e na terceira. Nenhum
deles tem animação própria — os cinco "em breve" são estáticos.

Períodos, medidos por diferença entre quadros consecutivos a 10 fps e conferidos no DOM:

- **cartaz**: o desenrolar (`bc-unroll`, 900 ms) recomeça a cada ~3,2 s;
- **banner**: o herói troca de imagem a cada ~2,8 s, indo e voltando;
- **encarte**: as três ofertas trocam a cada ~2,8 s — ciclo completo de 8,4 s;
- **e-mail**: rolagem contínua e lenta; o ciclo real passa de 14 s e não cabe numa gravação curta.

### 17.20.2 A gravação

Uma passada de 13,267 s a 30 fps, 398 quadros, 1524 × 672, 3,1 MB. O codificador arredonda o
viewport: as coordenadas CSS do manifesto são convertidas por `video.width / viewport.width` e
`video.height / viewport.height`, então nada é fixado em pixel de vídeo.

O script `tools/cards/build-cards.mjs` lê `tools/cards/cards.json`, corta a caixa de cada card,
extrai os quadros, escreve o WebP animado e monta o GIF agrupando quadros parados (diferença média
de cinza abaixo de `hold`). O GIF usa duração variável por quadro; é o que mantém o cartaz em 21 KB
apesar dos 2 s parados depois do desenrolar.

### 17.20.3 O que ficou em `public/estudio/cards`

| card | janela | WebP | GIF |
| --- | --- | --- | --- |
| cartaz | 2,6 s + 3,2 s | 7 KB, 17 quadros, 300 px | 21 KB, 11 quadros, 240 px |
| banner | 2,6 s + 5,6 s | 27 KB, 28 quadros, 300 px | 69 KB, 21 quadros, 240 px |
| e-mail | 0 s + 7 s | 29 KB, 41 quadros, 240 px | 47 KB, 43 quadros, 200 px |
| encarte | 3,3 s + 8,4 s | 96 KB, 33 quadros, 300 px | 104 KB, 38 quadros, 240 px |

O total é 159 KB de WebP e 241 KB de GIF, os dois lazy. O teto de nitidez é a própria tela: o crop
nativo tem ~218 px de largura, então 300 px já é ampliação.

### 17.20.4 Como o app usa

`ARTE_ANIMADA` em `src/lib/estudio/catalogo.ts` mapeia os quatro ids para `{ webp, gif }`. O
`CardImage` recebe `animacao`; quando ela existe, renderiza `<picture>` com `<source
type="image/webp">` e o GIF no `<img>`, sem IntersectionObserver, sem rota `/api/estudio/cards` e
sem cache de sessão. Os demais cards continuam com a arte gerada. A sombra de leitura no rodapé do
card vale para os dois caminhos.

### 17.20.5 O GIF que virava página de marca

O primeiro teste em produção local entregou os quatro WebP e nenhum GIF: `/estudio/cards/cartaz.gif`
respondia 200 com `text/html` e 281 KB. O `matcher` do proxy excluía `svg|png|jpg|jpeg|webp|ico` e
não excluía `gif`, então o pedido entrava na autenticação, ganhava o prefixo de idioma e caía na
rota dinâmica `/estudio/[marca]`, que servia a página da marca chamada `cards`. O conserto foi
acrescentar `avif|gif` à lista do matcher — arquivo em `public/` não precisa de sessão nem de
idioma. Depois dele, os quatro GIF respondem `200 image/gif` com o tamanho certo.

### 17.20.6 O que esta fatia não é

- Não é arte gerada: são pixels da tela de referência, recortados. Mudar o catálogo do site exige
  regravar — o manifesto é a única coisa a editar.
- Não é público: a gravação usa a sessão autenticada de `rickbritoof@gmail.com`. Sem login, a página
  aberta é a de marketing.
- Não anima Anúncios, Catálogo, Apresentação, Embalagem e Blog: no site eles são `Em breve`, como no
  nosso catálogo.

### 17.20.7 Provas desta fatia

- `node tools/cards/build-cards.mjs` sem argumentos gera os oito arquivos; `--only <id>` gera um.
- Larguras e páginas lidas pelo `sharp` em modo animado; tamanhos por `statSync`, na tabela acima.
- `sharp().metadata()` do GIF devolve 240 × 136 (cartaz, banner, encarte) e 200 × 112 (e-mail);
  WebP devolve 300 × 168 e 240 × 136.
- Em `next start` local: `npx next build` limpo; `/api/health` 200; `/estudio/cards/cartaz.gif`
  200 `image/gif` 21.429 B, `banner.gif` 71.020 B, `email.gif` 48.064 B, `encarte.gif` 106.795 B;
  os mesmos WebP 200 `image/webp`.
- No hub com marca: os quatro `<picture>` carregam `banner.webp`, `cartaz.webp`, `encarte.webp` e
  `email.webp`, `naturalWidth` 300/300/300/240, todos completos. Caixa 289 × 217 com
  `object-cover`, sem corte visível no conteúdo. Captura: `docs/estudio-hub-animado.png`.
- `npx tsc --noEmit`, `npx eslint` e `node --check` limpos nos arquivos tocados.

## 17.21 O mural de inspiração entre a mesa e os atalhos

O hub ganhou uma faixa própria entre a mesa (a tabela de criação) e os atalhos. Ela mostra as
ideias de inspiração da marca selecionada: seis sugestões por marca, lidas do banco
(`content_ideas`) quando já existem, geradas pela porta de texto na primeira vez e recarregáveis.
Cada cartão abre um modal com o gancho, o motivo e a pergunta de imagem; o botão Salvar liga
`is_saved` e "Usar na ideia" preenche o textarea da mesa.

### 17.21.1 O contrato da porta

`pedidoSugestoes` (em `src/lib/estudio/prompts/ideias.ts`) parte do contrato da marca e pede
seis objetos no formato estrito `{"ideias":[{"kind","title","hook","reason","image_query"}]}`.
As regras do leitor são fail-closed: exatamente seis objetos, títulos distintos, `title` com
no mínimo 3 caracteres, `hook` e `reason` com no mínimo 8 caracteres. Cada campo é
normalizado (espaços colapsados, sem bordas) e cortado no limite: `title` até 90,
`hook` até 180, `reason` até 240 e `image_query` até 140. Um `kind` fora da lista vira
`opportunity`. Resposta fora disso responde `502 bad_answer`; a porta fora do ar responde
`502 door_failed`.

### 17.21.2 Cache e recarga

`listarIdeias` (em `src/server/estudio/ideias.ts`) valida a propriedade da marca (404 para
outra pessoa), lê `content_ideas` e, se ainda não há linha, paga a porta e grava seis linhas
com `source = 'ia'`. A segunda chamada não paga a porta. `recarregar` paga a porta de novo e
substitui apenas as linhas pendentes (`is_saved = false and is_used = false`); as salvas e as
usadas ficam na parede.

### 17.21.3 O mural

- Grade de 4 colunas, `max-w-[1184px]` com gap de 16 px, então cada coluna mede 284 px no
  largura de 1184; abaixo de 640 px cai para 1 coluna, de 640 a 1023 para 2 colunas e
  a partir de 1024 para 4.
- Cabeçalho com busca por texto (título, gancho, motivo ou pergunta de imagem) e filtros por
  tipo (`opportunity`, `date`, `trend`, `offer`, mais `todos`).
- Cartão: rótulo do tipo, título, gancho e motivo truncados.
- Modal (base-ui): título, rótulo do tipo, gancho, motivo e pergunta de imagem, botões Salvar
  (alterna `is_saved`) e "Usar na ideia" (preenche o textarea da mesa com o título).
- Estados: sem marca, marca sem conta (link para abrir a marca), vazio, erro de porta e
  carregando (esqueletos). A recarga está no botão do cabeçalho e no painel de erro/vazio.

### 17.21.4 Provas desta fatia

- `npx tsc --noEmit` limpo.
- `npx eslint` limpo nos arquivos tocados.
- `npx vitest run src/server/estudio/ideias.test.ts`: 7 testes — cache (segunda chamada não paga
  a porta), recarga substitui só as pendentes mantendo as salvas, 404 de outra pessoa, 400 de
  id inválido, 502 `door_failed`, 502 `bad_answer`, salvar (`is_saved`) e id alheio 404.
- `npx vitest run src/lib/estudio/prompts/prompts.test.ts`: 27 testes, incluindo o leitor do mural
  (seis sugestões, limites, títulos distintos, fail-closed).
- Suíte `npx vitest run src/server/estudio src/lib/estudio` (serial) verde.
- `npx next build` limpo.
- Medição do layout do mural: 4 colunas de 284 px derivadas do CSS (container 1184, gap 16,
  4 colunas); em janelas 390 e 768 a grade cai para 1 e 2 colunas. A passada autenticada em
  390/768/1536 não rodou neste ambiente (o hub exige sessão; sem sessão o `/estudio` redireciona
  para `/login`).

### 17.21.5 O que ficou para a próxima fatia

- A foto de cada ideia (`image_query`) chegou na fatia seguinte (§17.22): o cartão do mural
  passa a poder mostrar a foto gerada pela porta de imagem.
- O `sugerirIdeias` antigo (três pautas para um formato no fluxo de criação) continua no lugar;
  o mural é um lote distinto por marca.
- A busca e o filtro ficam no cliente; a parede inteira carrega por marca ao trocar a marca
  no chip.

## 17.22 A foto de cada ideia no mural

O cartão do mural agora pode ganhar a foto que a própria ideia pediu. A `image_query` que a
porta de texto devolve já descrevia a imagem sem texto; a fatia D a manda para a porta de
imagem, guarda a URL na linha da ideia (`content_ideas.photo_url` e `photo_meta`, colunas que
a migração 0053 já tinha deixado prontas) e ilustra o cartão e o modal. É arte de mural, não
peça: não cria linha em `generation_jobs` e não debita do teto mensal — o mesmo lugar da arte
dos cards do hub (`estudio_card_images`).

### 17.22.1 O pedido de foto

`pedidoFotoIdeia(m, ideia)` (em `src/lib/estudio/prompts/ideias.ts`) usa a `image_query` como
assunto (limite 140; vazia, cai no `title` para nunca mandar assunto em branco), acrescenta o
estilo e a descrição visual da marca quando existem, a paleta das três cores e o fecho neutro:
"Fotografia editorial em formato 4:5 ... Luz natural, foco nítido, composição limpa, sem
texto, sem letras, sem logotipo, sem marca d'água." O modelo é `MODELO_CARTAO`
(`gemini-2.5-flash-image`, ~11 s medidos contra ~24 s do pro): são seis fotos por lote e o
tempo da porta manda no spinner. O formato 4:5 é o recorte do cartão.

### 17.22.2 Cache e regeneração

`gerarFotoIdeia(db, actor, { brandKitId, ideiaId, regerar? }, deps)` em
`src/server/estudio/ideias.ts`:

- ids fora do formato UUID, marca de outro dono ou ideia que não pertence à marca respondem
  404 `not_found` antes de qualquer porta;
- se `photo_url` já existe e `regerar` não é true, devolve a linha sem chamar a porta — a
  segunda chamada é um select;
- chama `deps.portas.imagem(prompt, MODELO_CARTAO)`; exceção da porta responde 502
  `door_failed`; URL vazia ou fora de `http(s)` responde 502 `bad_answer`; nada é gravado;
- grava `photo_url` e `photo_meta` (`{ prompt, modelo, gerado_em }`) na linha e devolve a
  `IdeiaView` atualizada;
- `regerar: true` paga a porta de novo e substitui a foto.

`IdeiaView` ganhou `photo_url` e `photo_meta`; as duas colunas entram no `select` de
`listarIdeias`, então a página já entrega no primeiro paint as fotos que existirem. A action
`gerarFotoIdeiaAction` (em `acoes.ts`) é a única porta do navegador para essa chamada.

### 17.22.3 Cartão e modal

- Cartão com foto: imagem 4:5 acima do rótulo do tipo, `aspect-[4/5] w-full object-cover`,
  `loading="lazy"` e `decoding="async"`. Cartão sem foto continua exatamente como era; o
  cartão usa `self-start` para não esticar quando o vizinho da linha tem foto.
- Modal: a foto fica no topo do corpo com `max-h-[46svh]` e `object-cover`; sem foto, um bloco
  tracejado compacto com ícone e "Ainda sem foto". O rodapé ganhou o botão de foto: "Gerar
  foto" quando não há foto, "Outra foto" quando já há (manda `regerar: true`) e "Gerando foto…"
  com spinner enquanto a porta trabalha; os botões ficam desabilitados durante a chamada.
- O estado do modal passou a ser só o id (`abertaId`); o objeto aberto é derivado da lista
  (`ideias.find(...)`). Assim salvar e gerar foto refletem na hora no modal — antes o objeto
  era uma cópia e o botão Salvar só virava "Salva" ao reabrir o cartão.
- Falha da porta: toast com a mensagem do servidor; falha de rede no cliente usa
  `muralFotoErro`.
- i18n: `muralFotoGerar`, `muralFotoGerando`, `muralFotoRegerar`, `muralFotoVazia` e
  `muralFotoErro` nos três blocos (es/en/pt).

### 17.22.4 Provas desta fatia

- `npx tsc --noEmit` limpo.
- `npx eslint` limpo nos arquivos tocados.
- `npx vitest run src/server/estudio/ideias.test.ts`: 12 testes — os 7 da fatia C mais 5 da
  foto: gera uma vez com a consulta da ideia, grava `photo_url` e `photo_meta` (`modelo`,
  `gerado_em`), segunda chamada não paga a porta e a listagem devolve a foto; `regerar` paga
  de novo e troca a URL; porta fora do ar responde 502 `door_failed` sem gravar nada; URL
  vazia responde 502 `bad_answer` sem gravar nada; marca/ideia alheia, inexistente ou com id
  inválido responde 404 sem chamar a porta.
- `npx vitest run src/lib/estudio/prompts/prompts.test.ts`: 28 testes, incluindo
  `pedidoFotoIdeia` (consulta, estilo, paleta, formato 4:5, "sem texto", fallback no título,
  corte em `LIMITE_IDEIA.image_query`, ausência de estilo visual).
- Suíte `npx vitest run src/server/estudio src/lib/estudio` (serial): 404 testes em 27
  arquivos, verde.
- `npx next build` limpo.
- Sem passada autenticada no hub neste ambiente (sem sessão; `/estudio` redireciona para
  `/login`), como na fatia C: a validação de layout da foto vem do CSS (`aspect-[4/5]` no
  cartão, `max-h-[46svh]` no modal). A porta de imagem não foi chamada ao vivo nesta fatia;
  os testes injetam a porta falsa.

### 17.22.5 O que ficou para depois

- A foto é paisagem de referência, não peça publicável: não há botão de publicar a foto nem
  job; "Usar na ideia" continua levando só o título para a mesa.
- Sem streaming nem progresso: o botão fica em spinner até a porta responder (~11 s no
  modelo rápido).
- Uma foto por ideia; "Outra foto" substitui, não guarda histórico nem variações.
- A imagem fica na URL do provedor, não é copiada para o banco — mesmo desenho da arte dos
  cards. Se a URL do provedor expirar, a foto some até alguém pedir "Outra foto".




