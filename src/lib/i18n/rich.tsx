import { Fragment, type ReactNode } from "react"

const TAGGED_TEXT = /<(\w+)>([\s\S]*?)<\/\1>/g

/**
 * Converte um texto traduzido com marcações simples em elementos React, para que
 * negrito e links caibam dentro de uma frase: rich("Clique em <b>Salvar</b>", { b: (c) => <strong>{c}</strong> }).
 * As marcações não podem ser aninhadas. Marcação sem renderizador aparece como texto puro.
 */
export function rich(text: string, tags: Record<string, (children: string) => ReactNode>): ReactNode {
  const parts: ReactNode[] = []
  let cursor = 0
  let sequence = 0
  let match: RegExpExecArray | null

  while ((match = TAGGED_TEXT.exec(text)) !== null) {
    if (match.index > cursor) parts.push(text.slice(cursor, match.index))

    const render = tags[match[1]]
    parts.push(<Fragment key={sequence++}>{render ? render(match[2]) : match[2]}</Fragment>)

    cursor = match.index + match[0].length
  }

  if (cursor < text.length) parts.push(text.slice(cursor))
  return parts.length === 1 ? parts[0] : <>{parts}</>
}
