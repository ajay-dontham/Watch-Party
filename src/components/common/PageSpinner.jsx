import { Equalizer } from '@/components/experience/ExperienceArt'

/**
 * Fills the page while something that decides what to show is still loading: an equalizer
 * keeping time over a soft glow. It appears after a moment, so a quick load does not flash it;
 * for people who ask for reduced motion it stands still, and the words say what is happening.
 */
export function PageSpinner({ label }) {
  return (
    <div
      role="status"
      className="flex flex-col items-center justify-center gap-4 py-32 motion-safe:animate-in motion-safe:fade-in motion-safe:delay-150 motion-safe:duration-500 motion-safe:fill-mode-both"
    >
      <span aria-hidden className="relative flex size-16 items-center justify-center">
        <span className="absolute inset-1 rounded-full bg-primary/25 blur-lg motion-safe:animate-glow-pulse" />
        <Equalizer bars={4} className="relative h-8" />
      </span>
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  )
}
