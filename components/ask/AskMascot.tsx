/**
 * Ask PayAI's mascot: the PayAI mark itself, drawn as a framed block that
 * builds in when the chat opens. The disc drops in, its hard shadow settles
 * under it, and the notch's slice lifts out of the cut. The slice gives a
 * small nudge every few seconds, an invitation to ask, and seats itself
 * back in the cut once there is something in the composer (`.ask-typing`
 * on any ancestor). Shapes are the PayAI logo's own notch geometry, moved
 * onto a 40-unit field so the lifted slice and the offset have room.
 * The animation lives in globals.css and stops under reduced motion.
 */
const DISC = "M24.65 10.03 L20 20 L29.97 15.35 A11 11 0 1 1 24.65 10.03 Z";
const SLICE = "M20 20 L24.65 10.03 A11 11 0 0 1 29.97 15.35 Z";

export function AskMascot({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" role="img" aria-label="PayAI" className={`ask-mz overflow-visible ${className}`}>
      <g className="ask-mz-shadow">
        <path d={DISC} fill="hsl(var(--edge))" />
      </g>
      <g className="ask-mz-disc">
        <path d={DISC} fill="hsl(var(--offset))" stroke="hsl(var(--edge))" strokeWidth={0.6} strokeLinejoin="miter" />
      </g>
      <g className="ask-mz-slice">
        <path d={SLICE} fill="hsl(var(--edge))" transform="translate(1.2 1.2)" />
        <path d={SLICE} fill="hsl(var(--offset))" stroke="hsl(var(--edge))" strokeWidth={0.6} strokeLinejoin="miter" />
      </g>
    </svg>
  );
}
