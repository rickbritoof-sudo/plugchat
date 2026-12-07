# NOTICE

## Origem do código

O Plugchat nasceu como fork do projeto **FChat**, de autoria de `paidbyfacu`, distribuído sob a licença MIT acrescida da condição **Commons Clause**.

O código atual em `src/` é de autoria do dono do Plugchat, com uma exceção histórica: o motor de automação veio do FChat e foi reimplementado por completo neste repositório, incluindo o teste do motor. O registro por arquivo fica em [`docs/plugchat/PROVENIENCIA.md`](docs/plugchat/PROVENIENCIA.md); a comparação textual com o snapshot do FChat fica em [`docs/plugchat/AUDITORIA.md`](docs/plugchat/AUDITORIA.md#7-semelhança-medida-com-o-fchat).

## Licença

O repositório usa **MIT + Commons Clause** (ver [`LICENSE`](LICENSE)), com `Software: Plugchat` e `Licensor: rickbritoof-sudo`. A condição Commons Clause proíbe vender o software ou um produto cujo valor derive, no todo ou em parte relevante, da funcionalidade do software. Ela acompanha o código e não é removida por renomear, reescrever a interface ou trocar a identidade visual.

O `LICENSE` foi atualizado em 2026-12-05: antes ele nomeava `Software: FChat` e `Licensor: paidbyfacu`. A versão anterior continua no histórico do Git, junto com o código da época.

## O que é original do Plugchat

- Nome, símbolo, paleta, tipografia e textos de marca (`docs/brand/plugchat`, `src/components/mc/logo.tsx`, `DESIGN.md`).
- Termos e condições reescritos para o uso interno das clínicas Akane.
- README, guia de projeto e documentação de produto próprios.
- Remoção da atualização automática: o Plugchat não verifica versões nem sobrescreve a instalação; quem administra aplica as atualizações manualmente.
- Os módulos reimplementados listados em [`docs/plugchat/AUDITORIA.md`](docs/plugchat/AUDITORIA.md#9-resultado-desta-etapa).

## Terceiros

Os componentes de `src/components/ui` seguem o shadcn/ui (licença MIT). As demais dependências estão listadas em [`docs/plugchat/AUDITORIA.md`](docs/plugchat/AUDITORIA.md#6-terceiros-licenças-compatíveis-com-uso-comercial).

## Marcas de terceiros

Meta, Instagram, Facebook, Threads, WhatsApp, Vercel, Neon e demais nomes citados pertencem aos seus donos. O Plugchat não é afiliado, endossado ou patrocinado por eles.
