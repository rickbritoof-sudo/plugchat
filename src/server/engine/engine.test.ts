// Behavior suite for the automation engine, written from docs/plugchat/ENGINE-SPEC.md.
//
// The tests drive the engine only through its public surface — the webhook queue, the graph
// and the database — and check what a person would notice: the messages that leave, the state
// of the run, what is stored about the contact and which milestone events were recorded.

import { randomBytes } from "node:crypto"
import { beforeEach, describe, expect, it } from "vitest"
import { openDb, type Db } from "../db"
import { encrypt } from "../crypto"
import { IgError, type IgMessage, type IgRecipient, type InstagramClient } from "../instagram"
import { matchesKeyword } from "@/lib/keywords"
import { commentToDmGraph, payloadFor, type Graph } from "./graph"
import { ingest, toIngestItems } from "./ingest"
import { expireStaleRuns, processPending, resumeDueRuns, type EngineDeps } from "./engine"

const ENC_KEY = randomBytes(32).toString("base64")
const BRAND_ID = "17841400000000001"
const UNKNOWN_RUN = "00000000-0000-0000-0000-000000000000"

type SentMessage = { recipient: IgRecipient; message: IgMessage }

/** A Meta client that records everything and can fail on demand, in order. */
function metaMock(state: { follows: () => boolean }) {
  const sent: SentMessage[] = []
  const pendingErrors: Error[] = []
  const publicReplies: { commentId: string; text: string }[] = []
  let counter = 0

  const ig: InstagramClient = {
    async sendMessage(_token, _igUserId, recipient, message) {
      const failure = pendingErrors.shift()
      if (failure) throw failure
      sent.push({ recipient, message })
      return { message_id: `mid-${++counter}` }
    },
    async replyToComment(_token, commentId, text) {
      publicReplies.push({ commentId, text })
      return { id: `pub-${publicReplies.length}` }
    },
    async getProfile() {
      return { username: "lead", name: "Lead", is_user_follow_business: state.follows() }
    },
    async getMedia(_token, id) {
      return { id, timestamp: new Date().toISOString() }
    },
    async listMedia() {
      return { data: [] }
    },
    async getMe() {
      return { user_id: BRAND_ID, username: "brand" }
    },
    async subscribe() {},
    async refreshToken() {
      return { access_token: "renewed", expires_in: 5_000_000 }
    },
  }

  return { ig, sent, pendingErrors, publicReplies }
}

/** The classic comment → DM → follow check → link flow. */
function classicFlow(maxFollowAsks?: number): Graph {
  return commentToDmGraph({
    opening: "Quer o link?",
    openingButton: "Quero",
    followPrompt: "Me segue primeiro",
    followedButton: "Já sigo",
    linkText: "Aqui está",
    links: [{ title: "Abrir", url: "https://example.com/guia" }],
    maxFollowAsks,
  })
}

const commentHook = (id: string, text: string, from = "u1", media = "media1") => ({
  object: "instagram",
  entry: [
    {
      id: BRAND_ID,
      time: 1,
      changes: [{ field: "comments", value: { id, text, from: { id: from, username: "lead" }, media: { id: media } } }],
    },
  ],
})

const tapHook = (from: string, payload: string, mid: string) => ({
  object: "instagram",
  entry: [
    {
      id: BRAND_ID,
      time: 1,
      messaging: [{ sender: { id: from }, recipient: { id: BRAND_ID }, timestamp: 1, postback: { mid, payload, title: "x" } }],
    },
  ],
})

const textOf = (message: IgMessage) => ("attachment" in message ? message.attachment.payload.text : message.text)

function postbackOf(message: IgMessage, index = 0): string {
  if (!("attachment" in message)) throw new Error("expected a button template")
  const button = message.attachment.payload.buttons.filter((candidate) => candidate.type === "postback")[index]
  if (!button || button.type !== "postback") throw new Error("expected a postback button")
  return button.payload
}

type TriggerOptions = {
  scope?: "any" | "specific" | "next"
  mediaIds?: string[]
  mediaId?: string | null
  words?: string[]
  exclude?: string[]
  active?: boolean
  publicReplies?: string[]
}

describe("engine", () => {
  let db: Db
  let clock: Date
  let followsAnswer: boolean
  let meta: ReturnType<typeof metaMock>
  let deps: EngineDeps

  beforeEach(async () => {
    db = await openDb({ pgliteDir: "memory://", url: "" })
    clock = new Date()
    followsAnswer = true
    meta = metaMock({ follows: () => followsAnswer })
    deps = { db, ig: meta.ig, encKey: ENC_KEY, now: () => clock }
  })

  /** A user with one connected Instagram account. */
  async function connectedAccount(): Promise<string> {
    const [user] = await db.query<{ id: string }>(`insert into users (email, password_hash) values ('owner@x.com', 'x') returning id`)
    const [account] = await db.query<{ id: string }>(
      `insert into ig_accounts (user_id, ig_user_id, username, access_token_enc, token_expires_at)
       values ($1, $2, 'brand', $3, now() + interval '50 days') returning id`,
      [user.id, BRAND_ID, encrypt("test-token", ENC_KEY)],
    )
    return account.id
  }

  /** Publishes a graph and one comment trigger for it. Returns the automation id. */
  async function publish(
    accountId: string,
    graph: Graph,
    options: TriggerOptions & { name?: string; status?: "live" | "draft" | "stopped" } = {},
  ): Promise<string> {
    const [automation] = await db.query<{ id: string }>(
      `insert into automations (ig_account_id, name, status) values ($1, $2, $3) returning id`,
      [accountId, options.name ?? "Flow", options.status ?? "live"],
    )
    const [version] = await db.query<{ id: string }>(
      `insert into automation_versions (automation_id, version, graph) values ($1, 1, $2) returning id`,
      [automation.id, JSON.stringify(graph)],
    )
    await db.query(`update automations set live_version_id = $2 where id = $1`, [automation.id, version.id])

    const words = options.words ?? ["link"]
    await db.query(
      `insert into triggers (automation_id, ig_account_id, type, post_scope, media_id, media_ids,
         keywords_include, keywords_exclude, match, is_active, public_replies, armed_at)
       values ($1, $2, 'comment', $3, $4, $5, $6, $7, $8, $9, $10, now() - interval '1 day')`,
      [
        automation.id,
        accountId,
        options.scope ?? "any",
        options.mediaId ?? null,
        options.scope === "specific" ? (options.mediaIds ?? []) : [],
        words,
        options.exclude ?? [],
        words.length ? "contains" : "any",
        options.active ?? true,
        options.publicReplies ?? [],
      ],
    )
    return automation.id
  }

  /** Delivers a webhook body and drains the queue. */
  async function deliver(body: unknown): Promise<void> {
    await ingest(db, toIngestItems(body))
    await processPending(deps)
  }

  async function runRow() {
    const [run] = await db.query<{ status: string; current_node: string; waiting_for: string | null; attempts: number }>(
      `select status, current_node, waiting_for, attempts from flow_runs order by started_at desc limit 1`,
    )
    return run
  }

  describe("a comment becomes a private reply", () => {
    it("answers under the comment and leaves the run waiting for the button", async () => {
      const accountId = await connectedAccount()
      await publish(accountId, classicFlow())

      await deliver(commentHook("comment-1", "quero o LINK"))

      expect(meta.sent).toHaveLength(1)
      expect(meta.sent[0].recipient).toEqual({ comment_id: "comment-1" })
      expect(textOf(meta.sent[0].message)).toBe("Quer o link?")

      const [event] = await db.query<{ status: string; private_reply_mid: string }>(`select status, private_reply_mid from comment_events`)
      expect(event).toMatchObject({ status: "replied", private_reply_mid: "mid-1" })
      expect(await runRow()).toMatchObject({ status: "waiting", current_node: "open", waiting_for: "button" })
    })

    it("records every node the person enters, without duplicates", async () => {
      const accountId = await connectedAccount()
      await publish(accountId, classicFlow())

      await deliver(commentHook("comment-1", "link"))
      await deliver(tapHook("u1", postbackOf(meta.sent[0].message), "tap-1"))

      const steps = await db.query<{ node_id: string }>(`select node_id from flow_run_steps order by id`)
      expect(steps.length).toBeGreaterThanOrEqual(2)
      expect(steps[0].node_id).toBe("open")
      expect(new Set(steps.map((step) => step.node_id)).size).toBe(steps.length)
    })

    it("with the automation switch off nothing fires, and the saved flow fires when it is back on", async () => {
      const accountId = await connectedAccount()
      await publish(accountId, classicFlow())
      await db.query(`insert into account_switches (ig_account_id, module, enabled) values ($1, 'automation', false)`, [accountId])

      await deliver(commentHook("comment-1", "link"))
      expect(meta.sent).toHaveLength(0)
      expect((await db.query<{ status: string }>(`select status from comment_events`))[0].status).toBe("ignored")
      expect(await db.query(`select 1 from automations where status = 'live'`)).toHaveLength(1)

      await db.query(`update account_switches set enabled = true where ig_account_id = $1`, [accountId])
      await deliver(commentHook("comment-2", "link"))
      expect(meta.sent).toHaveLength(1)
    })

    it("with the automation switch off a tap does not move a waiting run", async () => {
      const accountId = await connectedAccount()
      await publish(accountId, classicFlow())
      await deliver(commentHook("comment-1", "link"))

      await db.query(`insert into account_switches (ig_account_id, module, enabled) values ($1, 'automation', false)`, [accountId])
      await deliver(tapHook("u1", postbackOf(meta.sent[0].message), "tap-1"))

      expect(meta.sent).toHaveLength(1)
      expect((await runRow()).status).toBe("waiting")
    })

    it("replies in public once, after the private reply, with one of the variants", async () => {
      const variants = ["Te chamei no direct", "Olha o direct", "Mandei tudo por DM"]
      const accountId = await connectedAccount()
      await publish(accountId, classicFlow(), { publicReplies: variants })

      await deliver(commentHook("comment-1", "link"))
      await deliver(commentHook("comment-1", "link")) // Meta redelivery
      await deliver(commentHook("comment-2", "link de novo")) // same person, same post

      expect(meta.publicReplies).toHaveLength(1)
      expect(meta.publicReplies[0].commentId).toBe("comment-1")
      expect(variants).toContain(meta.publicReplies[0].text)
      const [event] = await db.query<{ public_reply_id: string }>(`select public_reply_id from comment_events where status = 'replied'`)
      expect(event).toMatchObject({ public_reply_id: "pub-1" })
    })

    it("does not reply in public when there are no variants", async () => {
      const accountId = await connectedAccount()
      await publish(accountId, classicFlow())

      await deliver(commentHook("comment-1", "link"))
      expect(meta.publicReplies).toHaveLength(0)
    })

    it("a redelivered webhook is stored and handled once", async () => {
      const accountId = await connectedAccount()
      await publish(accountId, classicFlow())

      await deliver(commentHook("comment-1", "link"))
      await deliver(commentHook("comment-1", "link"))

      expect(meta.sent).toHaveLength(1)
      expect(await db.query(`select 1 from webhook_events`)).toHaveLength(1)
    })
  })

  describe("following the flow", () => {
    it("a tap from a follower ends with the link and a finished run", async () => {
      const accountId = await connectedAccount()
      await publish(accountId, classicFlow())

      await deliver(commentHook("comment-1", "link"))
      await deliver(tapHook("u1", postbackOf(meta.sent[0].message), "tap-1"))

      expect(meta.sent).toHaveLength(2)
      expect(meta.sent[1].recipient).toEqual({ id: "u1" })
      const link = meta.sent[1].message
      expect("attachment" in link && link.attachment.payload.buttons[0]).toMatchObject({
        type: "web_url",
        url: "https://example.com/guia",
      })
      expect((await runRow()).status).toBe("done")

      const [contact] = await db.query<{ opted_in: boolean; follows_business: boolean }>(`select opted_in, follows_business from contacts`)
      expect(contact).toMatchObject({ opted_in: true, follows_business: true })

      const events = await db.query<{ step: string }>(`select step from automation_events order by id`)
      expect(events.map((event) => event.step)).toEqual(["triggered", "dm_sent", "opened", "followed", "link_sent"])
    })

    it("asks three times when the person does not follow, then sends the link anyway", async () => {
      const accountId = await connectedAccount()
      await publish(accountId, classicFlow())
      followsAnswer = false

      await deliver(commentHook("comment-1", "link"))
      await deliver(tapHook("u1", postbackOf(meta.sent[0].message), "tap-1"))
      expect(textOf(meta.sent[1].message)).toBe("Me segue primeiro")
      const ask = meta.sent[1].message
      expect("attachment" in ask && ask.attachment.payload.buttons[0]).toMatchObject({
        type: "web_url",
        url: "https://www.instagram.com/brand",
      })

      await deliver(tapHook("u1", postbackOf(meta.sent[1].message), "tap-2"))
      await deliver(tapHook("u1", postbackOf(meta.sent[2].message), "tap-3"))
      await deliver(tapHook("u1", postbackOf(meta.sent[3].message), "tap-4"))

      expect(meta.sent.map((sent) => textOf(sent.message))).toEqual([
        "Quer o link?",
        "Me segue primeiro",
        "Me segue primeiro",
        "Me segue primeiro",
        "Aqui está",
      ])
      expect((await runRow()).status).toBe("done")
    })

    it("without a limit the link only goes out once the person follows", async () => {
      const accountId = await connectedAccount()
      await publish(accountId, classicFlow(0))
      followsAnswer = false

      await deliver(commentHook("comment-1", "link"))
      await deliver(tapHook("u1", postbackOf(meta.sent[0].message), "tap-1"))
      for (let attempt = 1; attempt <= 6; attempt++) {
        await deliver(tapHook("u1", postbackOf(meta.sent[attempt].message), `tap-${attempt + 1}`))
      }
      expect(meta.sent.map((sent) => textOf(sent.message)).filter((text) => text === "Aqui está")).toHaveLength(0)
      expect(meta.sent).toHaveLength(8)
      expect(await runRow()).toMatchObject({ status: "waiting", current_node: "ask" })

      followsAnswer = true
      await deliver(tapHook("u1", postbackOf(meta.sent[7].message), "tap-9"))
      expect(textOf(meta.sent[8].message)).toBe("Aqui está")
      expect((await runRow()).status).toBe("done")
    })

    it("following on the second attempt is enough", async () => {
      const accountId = await connectedAccount()
      await publish(accountId, classicFlow())
      followsAnswer = false

      await deliver(commentHook("comment-1", "link"))
      await deliver(tapHook("u1", postbackOf(meta.sent[0].message), "tap-1"))
      followsAnswer = true
      await deliver(tapHook("u1", postbackOf(meta.sent[1].message), "tap-2"))

      expect(meta.sent.map((sent) => textOf(sent.message))).toEqual(["Quer o link?", "Me segue primeiro", "Aqui está"])
    })

    it("a handoff step gives the conversation to a person after sending", async () => {
      const accountId = await connectedAccount()
      const graph: Graph = {
        start: "open",
        nodes: [
          {
            id: "open",
            type: "send_message",
            private_reply: true,
            text: "Quer falar com alguém?",
            buttons: [{ id: "team", type: "postback", title: "Quero", next: "handover" }],
          },
          { id: "handover", type: "send_message", text: "Uma pessoa vai te atender", handoff: true },
        ],
      }
      await publish(accountId, graph)

      await deliver(commentHook("comment-1", "link"))
      await deliver(tapHook("u1", postbackOf(meta.sent[0].message), "tap-1"))

      const [contact] = await db.query<{ ai_mode: string; ai_handoff_reason: string; inbox_status: string }>(
        `select ai_mode, ai_handoff_reason, inbox_status from contacts`,
      )

      expect(contact).toMatchObject({ ai_mode: "human", ai_handoff_reason: "button", inbox_status: "open" })
    })
  })

  describe("who gets the comment", () => {
    it("ignores the brand's own comments, comments without the keyword, blocked words and partial words", async () => {
      const accountId = await connectedAccount()
      await publish(accountId, classicFlow(), { exclude: ["preço"] })

      await deliver(commentHook("c1", "link", BRAND_ID))
      await deliver(commentHook("c2", "amei"))
      await deliver(commentHook("c3", "link, mas qual o preço?"))
      await deliver(commentHook("c4", "linkedin"))

      expect(meta.sent).toHaveLength(0)
      const events = await db.query<{ status: string }>(`select status from comment_events`)
      expect(events.map((event) => event.status)).toEqual(["ignored", "ignored", "ignored"])
    })

    it("one person commenting twice on the same post gets a single DM", async () => {
      const accountId = await connectedAccount()
      await publish(accountId, classicFlow())

      await deliver(commentHook("c1", "link"))
      await deliver(commentHook("c2", "link outra vez"))

      expect(meta.sent).toHaveLength(1)
      const events = await db.query<{ status: string }>(`select status from comment_events order by created_at, id`)
      expect(events.map((event) => event.status)).toEqual(["replied", "ignored"])
    })

    it("a tap from someone else, or the same tap twice, does not move the run", async () => {
      const accountId = await connectedAccount()
      await publish(accountId, classicFlow())

      await deliver(commentHook("c1", "link"))
      const payload = postbackOf(meta.sent[0].message)

      await deliver(tapHook("other-person", payload, "tap-1"))
      expect(meta.sent).toHaveLength(1)

      await deliver(tapHook("u1", payload, "tap-2"))
      await deliver(tapHook("u1", payload, "tap-3"))
      expect(meta.sent).toHaveLength(2)
    })

    it("a draft automation never answers a comment", async () => {
      const accountId = await connectedAccount()
      await publish(accountId, classicFlow(), { status: "draft" })

      await deliver(commentHook("c1", "link"))
      expect(meta.sent).toHaveLength(0)
    })

    it("the keyword works on the chosen posts and no others", async () => {
      const accountId = await connectedAccount()
      await publish(accountId, classicFlow(), { scope: "specific", mediaIds: ["reel-a", "reel-b"] })

      await deliver(commentHook("c1", "link", "u1", "reel-b"))
      await deliver(commentHook("c2", "link", "u2", "reel-a"))
      await deliver(commentHook("c3", "link", "u3", "other-post"))

      expect(meta.sent.map((sent) => sent.recipient)).toEqual([{ comment_id: "c1" }, { comment_id: "c2" }])
    })

    it("on any post, each different post may send one DM", async () => {
      const accountId = await connectedAccount()
      await publish(accountId, classicFlow())

      await deliver(commentHook("c1", "link", "u1", "post-1"))
      await deliver(commentHook("c2", "Link", "u1", "post-2"))
      await deliver(commentHook("c3", "LINK", "u1", "post-2"))

      expect(meta.sent.map((sent) => sent.recipient)).toEqual([{ comment_id: "c1" }, { comment_id: "c2" }])
    })
  })

  describe("windows", () => {
    it("outside 24 hours of the last message nothing is sent and the run expires", async () => {
      const accountId = await connectedAccount()
      await publish(accountId, classicFlow())
      followsAnswer = false

      await deliver(commentHook("c1", "link"))
      clock = new Date(Date.now() + 25 * 3600_000)
      await deliver(tapHook("u1", postbackOf(meta.sent[0].message), "tap-1"))

      expect(meta.sent).toHaveLength(1)
      expect((await runRow()).status).toBe("expired")
    })

    it("a private reply after 7 days of the comment expires instead of being sent", async () => {
      const accountId = await connectedAccount()
      await publish(accountId, classicFlow())

      await ingest(db, toIngestItems(commentHook("c1", "link")))
      clock = new Date(Date.now() + 8 * 24 * 3600_000)
      await processPending(deps)

      expect(meta.sent).toHaveLength(0)
      expect((await runRow()).status).toBe("expired")
    })
  })

  describe("transient failures", () => {
    it("a Meta rate limit postpones the send, keeps the person and resumes at the same point", async () => {
      const accountId = await connectedAccount()
      await publish(accountId, classicFlow())
      meta.pendingErrors.push(new IgError("Calls to this api have exceeded the rate limit.", 400, 613))

      await deliver(commentHook("c1", "link"))
      expect(meta.sent).toHaveLength(0)
      expect(await runRow()).toMatchObject({ status: "waiting", waiting_for: "time", attempts: 1 })
      expect((await db.query<{ status: string }>(`select status from comment_events`))[0].status).toBe("matched")

      expect(await resumeDueRuns(deps)).toBe(0)

      clock = new Date(clock.getTime() + 2 * 60_000)
      expect(await resumeDueRuns(deps)).toBe(1)
      expect(meta.sent).toHaveLength(1)
      expect(textOf(meta.sent[0].message)).toBe("Quer o link?")
      expect(await runRow()).toMatchObject({ status: "waiting", current_node: "open", waiting_for: "button", attempts: 0 })

      await deliver(tapHook("u1", postbackOf(meta.sent[0].message), "tap-1"))
      expect(textOf(meta.sent[1].message)).toBe("Aqui está")
    })

    it("the public reply waits for the DM that had been postponed", async () => {
      const accountId = await connectedAccount()
      await publish(accountId, classicFlow(), { publicReplies: ["Te chamei no direct"] })
      meta.pendingErrors.push(new IgError("rate limit", 400, 613))

      await deliver(commentHook("c1", "link"))
      expect(meta.publicReplies).toHaveLength(0)

      clock = new Date(clock.getTime() + 2 * 60_000)
      await resumeDueRuns(deps)
      expect(meta.publicReplies).toHaveLength(1)
      expect(meta.publicReplies[0].commentId).toBe("c1")
    })

    it("a definitive error fails the run, marks the comment and expires the token", async () => {
      const accountId = await connectedAccount()
      await publish(accountId, classicFlow())
      meta.pendingErrors.push(new IgError("Invalid OAuth access token", 400, 190))

      await deliver(commentHook("c1", "link"))

      expect((await runRow()).status).toBe("failed")
      expect((await db.query<{ status: string }>(`select status from ig_accounts`))[0].status).toBe("expired")
      expect((await db.query<{ status: string }>(`select status from comment_events`))[0].status).toBe("failed")
    })

    it("a malformed payload breaks nothing", async () => {
      const accountId = await connectedAccount()
      await publish(accountId, classicFlow())

      await deliver(tapHook("u1", "not-a-payload", "tap-1"))
      await deliver(tapHook("u1", payloadFor(UNKNOWN_RUN, "yes"), "tap-2"))

      expect(meta.sent).toHaveLength(0)
      const [failed] = await db.query<{ n: number }>(`select count(*)::int n from webhook_events where status = 'failed'`)
      expect(failed.n).toBe(0)
    })
  })

  describe("scheduled work", () => {
    it("expires a run that waited too long and whose window is closed", async () => {
      const accountId = await connectedAccount()
      await publish(accountId, classicFlow())
      await deliver(commentHook("c1", "link"))

      await db.query(`update flow_runs set started_at = now() - interval '8 days'`)
      await db.query(`update contacts set last_inbound_at = now() - interval '25 hours'`)

      expect(await expireStaleRuns(db)).toBe(1)
      expect((await runRow()).status).toBe("expired")
    })

    it("does not resume work for an account whose automation switch is off", async () => {
      const accountId = await connectedAccount()
      await publish(accountId, classicFlow())
      meta.pendingErrors.push(new IgError("rate limit", 400, 613))
      await deliver(commentHook("c1", "link"))

      await db.query(`insert into account_switches (ig_account_id, module, enabled) values ($1, 'automation', false)`, [accountId])
      clock = new Date(clock.getTime() + 2 * 60_000)

      expect(await resumeDueRuns(deps)).toBe(0)
      expect(meta.sent).toHaveLength(0)
    })
  })

  describe("keyword matching", () => {
    it("ignores case, accents and punctuation but respects whole words", () => {
      expect(matchesKeyword("Passe o LINK!!", "link")).toBe(true)
      expect(matchesKeyword("quero info 🙏", "INFO")).toBe(true)
      expect(matchesKeyword("Guía", "guia")).toBe(true)
      expect(matchesKeyword("linkedin", "link")).toBe(false)
      expect(matchesKeyword("preço do curso", "preco do curso")).toBe(true)
    })
  })
})
