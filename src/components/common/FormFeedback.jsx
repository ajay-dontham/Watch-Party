import { CircleAlert, LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** A problem with the whole form (wrong password, server unreachable...), announced to screen readers. */
export function FormError({ children }) {
  if (!children) {
    return null
  }
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
    >
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>{children}</div>
    </div>
  )
}

/** The form's main button. Shows progress and cannot be pressed twice while a request is running. */
export function SubmitButton({ pending, pendingLabel, children, ...props }) {
  return (
    <Button type="submit" className="h-11 w-full text-base" disabled={pending} {...props}>
      {pending && <LoaderCircle className="animate-spin" aria-hidden />}
      {pending ? pendingLabel : children}
    </Button>
  )
}
