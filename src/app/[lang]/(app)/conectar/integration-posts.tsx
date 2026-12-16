import { ExternalLinkIcon } from "lucide-react"
import { StatusBadge } from "@/components/mc/status-badge"
import { num, timeAgo } from "@/lib/format"
import { fmt, type Locale } from "@/lib/i18n/locale"
import type { IntegrationPostLabels } from "@/lib/i18n/messages/integration-posts"
import type { IntegrationMetrics } from "@/server/integration-types"
import type { IntegrationPostView } from "@/server/integration-publish"

type Labels = IntegrationPostLabels

/** One chip per number the provider actually returned; nulls stay out of the row. */
function metricChips(metrics: IntegrationMetrics, labels: Labels): { label: string; value: number }[] {
  const pairs: [string, number | null][] = [
    [labels.metricsImpressions, metrics.impressions],
    [labels.metricsReach, metrics.reach],
    [labels.metricsLikes, metrics.likes],
    [labels.metricsComments, metrics.comments],
    [labels.metricsShares, metrics.shares],
    [labels.metricsClicks, metrics.clicks],
    [labels.metricsCalls, metrics.calls],
    [labels.metricsRoutes, metrics.directionRequests],
    [labels.metricsMessages, metrics.messages],
  ]
  return pairs.filter((pair): pair is [string, number] => pair[1] !== null).map(([label, value]) => ({ label, value }))
}

/** Numbers of a GMB location (30-day performance) or of one published post. */
export function IntegrationMetricsStrip({
  metrics,
  metricsAt,
  labels,
  locale,
  title,
}: {
  metrics: IntegrationMetrics
  metricsAt: Date | null
  labels: Labels
  locale: Locale
  title?: string
}) {
  const chips = metricChips(metrics, labels)
  if (!chips.length) return null
  return (
    <div className="grid gap-1.5">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        {title && <span className="text-xs font-medium text-muted-foreground">{title}</span>}
        {metricsAt && <span className="text-xs text-muted-foreground">{fmt(labels.metricsUpdated, { when: timeAgo(metricsAt, locale) })}</span>}
      </div>
      <ul className="flex flex-wrap gap-1.5">
        {chips.map((chip) => (
          <li key={chip.label} className="inline-flex items-baseline gap-1.5 rounded-pill border border-border bg-card px-2.5 py-1 text-xs">
            <span className="text-muted-foreground">{chip.label}</span>
            <span className="font-mono font-semibold">{num(chip.value, locale)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** The last few posts of one account, with the numbers the worker read back. */
export function IntegrationPosts({ posts, labels, locale }: { posts: IntegrationPostView[]; labels: Labels; locale: Locale }) {
  if (!posts.length) return <p className="text-xs text-muted-foreground">{labels.noPosts}</p>
  return (
    <div className="grid gap-2">
      <p className="text-xs font-medium text-muted-foreground">{labels.recentTitle}</p>
      <ul className="grid gap-2">
        {posts.map((post) => (
          <li key={post.id} className="grid gap-1.5 rounded-lg border border-border bg-subtle/40 p-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {post.status === "failed" ? (
                <StatusBadge status="error" label={labels.postFailed} />
              ) : (
                <StatusBadge status="live" label={labels.postPublished} />
              )}
              <span>{timeAgo(post.published_at ?? post.created_at, locale)}</span>
              {post.permalink && (
                <a
                  href={post.permalink}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:text-foreground"
                >
                  {labels.openPost}
                  <ExternalLinkIcon className="size-3" aria-hidden />
                </a>
              )}
            </div>
            <p className="text-sm leading-relaxed wrap-anywhere">{post.body}</p>
            {post.status === "failed" && post.error && <p className="text-xs text-destructive wrap-anywhere">{post.error}</p>}
            {post.status === "published" && <IntegrationMetricsStrip metrics={post.metrics} metricsAt={post.metrics_at} labels={labels} locale={locale} />}
          </li>
        ))}
      </ul>
    </div>
  )
}
