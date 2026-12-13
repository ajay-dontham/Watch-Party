import { Link } from 'react-router'
import { usePageTitle } from '@/hooks/usePageTitle'

/**
 * A centered card for a short form: title, explanation, the form, and links below it.
 * The title also names the browser tab.
 *
 * @param before shown above the card (the room someone is about to join)
 * @param tabs   shown in the card, above the form (the ways to sign in)
 */
export function FormCard({ title, description, children, footer, before, tabs }) {
  usePageTitle(title)

  return (
    <div className="relative mx-auto w-full max-w-lg px-4 py-12 sm:px-6 sm:py-16">
      {before && (
        <div className="mb-7 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-3 motion-safe:duration-500">
          {before}
        </div>
      )}
      <div className="relative rounded-[1.75rem] border bg-card p-6 shadow-[0_40px_100px_-30px] shadow-black sm:p-8 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-500">
        <h1 className="font-display text-3xl leading-none font-extrabold tracking-tight text-balance sm:text-[2.1rem]">
          {title}
        </h1>
        {description && <p className="mt-3 text-muted-foreground">{description}</p>}
        {tabs && <div className="mt-6">{tabs}</div>}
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
