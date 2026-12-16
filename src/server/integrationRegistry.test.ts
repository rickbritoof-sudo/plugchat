import { describe, expect, it } from "vitest"
import { GoogleMyBusinessProvider, LinkedInProvider, IntegrationRegistry, createIntegrationRegistry, integrationRegistry } from "./integrationRegistry"

describe("IntegrationRegistry", () => {
  it("registers LinkedIn and Google My Business by default", () => {
    const registry = createIntegrationRegistry()
    expect(registry.ids()).toEqual(["linkedin", "gmb"])
    expect(registry.get("linkedin")).toBeInstanceOf(LinkedInProvider)
    expect(registry.get("gmb")).toBeInstanceOf(GoogleMyBusinessProvider)
    expect(registry.has("google-my-business")).toBe(true)
    expect(registry.require("google_my_business")).toBe(registry.get("gmb"))
    expect(integrationRegistry.ids()).toEqual(["linkedin", "gmb"])
  })

  it("resolves case-insensitively and rejects duplicate registrations", () => {
    const registry = new IntegrationRegistry()
    registry.register(new LinkedInProvider({ clientId: "a", clientSecret: "b", redirectUri: "https://x/cb" }))
    expect(registry.get("LinkedIn")).toBeInstanceOf(LinkedInProvider)
    expect(() => registry.register(new LinkedInProvider())).toThrow(/already registered/)
    expect(registry.unregister("linkedin")).toBe(true)
    expect(registry.has("linkedin")).toBe(false)
    expect(() => registry.require("linkedin")).toThrow(/not registered/)
  })
})
