// One entry for the creation screen: reads the job row, finds the next unfinished stage
// and runs it. The stage functions own the claims and the per-slide writes, so calling this
// twice from two tabs still yields one runner and one 409 — and a job that stopped halfway
// resumes at the first slide that is not ready yet.

import type { Db } from "../db"
import type { Actor } from "../coordinator-agents"
import {
  executarSlidesJob, executarZero, lerDocJob, planejarJob,
  type DepsEditor, type JobDocView,
} from "./editor"
import type { EstudioError } from "./jobs"

export async function avancarJob(
  db: Db,
  actor: Actor,
  jobId: string,
  deps?: DepsEditor,
): Promise<{ ok: true; job: JobDocView } | EstudioError> {
  const atual = await lerDocJob(db, actor, jobId)
  if (!atual) return { ok: false, status: 404, code: "not_found", message: "job not found" }
  if (atual.mode === "zero") {
    if (atual.status === "ready") return { ok: true, job: atual }
    return executarZero(db, actor, atual.id, deps)
  }
  if (!atual.doc.plano) return planejarJob(db, actor, atual.id, deps)
  const todosProntos = atual.doc.slides.length > 0 && atual.doc.slides.every((s) => s.status === "pronto" && s.slide)
  if (todosProntos && atual.status === "ready") return { ok: true, job: atual }
  return executarSlidesJob(db, actor, atual.id, deps)
}
