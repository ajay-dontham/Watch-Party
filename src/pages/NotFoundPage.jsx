import { Compass } from 'lucide-react'
import { Link } from 'react-router'
import { MessagePage } from '@/components/common/MessagePage'
import { Button } from '@/components/ui/button'
import { PATHS } from '@/routes/paths'

export function NotFoundPage() {
  return (
    <MessagePage
      Icon={Compass}
      title="We couldn't find that page"
      actions={
        <>
          <Button asChild size="lg">
            <Link to={PATHS.home}>Back to home</Link>
          </Button>
          <Button asChild variant="outline" size="lg">
            <Link to={PATHS.joinRoom}>Join a party</Link>
          </Button>
        </>
      }
    >
      The link may be mistyped, or the page may have moved.
    </MessagePage>
  )
}
