# Changelog

All notable changes to Plugchat. Plugchat has no automatic update mechanism: the administrator updates each installation manually, with the code she installs or publishes.

Entries up to 1.1.1 describe the upstream project this code started from, kept here as history. Version 2.0.0 is the first one released as Plugchat.

## 2.0.0 · 2026-12-05

### Changed

- The project now presents itself as Plugchat everywhere: README, license notice, terms, security policy, contribution guide, i18n, package metadata and documentation no longer use the upstream name.
- The automatic update feature was removed: the version check, the update workflow, the **Updates** settings page and the update banner are gone. Installations are now updated manually by the administrator, so an update never overwrites local code or additions.
- The terms were rewritten as simple, direct text, without the internal-use framing, and the code-license section now points to the repository `LICENSE`.
- The `LICENSE` now names `Software: Plugchat` and `Licensor: rickbritoof-sudo`, keeping the MIT license with the Commons Clause condition. The previous version, which named the upstream project, remains in the Git history.
- The language cookie is now `plugchat_lang` and generated webhook tokens use the `plugchat-` prefix. Existing browsers pick their language again on the next visit.

### Added

- `NOTICE.md`, `docs/plugchat/AUDITORIA.md`, `docs/plugchat/PLANO-RECONSTRUCAO.md`, `docs/plugchat/PROVENIENCIA.md` and `docs/plugchat/ENGINE-SPEC.md`, documenting origin, license, audit, provenance and the reconstruction plan.
- An independent implementation of the graph normalizer (`src/server/engine/clean.ts`) with its own behavior tests.

### Fixed

- Nothing functional: the interface, database schema and API behavior are unchanged.

## 1.1.1 · 2026-11-27

### Fixed

- **A post's own automation now beats a global one.** If an automation for any post and an automation for a specific post used the same keyword, the global one could answer on that post instead of the post's own flow. Now, when a comment fires both, only the post's automation runs, so the person gets a single DM. This also applies to the automation for the next post once its post is assigned.
- Comments on that post that only match the global automation's keywords, or that hit one of the post automation's blocking words, still get the global flow. Posts without their own automation work as before.
- A paused, stopped or unpublished post automation never blocks the global one.
- Priority uses exactly the same keyword comparison as firing: case, accents, punctuation and extra spaces are ignored, and keywords match whole words inside the comment.

### Changed

- When you publish an automation that overlaps with another one, the notice now says which one will answer on which posts.
- The README explains how automations that could answer the same comment are combined.

### Priority order

When several active automations could answer the same comment, only the first one runs:

1. An automation for specific posts or for the next post, over one for any post.
2. An automation with keywords, over one for any comment.
3. The oldest one.

## 1.1.0 · 2026-11-23

- Dashboard in English and Spanish, with a language selector in Settings.

## 1.0.4 · 2026-11-23

- Public repository in English, with brand, contribution guide and terms.

## 1.0.0 · 2026-11-22

- First public version: inbox, top menu, guided installation and automatic updates.
