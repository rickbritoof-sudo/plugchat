<div align="center">

<p>
  <img src="docs/assets/plugchat-cover.png" alt="Plugchat — One command. Full control over your digital business." width="100%" />
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/plugchat/simbolo-branco.svg">
  <img src="docs/brand/plugchat/simbolo-tinta.svg" alt="Plugchat" height="64">
</picture>

<h3>Plugchat — AI-Powered Digital Agencies, All in One Place.</h3>

<p>
  Customer support, visual comment-to-DM workflows, CRM pipelines, scheduled publishing, and Meta Ads tracking across <strong>Instagram, Facebook, WhatsApp, and Threads</strong>.
</p>

<p>
  <a href="https://nextjs.org"><img src="https://img.shields.io/badge/Next.js-16-0e0e10?logo=nextdotjs" alt="Next.js 16" /></a>
  <a href="NOTICE.md"><img src="https://img.shields.io/badge/License-MIT%20%2B%20Commons%20Clause-d97757" alt="MIT + Commons Clause" /></a>
  <a href="https://rickbritoof-sudo.github.io/plugchat/"><img src="https://img.shields.io/badge/UI%20Preview-Live%20HTML%20Panel-2563EB" alt="Live HTML Panel" /></a>
</p>

<p>
  <a href="#visual-automation-builder">Visual Builder</a> •
  <a href="#what-it-is">What It Is</a> •
  <a href="#features">Features</a> •
  <a href="#run-locally">Run Locally</a> •
  <a href="#architecture">Architecture</a> •
  <a href="https://rickbritoof-sudo.github.io/plugchat/">Interactive HTML Showcase</a>
</p>

</div>

---

## Visual Automation Builder

Build keyword-triggered **Comment-to-DM** flows in either **Visual Canvas** or **Form** mode, complete with mobile previews, follower-verification gates, lead capture, tagging, and human handoff.

<p align="center">
  <img src="docs/assets/workflow-panel-en.png" alt="Plugchat Visual Automation Builder (English UI)" width="100%" />
</p>

- Open the live interactive English HTML panel: **[`https://rickbritoof-sudo.github.io/plugchat/`](https://rickbritoof-sudo.github.io/plugchat/)** (source: [`docs/index.html`](docs/index.html) & [`docs/workflow-panel.html`](docs/workflow-panel.html)).

---

## What It Is

Plugchat is an AI-powered platform for digital agencies and online businesses. It replies to comments and DMs, organizes leads into a CRM pipeline, schedules content, monitors Meta Ads, and alerts your team whenever someone is ready to buy or book. Designed for digital agencies, course creators, retail stores, and service providers who need fast responses and daily conversions.

Every connected account stays strictly isolated — with its own contacts, funnel stages, AI agents, and automations. Nothing leaks between accounts.

## Who It's For

- **Digital agencies:** Manage multiple client accounts side by side, each with dedicated agents and flows, with zero cross-account mixing.
- **Digital sellers:** Creators, merchants, and service businesses can open it on mobile and immediately see conversations that need attention.
- **External AI Coordinator:** Operates via [API (`API_COORDENADOR.md`)](API_COORDENADOR.md). Everything created programmatically renders natively inside the UI for human review.

## Features

- **Comment-to-DM triggers:** Match keywords in comments to launch private replies with interactive quick-reply buttons.
- **Follow verification (`Do they follow?`):** Check whether commenters follow your profile before unlocking a link or guide.
- **Public comment replies:** Rotate multiple public reply variations so comments don't look repetitive or spammy.
- **Unified inbox:** Handle DMs and conversations across channels with internal notes, reminders, and instant handoff to a person.
- **Contacts & CRM funnel:** Track lead stage, custom fields, labels, 24-hour messaging window status, and attribution origin.
- **Publishing:** Schedule and publish across Instagram, Facebook, and Threads with campaign post groups.
- **Meta Ads:** Monitor campaign performance metrics and ad policies.
- **AI Agent per account:** Configurable knowledge base, brand tone, skills, versions, learnings, and human escalation controls.
- **External Coordinator API:** Automate workspace operations end to end without manually clicking through every screen.
- **Email campaigns:** Managed campaigns gated behind owner approval.

---

## Run Locally

Requires **Node.js 20.9+** (LTS) and **Git**.

```powershell
npm install
copy .env.example .env.local
notepad .env.local
```

In `.env.local`, set `PGLITE_DIR` to a directory **outside** the repository folder (for example, `C:/plugchat-data`).

```bash
npm run dev     # App available at http://localhost:3000
npm test        # Run test suite
npm run build   # Production build
npm run lint    # Lint check
```

Local development stores data in `PGLITE_DIR`. In production, PostgreSQL is provisioned via Vercel's Neon integration, and migrations under `db/migrations` run automatically on startup.

## Environment Variables

All variables are optional in the Vercel flow — secrets are generated on first launch and stored securely in the database.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Production PostgreSQL connection string (set by Neon) |
| `PGLITE_DIR` | Local embedded database directory (local dev only) |
| `OWNER_EMAIL`, `OWNER_PASSWORD` | Bootstrap or recover the owner administrator account |
| `IG_APP_ID`, `IG_APP_SECRET` | Meta App credentials (if not pasted inside the UI) |
| `WEBHOOK_VERIFY_TOKEN` | Meta webhook verification token |
| `SESSION_SECRET` | Signs authentication sessions |
| `TOKEN_ENC_KEY` | Encrypts Instagram tokens (32-byte base64 key) |
| `CRON_SECRET` | Protects `/api/cron` |
| `PUBLIC_URL` | Public base URL when using a custom domain |
| `IG_ACCESS_TOKEN` | Connect Instagram directly via token instead of OAuth UI |

See [`.env.example`](.env.example) and the Meta App walkthrough in [`docs/meta-setup.md`](docs/meta-setup.md) for details. Never commit real secrets to the repository.

## Architecture

- `src/app` — Routes and pages (App Router, Next.js 16).
- `src/server` — Business logic: automation engine, webhooks, AI agents, CRM, publishing, ads.
- `src/lib` — Utilities, multi-language i18n (`pt`, `en`, `es`), and shared TypeScript types.
- `db/migrations` — Database schema applied automatically on boot.
- `docs` — Operational guides, brand assets, and interactive HTML UI showcase (`docs/index.html`).

The automation engine lives in `src/server/engine`. Incoming Meta webhooks record notifications, return immediately, and process execution cleanly. A daily cron job at `/api/cron` resumes pending deliveries and refreshes 60-day Instagram tokens.

---

## Brand Identity & License

All product identity assets — name **Plugchat**, mark, color palette, and copy — belong to Plugchat. See [`DESIGN.md`](DESIGN.md) and [`PRODUCT.md`](PRODUCT.md).

The codebase uses **MIT + Commons Clause** (`Licensor: rickbritoof-sudo`): using, copying, and modifying are free; selling the software or a competing commercial service built on it is prohibited. File-level provenance is documented in [`docs/plugchat/PROVENIENCIA.md`](docs/plugchat/PROVENIENCIA.md), source audit notes in [`docs/plugchat/AUDITORIA.md`](docs/plugchat/AUDITORIA.md), and legal notices in [`NOTICE.md`](NOTICE.md).

## Security

- Each deployment owns its isolated database; tokens and data never route through third parties.
- Instagram tokens and Meta app secrets are encrypted at rest and never exposed to the browser.
- Individual sessions can be revoked; changing the password invalidates all active sessions.
- Meta webhooks are verified against the app signature.
- Five consecutive failed login attempts rate-limit the source IP for 15 minutes.

Found a vulnerability? Please open a private security advisory on GitHub before disclosing publicly (see [`SECURITY.md`](SECURITY.md)).

## Terms

Active terms of service are available in [`TERMS.md`](TERMS.md) and at `/terminos` inside the application.
