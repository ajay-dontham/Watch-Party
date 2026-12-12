import { lazyPage } from '@/routes/lazyPage'

/*
 * The pages that are not needed to show the home page. Each is downloaded when someone goes
 * there, so a first visit does not wait for the room (video players, chat, live connection) or
 * for the forms before it shows anything.
 */

export const LoginPage = lazyPage(() => import('@/pages/LoginPage'), 'LoginPage')
export const RegisterPage = lazyPage(() => import('@/pages/RegisterPage'), 'RegisterPage')
export const GuestPage = lazyPage(() => import('@/pages/GuestPage'), 'GuestPage')
export const CreateRoomPage = lazyPage(() => import('@/pages/CreateRoomPage'), 'CreateRoomPage')
export const JoinRoomPage = lazyPage(() => import('@/pages/JoinRoomPage'), 'JoinRoomPage')
export const RoomPage = lazyPage(() => import('@/pages/RoomPage'), 'RoomPage')
export const MusicRoomPage = lazyPage(() => import('@/pages/MusicRoomPage'), 'MusicRoomPage')

const PAGES = [
  LoginPage,
  RegisterPage,
  GuestPage,
  CreateRoomPage,
  JoinRoomPage,
  RoomPage,
  MusicRoomPage,
]

/**
 * Downloads every page now. The app calls this once the first page is on screen and the browser
 * has nothing better to do, so that going anywhere afterwards is immediate. A page that fails
 * to download here is simply tried again when someone goes to it.
 */
export function preloadPages() {
  return Promise.allSettled(PAGES.map((page) => page.preload()))
}
