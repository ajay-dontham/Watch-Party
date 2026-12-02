import { usePageTitle } from '@/hooks/usePageTitle'

/** Names the browser tab after what is on screen, for as long as this is rendered. */
export function PageTitle({ children }) {
  usePageTitle(children)
  return null
}
