import { FeaturesSection } from '@/pages/home/FeaturesSection'
import { GetStartedSection } from '@/pages/home/GetStartedSection'
import { HeroSection } from '@/pages/home/HeroSection'
import { HowItWorksSection } from '@/pages/home/HowItWorksSection'

export function HomePage() {
  return (
    <>
      <HeroSection />
      <FeaturesSection />
      <HowItWorksSection />
      <GetStartedSection />
    </>
  )
}
