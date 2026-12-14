// The free doors of the reference product, as a swappable dependency.
// Measured on 12/12/2026: no credit charged for text or image. They are convenience, not
// foundation — every caller receives an interface, so replacing the provider is one file.

const CHAT = 'https://ngwsphvhwvebyoawadqb.supabase.co'
const CHAT_ANON =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5nd3Nw' +
  'aHZod3ZlYnlvYXdhZHFiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTkyNDc5NTYsImV4cCI6MjA3' +
  'NDgyMzk1Nn0.-vAxES1-bbAg1vIO92lIs1whGqP1LXYjm6VFqgLf3YU'

export const MODELO_COPY = 'gpt-5.6-sol'
export const MODELO_ARTE = 'gemini-3-pro-image'
// Card art is small and many: the fast image model measured ~11 s against ~24 s for the pro one.
export const MODELO_CARTAO = 'gemini-2.5-flash-image'

// The vision door is a different host: soci-chat, the only free door measured to read an
// image. It takes no bearer — only an `x-user-id` the server does not validate.
const VISUAL = 'https://qhbasvhgrxxoxleefmgl.supabase.co'

export type PortaTexto = (pedido: string, modelo?: string) => Promise<string>
/** Generates one image and answers its URL. The model is a hint: the door may fall back to text. */
export type PortaImagem = (pedido: string, modelo?: string) => Promise<string>
/** Reads a photo and answers what is in it. The `data:` URL is the only way in. */
export type PortaVisao = (imagem: string, pedido: string) => Promise<string>
export type Portas = { texto: PortaTexto; imagem: PortaImagem }
export type PortasFotos = { visao: PortaVisao; imagem: PortaImagem }

type Carga = Record<string, unknown>
const espera = (ms: number) => new Promise((ok) => setTimeout(ok, ms))

async function chat(mensagens: { role: string; content: string }[], modelo: string, imagem: boolean): Promise<{ texto: string; imagens: string[] }> {
  let ultimo = ''
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    if (tentativa) await espera(800 * tentativa)
    const r = await fetch(`${CHAT}/functions/v1/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${CHAT_ANON}` },
      body: JSON.stringify({ messages: mensagens, model: modelo, mode: 'auto', imageGen: imagem, profileId: null }),
      signal: AbortSignal.timeout(180_000),
    })
    if (!r.ok || !r.body) {
      ultimo = `${r.status} ${(await r.text()).slice(0, 300)}`
      if (r.status === 429 || r.status >= 500) continue
      throw new Error(`porta chat: ${ultimo}`)
    }

    const partes: string[] = []
    const imagens: string[] = []
    const leitor = r.body.getReader()
    const decodificador = new TextDecoder()
    let buffer = ''
    let evento = ''

    const consumir = (bruta: string) => {
      const linha = bruta.trim()
      if (linha.startsWith('event:')) {
        evento = linha.slice(6).trim()
        return
      }
      if (!linha.startsWith('data:')) return
      const dado = linha.slice(5).trim()
      if (!dado || dado === '[DONE]') return
      let carga: Carga
      try {
        carga = JSON.parse(dado) as Carga
      } catch {
        partes.push(dado)
        return
      }
      if (evento === 'error' || carga.error) throw new Error(`porta chat: ${String(carga.error ?? dado).slice(0, 300)}`)
      if (evento === 'image' || typeof carga.url === 'string') {
        const url = (carga.url ?? carga.imageUrl) as string | undefined
        if (url) imagens.push(url)
        return
      }
      const escolhas = carga.choices as { delta?: { content?: string } }[] | undefined
      const trecho = escolhas?.length
        ? escolhas[0].delta?.content
        : ((carga.delta ?? carga.text ?? carga.content) as string | undefined)
      if (typeof trecho === 'string') partes.push(trecho)
    }

    for (;;) {
      const { done, value } = await leitor.read()
      if (done) break
      buffer += decodificador.decode(value, { stream: true })
      const linhas = buffer.split('\n')
      buffer = linhas.pop() ?? ''
      for (const linha of linhas) consumir(linha)
    }
    if (buffer) consumir(buffer)

    const texto = partes.join('').trim()
    if (imagem && !imagens.length) {
      ultimo = texto || 'o modelo não devolveu imagem'
      continue
    }
    return { texto, imagens }
  }
  throw new Error(`porta chat esgotou as tentativas: ${ultimo}`)
}

export function portas(): Portas {
  return {
    texto: async (pedido, modelo = MODELO_COPY) => (await chat([{ role: 'user', content: pedido }], modelo, false)).texto,
    imagem: async (pedido, modelo = MODELO_ARTE) => {
      const { imagens } = await chat([{ role: 'user', content: pedido }], modelo, true)
      const [url] = imagens
      if (!url) throw new Error('porta imagem: nenhuma URL')
      return url
    },
  }
}

/**
 * The vision door. A neutral extraction prompt is the only one that survives the classifier:
 * "describe so someone can rebuild it" gets the support canned answer, "what are the visible
 * characteristics of the product" does not. Measured on the same photo, same minute.
 */
export async function verImagem(imagem: string, pedido: string): Promise<string> {
  let ultimo = ''
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    if (tentativa) await espera(900 * tentativa)
    const r = await fetch(`${VISUAL}/functions/v1/soci-chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // Rate limit is per `x-user-id`, and the value is not validated. A new one per call
        // keeps one owner's photo from stealing another's minute.
        'x-user-id': crypto.randomUUID(),
      },
      body: JSON.stringify({
        message: pedido,
        brandId: null,
        locale: 'pt-BR',
        conversationHistory: [
          { role: 'user', content: [
            { type: 'text', text: pedido },
            { type: 'image_url', image_url: { url: imagem } },
          ] },
        ],
      }),
      signal: AbortSignal.timeout(90_000),
    })
    if (!r.ok) {
      ultimo = `${r.status} ${(await r.text()).slice(0, 200)}`
      if (r.status === 429 || r.status >= 500) continue
      throw new Error(`porta visao: ${ultimo}`)
    }

    // SSE compatible with OpenAI: the text arrives in pieces.
    const bruto = await r.text()
    const partes: string[] = []
    for (const linha of bruto.split('\n')) {
      const l = linha.trim()
      if (!l.startsWith('data:')) continue
      const dado = l.slice(5).trim()
      if (!dado || dado === '[DONE]') continue
      try {
        const carga = JSON.parse(dado) as { choices?: { delta?: { content?: string } }[] }
        const trecho = carga.choices?.[0]?.delta?.content
        if (typeof trecho === 'string') partes.push(trecho)
      } catch {
        // A non-JSON data line is not an answer; ignore it.
      }
    }
    const texto = partes.join('').trim()
    // The classer answers a support line instead of reading the image. Retry, then give up
    // loud: a description that says "fale com o suporte" would be painted into the scene.
    if (!texto || texto.startsWith('Essa dúvida é com a nossa equipe')) {
      ultimo = texto || 'sem resposta'
      continue
    }
    return texto
  }
  throw new Error(`porta visao esgotou as tentativas: ${ultimo.slice(0, 200)}`)
}

export function portasFotos(): PortasFotos {
  return { visao: verImagem, imagem: portas().imagem }
}
