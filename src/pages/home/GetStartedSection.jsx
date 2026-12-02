import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { PATHS } from '@/routes/paths'

export function GetStartedSection() {
  return (
    <section
      aria-labelledby="get-started-heading"
      className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24"
    >
      <div className="relative overflow-hidden rounded-3xl border bg-linear-to-br from-primary/25 via-card to-card px-6 py-12 text-center sm:px-12 sm:py-16">
        <h2
          id="get-started-heading"
          className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl"
        >
          Ready when your friends are
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-lg text-muted-foreground">
          Start a room in a few seconds. No downloads, and no account required.
        </p>

        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Button asChild className="h-12 px-6 text-base">
            <Link to={PATHS.createRoom}>Start a watch party</Link>
          </Button>
          <Button asChild variant="outline" className="h-12 px-6 text-base">
            <Link to={PATHS.guest}>Continue as a guest</Link>
          </Button>
        </div>
      </div>
    </section>
  )
}
