import { useState } from "react";
import { useScrolled } from "../hooks/useScrolled";
import { GrainOverlay } from "../components/ui/GrainOverlay";
import { Nav } from "../components/Nav";
import { Hero } from "../components/Hero";
import { PlatformBanner } from "../components/PlatformBanner";
import { FeatureSection } from "../components/FeatureSection";
import { HowItWorks } from "../components/HowItWorks";
import { SkillsSection } from "../components/SkillsSection";
import { FAQSection } from "../components/FAQSection";
import { ClosingCTA } from "../components/ClosingCTA";
import { Footer } from "../components/Footer";
import { ChatWidget } from "../components/ui/ChatWidget";

export function LandingPage() {
  const scrolled = useScrolled(30);
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="kausap-root">
      <GrainOverlay />
      <Nav scrolled={scrolled} menuOpen={menuOpen} setMenuOpen={setMenuOpen} />
      <main>
        <Hero />
        <PlatformBanner />
        <FeatureSection />
        <HowItWorks />
        <SkillsSection />
        <FAQSection />
      </main>

      <div className="cta-footer-wrapper">
        <img
          src="/cta-footer-bg.png"
          alt="CTA Background"
          className="cta-footer-bg-img"
          loading="lazy"
          decoding="async"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
        <div className="cta-footer-content">
          <ClosingCTA />
          <Footer />
        </div>
      </div>

      <ChatWidget />
    </div>
  );
}
