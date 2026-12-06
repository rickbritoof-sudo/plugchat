type TranslationSet<T extends Record<string, string>> = {
  es: T
  en: { [K in keyof T]: string }
  pt: { [K in keyof T]: string }
}

/**
 * Um grupo de textos do painel em todos os idiomas. O TypeScript exige que inglês e
 * português tenham exatamente as mesmas chaves do espanhol, para nenhum texto faltar.
 * Os valores são strings simples e podem viajar para Client Components.
 */
export function defineMessages<T extends Record<string, string>>(messages: TranslationSet<T>): TranslationSet<T> {
  return messages
}
