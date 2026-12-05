// Versões e atualizações automáticas. Cada instalação compara a própria versão com a
// do repositório configurado. Se tiver o workflow, o GitHub atualiza a cada 4 horas e
// a Vercel publica a mudança.

import { cacheLife } from "next/cache"
import pkg from "../../package.json"
import { isNewer } from "@/lib/version"
import { UPSTREAM_REPO } from "@/lib/repo"
import { WORKFLOW_PATH, WORKFLOW_YAML } from "@/lib/update-workflow"

export { UPSTREAM_REPO }

export const APP_VERSION: string = pkg.version

/** Versão publicada no repositório configurado, ou null se o GitHub não responder. Consultado no máximo uma vez por hora. */
export async function latestVersion(): Promise<string | null> {
  "use cache"
  cacheLife("hours")
  try {
    const r = await fetch(`https://raw.githubusercontent.com/${UPSTREAM_REPO}/main/package.json`, {
      signal: AbortSignal.timeout(4000),
    })
    if (!r.ok) return null
    const j = (await r.json()) as { version?: unknown }
    return typeof j.version === "string" ? j.version : null
  } catch {
    return null
  }
}

export type UpdateInfo = {
  current: string
  latest: string | null
  outdated: boolean
  /** Whether this installation's repository has the workflow, as of the last deploy. */
  autoUpdate: boolean
  /** This installation's GitHub repository, if it runs on Vercel. */
  repo: { owner: string; slug: string; branch: string } | null
  isUpstream: boolean
  onVercel: boolean
}

export async function updateInfo(): Promise<UpdateInfo> {
  const latest = await latestVersion()
  const owner = process.env.VERCEL_GIT_REPO_OWNER
  const slug = process.env.VERCEL_GIT_REPO_SLUG
  const repo = owner && slug ? { owner, slug, branch: process.env.VERCEL_GIT_COMMIT_REF || "main" } : null
  return {
    current: APP_VERSION,
    latest,
    outdated: isNewer(latest, APP_VERSION),
    autoUpdate: process.env.PLUGCHAT_AUTOUPDATE === "1",
    repo,
    // o repositório que publica as versões não é atualizado por fora
    isUpstream: !!repo && repo.owner.toLowerCase() === UPSTREAM_REPO.split("/")[0].toLowerCase(),
    onVercel: !!process.env.VERCEL,
  }
}

/** Link do GitHub que abre o arquivo do workflow já escrito: falta só "Commit changes". */
export function createWorkflowUrl(repo: NonNullable<UpdateInfo["repo"]>): string {
  const q = new URLSearchParams({ filename: WORKFLOW_PATH, value: WORKFLOW_YAML })
  return `https://github.com/${repo.owner}/${repo.slug}/new/${encodeURIComponent(repo.branch)}?${q}`
}

/** Página do workflow no GitHub, com o botão "Run workflow" para atualizar na hora. */
export function runWorkflowUrl(repo: NonNullable<UpdateInfo["repo"]>): string {
  return `https://github.com/${repo.owner}/${repo.slug}/actions/workflows/atualizar-plugchat.yml`
}
