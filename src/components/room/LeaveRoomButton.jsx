import { LogOut } from 'lucide-react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'

/**
 * Leaves the room. A host is asked to confirm first, because the host leaving closes the room
 * for everyone; a participant just leaves. `party` names the room in the host's words
 * ("End watch party", "End music party").
 */
export function LeaveRoomButton({ isHost, onLeave, pending, party = 'watch party' }) {
  if (!isHost) {
    return (
      <Button variant="outline" size="lg" className="w-full" onClick={onLeave} disabled={pending}>
        <LogOut aria-hidden />
        {pending ? 'Leaving…' : 'Leave room'}
      </Button>
    )
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="destructive" size="lg" className="w-full" disabled={pending}>
          <LogOut aria-hidden />
          {pending ? 'Closing…' : `End ${party}`}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>End the {party} for everyone?</AlertDialogTitle>
          <AlertDialogDescription>
            You are the host. When you leave, the room closes and everyone in it is removed.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Stay</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onLeave}>
            End {party}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
