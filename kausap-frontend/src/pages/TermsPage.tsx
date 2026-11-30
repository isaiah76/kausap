import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { GrainOverlay } from "../components/ui/GrainOverlay";
import { LogoMark } from "../components/ui/LogoMark";

export function TermsPage() {
  return (
    <div className="kausap-root">
      <GrainOverlay />
      <div className="legal-page">
        <div className="container">
          <header className="legal-header">
            <Link to="/" className="auth-back-btn">
              <ArrowLeft size={16} /> Back to home
            </Link>
            <Link to="/" className="nav-logo">
              <LogoMark />
              <span>Kausap</span>
            </Link>
          </header>

          <main className="legal-body">
            <span className="legal-tag">Legal</span>
            <h1 className="legal-title">Terms of Service</h1>

            <section className="legal-section">
              <h2>1. Agreement to Terms</h2>
              <p>
                By creating an account or accessing Kausap, you agree to comply
                with these Terms of Service and all applicable Meta Platform
                policies. If you disagree, do not use the service.
              </p>
            </section>

            <section className="legal-section">
              <h2>2. Description of Service</h2>
              <p>
                Kausap provides a SaaS automation tool allowing businesses to
                connect their Facebook and Instagram Pages to AI agents for
                automated inquiry handling, live chat inbox monitoring, and
                agent takeover.
              </p>
            </section>

            <section className="legal-section">
              <h2>3. Acceptable Use & Fair Limits</h2>
              <p>You agree not to use Kausap to:</p>
              <ul>
                <li>
                  Send unsolicited spam or bulk marketing messages that violate
                  Meta's messaging policies.
                </li>
                <li>
                  Process illegal, fraudulent, harassing, or deceptive content.
                </li>
                <li>
                  Attempt to reverse-engineer, exploit, or bypass workspace
                  usage quotas.
                </li>
              </ul>
            </section>

            <section className="legal-section">
              <h2>4. Subscriptions & Billing</h2>
              <p>
                Paid tiers (such as Kausap Pro at ₱1000 / 30 Days) operate on a
                prepaid billing cycle. Services remain active for the duration
                of the prepaid period unless terminated under our fair use
                policy.
              </p>
            </section>

            <section className="legal-section">
              <h2>5. Limitation of Liability</h2>
              <p>
                Kausap provides AI automation as an operational assistant.
                Businesses are responsible for reviewing custom persona prompts
                and knowledge base accuracy. We are not liable for business
                decisions, inaccurate generative outputs, or platform downtime
                originating from upstream Meta API disruptions.
              </p>
            </section>
          </main>
        </div>
      </div>
    </div>
  );
}
