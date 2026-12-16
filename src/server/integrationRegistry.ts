// Registry for the non-Meta integrations. Meta channels (Instagram, Facebook,
// WhatsApp, Threads) keep their existing clients in channels.ts.

import { GoogleMyBusinessProvider } from "./google-my-business"
import type { IntegrationProvider } from "./integration-types"
import { LinkedInProvider } from "./linkedin"

export { GoogleMyBusinessProvider } from "./google-my-business"
export { LinkedInProvider } from "./linkedin"
export * from "./integration-types"

export type RegisteredIntegration = IntegrationProvider<never, never>

const normalize = (value: string) => value.trim().toLowerCase()

export class IntegrationRegistry {
  private readonly providers = new Map<string, RegisteredIntegration>()
  private readonly aliases = new Map<string, string>()

  register<T extends RegisteredIntegration>(provider: T): T {
    const id = normalize(provider.id)
    if (!id) throw new Error("integration provider id is required")
    if (this.providers.has(id) || this.aliases.has(id)) throw new Error(`integration already registered: ${id}`)
    const names = (provider.aliases ?? []).map(normalize).filter((name) => name && name !== id)
    for (const name of names) {
      if (this.providers.has(name) || this.aliases.has(name)) throw new Error(`integration alias already registered: ${name}`)
    }
    this.providers.set(id, provider)
    for (const name of new Set(names)) this.aliases.set(name, id)
    return provider
  }

  unregister(idOrAlias: string): boolean {
    const id = this.resolve(idOrAlias)
    if (!id) return false
    this.providers.delete(id)
    for (const [alias, target] of this.aliases) {
      if (target === id) this.aliases.delete(alias)
    }
    return true
  }

  get<T extends RegisteredIntegration = RegisteredIntegration>(idOrAlias: string): T | undefined {
    const id = this.resolve(idOrAlias)
    return id ? (this.providers.get(id) as T | undefined) : undefined
  }

  require<T extends RegisteredIntegration = RegisteredIntegration>(idOrAlias: string): T {
    const provider = this.get<T>(idOrAlias)
    if (!provider) throw new Error(`integration not registered: ${idOrAlias}`)
    return provider
  }

  has(idOrAlias: string): boolean {
    return this.resolve(idOrAlias) !== undefined
  }

  ids(): string[] {
    return [...this.providers.keys()]
  }

  list(): RegisteredIntegration[] {
    return [...this.providers.values()]
  }

  private resolve(idOrAlias: string): string | undefined {
    const key = normalize(idOrAlias)
    if (!key) return undefined
    if (this.providers.has(key)) return key
    return this.aliases.get(key)
  }
}

export function createIntegrationRegistry(): IntegrationRegistry {
  const registry = new IntegrationRegistry()
  registry.register(new LinkedInProvider())
  registry.register(new GoogleMyBusinessProvider())
  return registry
}

export const integrationRegistry = createIntegrationRegistry()

export default integrationRegistry
