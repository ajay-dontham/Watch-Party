import { ExperienceCards } from '@/pages/home/ExperienceCards'
import { HeroSection } from '@/pages/home/HeroSection'
import { HowItWorksSection } from '@/pages/home/HowItWorksSection'

export function HomePage() {
  return (
    <>
      <HeroSection />
      <ExperienceCards />
      <HowItWorksSection />
    </>
  )
}
