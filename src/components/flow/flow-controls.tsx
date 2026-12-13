import { useMemo } from "react"
import { Controls } from "@xyflow/react"
import { useT } from "@/components/i18n"

/** Both canvases use the same zoom controls and keyboard labels. */
export function useFlowControlLabels() {
  const f = useT().t.flow
  return useMemo(() => ({
    "controls.ariaLabel": f.viewControls,
    "controls.zoomIn.ariaLabel": f.zoomIn,
    "controls.zoomOut.ariaLabel": f.zoomOut,
    "controls.fitView.ariaLabel": f.fitView,
    "minimap.ariaLabel": f.minimap,
  }), [f])
}

export function FlowControls() {
  return (
    <Controls
      showInteractive={false}
      orientation="horizontal"
      className="rounded-lg [&_button]:size-9! [&_button]:focus-visible:z-10 max-sm:[&_button]:size-11!"
    />
  )
}
