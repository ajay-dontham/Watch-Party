// Every URL of the app in one place, so links and routes cannot drift apart.

export const PATHS = {
  home: '/',
  login: '/login',
  register: '/register',
  guest: '/guest',
  createRoom: '/rooms/new',
  joinRoom: '/join',
  room: '/rooms/:code',
}

export function roomPath(code) {
  return PATHS.room.replace(':code', code)
}

/** Sections of the home page that the navigation links to. */
export const HOME_SECTIONS = {
  features: 'features',
  howItWorks: 'how-it-works',
}

export function homeSectionPath(sectionId) {
  return { pathname: PATHS.home, hash: `#${sectionId}` }
}
