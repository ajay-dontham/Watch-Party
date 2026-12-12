import { AppLayout } from '@/components/layout/AppLayout'
import { HomePage } from '@/pages/HomePage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { RouteErrorPage } from '@/pages/RouteErrorPage'
import { ProtectedRoute, SignedOutRoute } from '@/routes/guards'
import {
  CreateRoomPage,
  GuestPage,
  JoinRoomPage,
  LoginPage,
  MusicRoomPage,
  RegisterPage,
  RoomPage,
} from '@/routes/pages'
import { PATHS } from '@/routes/paths'

/**
 * The route table. Kept separate from the router so tests can mount it in memory.
 * The home page comes with the app; the other pages are downloaded on demand (see pages.js).
 */
export const routes = [
  {
    element: <AppLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      { path: PATHS.home, element: <HomePage /> },

      // Signing in. A guest may open these two to switch to an account.
      {
        element: <SignedOutRoute allowGuests />,
        children: [
          { path: PATHS.login, element: <LoginPage /> },
          { path: PATHS.register, element: <RegisterPage /> },
        ],
      },
      {
        element: <SignedOutRoute />,
        children: [{ path: PATHS.guest, element: <GuestPage /> }],
      },

      // Only for people who are signed in (guest or account)
      {
        element: <ProtectedRoute />,
        children: [
          { path: PATHS.createRoom, element: <CreateRoomPage /> },
          { path: PATHS.joinRoom, element: <JoinRoomPage /> },
          { path: PATHS.room, element: <RoomPage /> },
          { path: PATHS.musicRoom, element: <MusicRoomPage /> },
        ],
      },

      { path: '*', element: <NotFoundPage /> },
    ],
  },
]
