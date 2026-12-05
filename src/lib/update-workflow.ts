// Cópia do workflow de atualização, .github/workflows/atualizar-plugchat.yml.
// Ele precisa viver no código porque o botão da Vercel clona o repositório sem a
// pasta .github: Configurações › Atualizações cria o arquivo no GitHub em um clique.
// update-workflow.test.ts confere se esta cópia é igual ao arquivo do repositório.

import { UPSTREAM_REPO } from "./repo"

export const WORKFLOW_PATH = ".github/workflows/atualizar-plugchat.yml"

/** Workflow que mantém a instalação na versão publicada do repositório configurado. */
export function workflowYaml(repo: string = UPSTREAM_REPO): string {
  return `# Mantém a sua cópia do Plugchat na versão mais recente de ${repo}.
# Roda a cada 4 horas e quando você clica em "Run workflow". Quando há versão nova,
# ela é gravada no seu repositório e a Vercel publica sozinha.
# A pasta .github nunca é tocada. Se você mudou o código à mão, essas mudanças são
# substituídas pelas do repositório de origem: para mantê-las, desative este workflow
# na aba Actions do GitHub.
name: Update Plugchat

on:
  schedule:
    - cron: "17 */4 * * *"
  workflow_dispatch:

permissions:
  contents: write

concurrency:
  group: atualizar-plugchat
  cancel-in-progress: false

jobs:
  atualizar:
    if: github.repository != '${repo}'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 1

      - name: Fetch the latest version
        run: git fetch --depth=1 https://github.com/${repo}.git main

      - name: Apply the new version
        run: |
          git read-tree --reset -u FETCH_HEAD
          git rm -r -q --cached --ignore-unmatch .github
          rm -rf .github
          git checkout HEAD -- .github
          if git diff --cached --quiet; then
            echo "You already have the latest version of Plugchat."
            exit 0
          fi
          version=$(node -p "require('./package.json').version")
          git config user.name "\${{ github.repository_owner }}"
          git config user.email "\${{ github.repository_owner_id }}+\${{ github.repository_owner }}@users.noreply.github.com"
          git commit -q -m "Update Plugchat to version $version"
          git push
          echo "Plugchat updated to version $version. Vercel will deploy it in a few minutes."
`
}

export const WORKFLOW_YAML = workflowYaml()
