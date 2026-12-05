// Repositório que publica as versões do Plugchat. O padrão é o repositório desta
// instalação; para apontar para outro, defina PLUGCHAT_REPO no servidor, no formato
// "dono/repo". O workflow de atualização é gerado a partir daqui.
export const UPSTREAM_REPO = process.env.PLUGCHAT_REPO?.trim() || "rickbritoof-sudo/fchat"

/** "dono/repo" separado em duas partes, para montar URLs. */
export function splitRepo(repo = UPSTREAM_REPO): { owner: string; slug: string } {
  const [owner, ...rest] = repo.split("/")
  return { owner, slug: rest.join("/") }
}
