import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { GrainOverlay } from "../components/ui/GrainOverlay";
import { LogoMark } from "../components/ui/LogoMark";

export function PrivacyPage() {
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
            <h1 className="legal-title">Privacy Policy</h1>

            <section className="legal-section">
              <h2>1. Overview</h2>
              <p>
                Kausap ("we", "our", or "us") provides AI-powered customer
                support and messaging automation for businesses operating on
                Facebook Messenger and Instagram. This Privacy Policy details
                how we collect, store, process, and protect data when you use
                our platform.
              </p>
            </section>

            <section className="legal-section">
              <h2>2. Information We Collect</h2>
              <p>
                When you interact with Kausap, we process the following types of
                information:
              </p>
              <ul>
                <li>
                  <strong>Account Information:</strong> Name, business email,
                  and encrypted credentials.
                </li>
                <li>
                  <strong>Meta Platform Data:</strong> Facebook Page IDs,
                  Instagram Business account tokens, and page access tokens
                  provided via official Meta OAuth dialogs.
                </li>
                <li>
                  <strong>Conversation Logs:</strong> Inbound messages from
                  customers, AI model responses, and human-agent handoff
                  transcripts for session management and context retention.
                </li>
                <li>
                  <strong>Knowledge Base Documents:</strong> Text, markdown, and
                  business policies uploaded to create semantic embeddings for
                  automated AI retrieval.
                </li>
              </ul>
            </section>

            <section className="legal-section">
              <h2>3. How We Use Your Data</h2>
              <p>We process collected data exclusively to:</p>
              <ul>
                <li>
                  Generate contextual, automated customer support replies via
                  LLM models.
                </li>
                <li>
                  Enable live human-agent handoffs and message synchronization.
                </li>
                <li>
                  Maintain usage limits, subscription billing, and fraud
                  prevention.
                </li>
              </ul>
            </section>

            <section className="legal-section">
              <h2>4. Third-Party Integrations & Data Sharing</h2>
              <p>
                We do not sell personal or business data. Data is shared only
                with essential infrastructure providers:
              </p>
              <ul>
                <li>
                  <strong>Meta Platforms, Inc.:</strong> For official Graph API
                  and Webhook event dispatching.
                </li>
                <li>
                  <strong>AI Inference APIs:</strong> For embedding generation
                  and chat responses. Customer data is not used to train
                  foundational public models.
                </li>
                <li>
                  <strong>Payment Gateways:</strong> Secure billing via Stripe
                  and PayMongo (GCash, Maya, cards).
                </li>
              </ul>
            </section>

            <section className="legal-section">
              <h2>5. Data Retention & Deletion</h2>
              <p>
                You retain ownership of your customer conversations and
                knowledge files. You can disconnect your Meta Pages or request
                complete workspace deletion anytime by contacting{" "}
                <code>kausap-support@gmail.com</code>.
              </p>
            </section>
          </main>
        </div>
      </div>
    </div>
  );
}
