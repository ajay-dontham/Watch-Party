import { Link } from 'react-router'
import { usePageTitle } from '@/hooks/usePageTitle'

/**
 * A centered card for a short form: title, explanation, the form, and links below it.
 * The title also names the browser tab.
 */
export function FormCard({ title, description, children, footer }) {
  usePageTitle(title)

  return (
    <div className="relative mx-auto w-full max-w-md px-4 py-12 sm:px-6 sm:py-20">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 mx-auto h-64 max-w-lg rounded-full bg-primary/15 blur-3xl"
      />

      <div className="relative rounded-2xl border bg-card p-6 shadow-2xl shadow-black/40 sm:p-8">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-2 text-muted-foreground">{description}</p>}
        <div className="mt-6">{children}</div>
      </div>

      {footer && (
        <div className="relative mt-6 space-y-2 text-center text-sm text-muted-foreground">
          {footer}
        </div>
      )}
    </div>
  )
}

/** A text link for the lines under a FormCard. */
export function CardLink(props) {
  return (
    <Link
      className="rounded-sm font-medium text-brand underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
      {...props}
    />
  )
}
