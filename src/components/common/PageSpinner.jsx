import { LoaderCircle } from 'lucide-react'

/** Fills the page while something that decides what to show is still loading. */
export function PageSpinner({ label }) {
  return (
    <div role="status" className="flex flex-col items-center justify-center gap-3 py-32">
      <LoaderCircle className="size-8 animate-spin text-brand" aria-hidden />
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  )
}
