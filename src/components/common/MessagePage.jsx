import { usePageTitle } from '@/hooks/usePageTitle'

/**
 * A centered message that fills the page: an icon, a title, a short explanation and actions.
 * Used for "not found", errors and other dead ends. The title also names the browser tab.
 */
export function MessagePage({ Icon, title, children, actions }) {
  usePageTitle(title)

  return (
    <section className="mx-auto flex max-w-xl flex-col items-center px-4 py-24 text-center sm:px-6 sm:py-32">
      {Icon && (
        <span className="flex size-14 items-center justify-center rounded-2xl bg-primary/15">
          <Icon className="size-7 text-brand" aria-hidden />
        </span>
      )}
      <h1 className="mt-6 text-3xl font-semibold tracking-tight text-balance">{title}</h1>
      <div className="mt-3 text-lg text-pretty text-muted-foreground">{children}</div>
      {actions && <div className="mt-8 flex flex-wrap justify-center gap-3">{actions}</div>}
    </section>
  )
}
