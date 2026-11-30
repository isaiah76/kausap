import { useNavigate } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { Reveal } from "./ui/Reveal";

export function ClosingCTA() {
  const navigate = useNavigate();
  return (
    <section className="cta-section">
      <div className="container">
        <Reveal className="cta-content">
          <h2 className="cta-title">
            Ready to stop leaving customers on read?
          </h2>
          <p className="cta-sub">
            Set up your AI assistant in minutes. Connect your Facebook or
            Instagram Page and start automating conversations today.
          </p>
          <button
            type="button"
            className="btn btn-primary btn-lg"
            onClick={() => navigate({ to: "/auth", search: { mode: "signup" } })}
          >
            Get started <ArrowRight size={18} />
          </button>
        </Reveal>
      </div>
    </section>
  );
}
