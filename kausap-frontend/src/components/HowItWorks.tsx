import { useNavigate } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { STEPS } from "../data/content";
import { Reveal } from "./ui/Reveal";

export function HowItWorks() {
  const navigate = useNavigate();
  return (
    <section id="how-it-works" className="section">
      <div className="container">
        <Reveal className="section-head">
          <h2 className="section-title">Get started in three steps</h2>
        </Reveal>

        <div className="how-it-works-grid">
          <div className="steps">
            {STEPS.map((s) => (
              <Reveal as="div" className="step" key={s.n}>
                <span className="step-n">{s.n}</span>
                <div>
                  <h3>{s.title}</h3>
                  <p>{s.copy}</p>
                </div>
              </Reveal>
            ))}
          </div>

          <Reveal className="how-it-works-preview">
            <div className="how-it-works-image-wrap">
              <img
                src="/how-it-works.jpg"
                alt="How Kausap Works"
                className="how-it-works-img"
                loading="lazy"
                decoding="async"
              />
            </div>
          </Reveal>
        </div>

        <Reveal className="how-it-works-action">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate({ to: "/auth", search: { mode: "signup" } })}
          >
            Get started <ArrowRight size={16} />
          </button>
        </Reveal>
      </div>
    </section>
  );
}
