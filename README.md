<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/plugchat/simbolo-branco.svg">
  <img src="docs/brand/plugchat/simbolo-tinta.svg" alt="Plugchat" height="96">
</picture>

**Agências digitais com IA, em um só lugar.**<br>
Atendimento, automações e vendas no Instagram, Facebook, WhatsApp e Threads.

[![Next.js 16](https://img.shields.io/badge/Next.js-16-0e0e10?logo=nextdotjs)](https://nextjs.org)
[![Licença](https://img.shields.io/badge/licen%C3%A7a-MIT%20%2B%20Commons%20Clause-d97757)](NOTICE.md)

</div>

## O que é

Plugchat é a plataforma de agências digitais com IA. Responde comentários e mensagens, organiza contatos em funil, publica conteúdo, acompanha anúncios e avisa quando alguém quer comprar ou agendar. É para quem vende e atende no digital — agências, infoprodutores, lojas, prestadores de serviço — qualquer negócio que precisa responder rápido e vender todo dia.

Cada conta conectada tem seus próprios contatos, funil, agentes e automações. Nada é misturado entre contas.

## Para quem

- **Agências digitais:** gerenciam vários clientes, cada um com sua conta, seu agente e suas automações, sem misturar nada.
- **Quem vende no digital:** infoprodutor, lojista, prestador de serviço. Abre no celular e vê o que exige atenção agora.
- **Coordenador (IA externa):** opera pela API. Não vê tela, mas o que cria aparece nas telas e precisa ser entendido por gente.

## O que tem

- **Comentário vira DM.** Palavra-chave no comentário dispara mensagem privada, com botão.
- **Pedido de follow.** Verifica se a pessoa segue a conta antes de enviar o link.
- **Resposta pública** sob o comentário, com variantes para não parecer spam.
- **Caixa de entrada** unificada, com notas internas, lembretes e respostas da equipe.
- **Contatos e funil** por etapa, com etiquetas, campos e origem.
- **Publicação** no Instagram, Facebook e Threads, com agendamento e grupos de posts.
- **Anúncios** da Meta: leitura de métricas e políticas.
- **Atendente de IA** com skills, versões, aprendizados e intervenção humana.
- **Agências com IA.** Um agente por cliente, com base, tom e aprendizados próprios.
- **Coordenador por API** para operar tudo sem abrir a tela.
- **E-mail** com campanhas e aprovação do dono.

## Rodar no computador

Precisa de Node.js 20.9 ou mais novo (LTS) e Git.

```powershell
npm install
copy .env.example .env.local
notepad .env.local
```

No `.env.local`, defina `PGLITE_DIR` com uma pasta **fora** do projeto, por exemplo `C:/plugchat-data`.

```bash
npm run dev     # painel em http://localhost:3000
npm test        # testes
npm run build   # build de produção
npm run lint    # lint
```

O banco local fica em `PGLITE_DIR`. Em produção, o Postgres vem da integração Neon da Vercel e as migrações em `db/migrations` rodam na abertura.

## Variáveis

Todas são opcionais no fluxo da Vercel: os segredos são gerados na primeira abertura e ficam no banco.

| Variável | Para quê |
| --- | --- |
| `DATABASE_URL` | Postgres de produção (a Neon define) |
| `PGLITE_DIR` | Banco local, só no computador |
| `OWNER_EMAIL`, `OWNER_PASSWORD` | Criar ou recuperar a conta de administrador |
| `IG_APP_ID`, `IG_APP_SECRET` | App da Meta, se não quiser colar no painel |
| `WEBHOOK_VERIFY_TOKEN` | Token de verificação do webhook |
| `SESSION_SECRET` | Assina as sessões |
| `TOKEN_ENC_KEY` | Criptografa tokens do Instagram (32 bytes em base64) |
| `CRON_SECRET` | Protege `/api/cron` |
| `PUBLIC_URL` | Endereço público, quando há domínio próprio |
| `IG_ACCESS_TOKEN` | Conectar o Instagram por token, sem o botão |

Detalhes no [.env.example](.env.example). Nunca coloque valores reais no repositório.

## Estrutura

- `src/app` — rotas e telas (App Router, Next.js 16).
- `src/server` — regras de negócio: motor de automação, webhooks, IA, CRM, publicações, anúncios.
- `src/lib` — utilitários, i18n (pt, en, es) e tipos compartilhados.
- `db/migrations` — esquema do banco, aplicado na inicialização.
- `docs` — guias operacionais e identidade visual.

O motor de automação fica em `src/server/engine`. O webhook grava a notificação da Meta, responde na hora e processa na mesma função. Uma tarefa diária em `/api/cron` retoma envios pendentes e renova o acesso ao Instagram, que dura 60 dias.

## Identidade e licença

A identidade do produto é **Plugchat**: nome, símbolo, paleta e textos próprios. Ver [DESIGN.md](DESIGN.md) e [PRODUCT.md](PRODUCT.md).

O código é próprio do Plugchat; o motor de automação, que vinha do projeto de origem, foi reimplementado. O repositório usa **MIT + Commons Clause** (`Licensor: rickbritoof-sudo`): usar, copiar e modificar é livre; vender o software ou um produto que dependa dele não é. A proveniência por arquivo está em [docs/plugchat/PROVENIENCIA.md](docs/plugchat/PROVENIENCIA.md), a comparação com o snapshot do FChat em [docs/plugchat/AUDITORIA.md](docs/plugchat/AUDITORIA.md) e o aviso legal em [NOTICE.md](NOTICE.md).

## Segurança

- Cada instalação tem seu banco; dados e acessos não passam por terceiros.
- Tokens do Instagram e o segredo do app ficam criptografados e não chegam ao navegador.
- Sessões podem ser encerradas individualmente; trocar a senha derruba todas.
- Webhooks da Meta são verificados pela assinatura do app.
- Cinco senhas erradas bloqueiam o IP por 15 minutos.

Encontrou uma falha? Abra um aviso privado no repositório antes de publicar.

## Termos

Os termos vigentes ficam em [TERMS.md](TERMS.md) e em `/terminos` dentro do painel. Eles são aceitos na criação da conta e novamente quando mudam.
