# Contributing to Plugchat

Plugchat is the internal system of the Akane clinics. The code lives in this repository and is maintained by the team that runs the clinics. People with access are welcome to propose fixes, features, tests, docs and translations.

Accepted changes are deployed to the installation they belong to; they are not distributed to third parties.

## Ways to help

- **Report a bug:** open an issue using the [bug report template](https://github.com/rickbritoof-sudo/fchat/issues/new?template=bug_report.yml). Steps to reproduce help a lot.
- **Suggest a feature:** open an issue with the [feature request template](https://github.com/rickbritoof-sudo/fchat/issues/new?template=feature_request.yml) and explain the problem it solves.
- **Send a pull request:** fixes, features, tests, docs, screenshots and translations are all welcome.
- **Report a security issue privately:** see [SECURITY.md](SECURITY.md). Please do not open public issues for vulnerabilities.

For larger changes, such as a new channel, a new automation step or a database change, open an issue first so the approach can be agreed on before the work starts.

## Development setup

You need Node.js 20 or newer and Git. You do not need Postgres: locally Plugchat can use PGlite, an embedded Postgres that stores its data in a folder.

```bash
git clone https://github.com/rickbritoof-sudo/fchat.git
cd fchat
npm ci
cp .env.example .env.local
```

In `.env.local`, set `PGLITE_DIR` to an **absolute** path outside the project folder, for example `C:/plugchat-data` or `/home/you/plugchat-data`. Every other variable is optional. Then:

```bash
npm run dev
```

Open http://localhost:3000. On an empty database Plugchat sends you to `/setup` to create the administrator account.

To test the Instagram flow end to end you need a public HTTPS URL for Meta's webhook, for example a tunnel such as `cloudflared tunnel --url http://localhost:3000`, plus the clinic's own Meta app. The [Meta setup guide](docs/meta-setup.md) walks through it. Never use a real person's data in tests, screenshots or examples.

## Before you open a pull request

Run the same checks the maintainers run:

```bash
npm run lint
npx tsc --noEmit
npm test
npm run build
```

And please:

- Keep pull requests small and focused on one thing. Two separate fixes are easier to review as two pull requests.
- Add or update tests in `*.test.ts` when you change logic in `src/server` or `src/lib`.
- Database changes go in a **new** numbered file in `db/migrations`. Never edit a migration that already shipped: installations have already run it.
- Write code, comments, docs and commit messages in English.
- Do not commit secrets, `.env.local`, database files or screenshots with real names, IDs, tokens or URLs.
- If you change what the terms say, update both `src/lib/terms.ts` and [TERMS.md](TERMS.md) and bump `TERMS_VERSION`.
- When you replace a derived module with an independent implementation, record it in [docs/plugchat/PROVENIENCIA.md](docs/plugchat/PROVENIENCIA.md) and follow the acceptance criteria in [docs/plugchat/PLANO-RECONSTRUCAO.md](docs/plugchat/PLANO-RECONSTRUCAO.md).

## Code conventions

- **Server vs client code:** functions used by server pages live in `src/lib` or `src/server`, never in a file marked `"use client"`.
- **Authentication:** every new page, server action or API route must go through `requireUser` or `sessionUser`. The proxy only checks the cookie signature.
- **Forms with `useActionState`:** submit them with `onSubmit={keepValues(action)}` from `src/lib/keep-values.ts`, so React does not clear the form when validation fails.
- **API routes that read nothing from the request** start with `await connection()`, so Next.js does not try to prerender them at build time.
- **Configuration:** every environment variable must stay optional. Secrets are generated and stored in the database when missing; see `src/server/config.ts`.
- **Meta API calls** go through `src/server/instagram.ts`, which handles rate limits and retries.

## How pull requests are handled

1. A maintainer reviews the pull request, may ask for changes, and runs the checks above.
2. Accepted pull requests are merged with **squash and merge**, so the history stays clean and the author of the commit is kept.
3. The change is deployed to the clinic's installation. Installations with automatic updates receive the new version from the repository configured in `PLUGCHAT_REPO`.

## Releases

Plugchat follows [semantic versioning](https://semver.org). The version lives in `package.json`; **Settings › Updates** compares it with the configured repository to tell the administrator when a new version is out.

## License of contributions

By contributing, you agree that your contribution is licensed under the same terms as the project: the MIT license with the Commons Clause condition, see [LICENSE](LICENSE). That condition applies to the parts still derived from the upstream project; the goal and the progress of replacing them are documented in [NOTICE.md](NOTICE.md).

## Code of conduct

Everyone taking part in this project is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
