import { useNavigate } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { SplitReveal } from "./ui/SplitReveal";
import { MagneticButton } from "./ui/MagneticButton";
import { MessengerMockup } from "./ui/MessengerMockup";
import Aurora from "./ui/Aurora";

export function Hero() {
  const navigate = useNavigate();

  return (
    <section id="top" className="hero">
      <div className="hero-aurora" aria-hidden="true">
        <Aurora
          colorStops={["#67f9ff", "#B497CF", "#5227FF"]}
          amplitude={1.0}
          blend={0.5}
          speed={0.5}
        />
      </div>

      <div className="container hero-grid">
        <div className="hero-copy">
          <h1 className="hero-title">
            <SplitReveal text="The AI chatbot" />
            <SplitReveal text="for your business" delay={140} />
          </h1>
          <p className="hero-sub">
            Automate customer support, answer product questions, and close sales
            on Facebook, Messenger & Instagram 24/7.
          </p>
          <div className="hero-actions">
            <MagneticButton
              onClick={() => navigate({ to: "/auth", search: { mode: "signup" } })}
              className="btn btn-primary"
            >
              Try for free <ArrowRight size={16} />
            </MagneticButton>
          </div>
        </div>
      </div>

      <div className="hero-preview">
        <div className="hero-preview-frame">
          <MessengerMockup />
        </div>
      </div>
    </section>
  );
}
