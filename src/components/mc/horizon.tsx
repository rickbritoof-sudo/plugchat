import { useId } from "react"
import { cn } from "@/lib/utils"

/** One panorama with a fixed horizon. The flight is an optional, finite entrance. */
export function Horizon({ className, flight = true }: { className?: string; flight?: boolean }) {
  const id = useId()
  return (
    <div className={cn("pc-horizon", className)} aria-hidden="true">
      {flight && (
        <svg className="pc-flight" viewBox="0 0 760 248" fill="none" focusable="false">
          <defs>
            <linearGradient id={id} x1="0" x2=".85" y1=".9" y2=".1">
              <stop stopColor="#698CFF" /><stop offset="1" stopColor="#123DD0" />
            </linearGradient>
            <linearGradient id={id + "-wing"} x1="0" x2=".7" y1="0" y2=".9">
              <stop stopColor="#fff" /><stop offset="1" stopColor="#C5DCFF" />
            </linearGradient>
          </defs>
          <path className="pc-trail" d="M180 191C255 184 279 101 368 100C409 100 427 150 391 151C356 151 358 92 465 74" stroke="#3663D7" strokeWidth="1.8" strokeDasharray="5 7" strokeLinecap="round" />
          <g transform="translate(447 8) rotate(-3 65 55)">
            <g className="pc-plane" strokeLinejoin="round">
              <path d="M2 43 139 13 44 63Z" fill={`url(#${id}-wing)`} stroke="#fff" />
              <path d="M43 63 139 13 66 70 50 102Z" fill="#1439AE"/>
              <path d="M50 102 62 67 96 81Z" fill="#739CFF"/>
              <path d="M59 68 139 13 101 99Z" fill={`url(#${id})`} />
              <path d="M59 68 139 13" stroke="#fff" strokeOpacity=".8" strokeWidth="1.2"/>
            </g>
          </g>
        </svg>
      )}
    </div>
  )
}
