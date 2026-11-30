import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { GrainOverlay } from "../components/ui/GrainOverlay";
import { LogoMark } from "../components/ui/LogoMark";

export function RefundPolicyPage() {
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
            <span className="legal-tag">Billing & Guarantee</span>
            <h1 className="legal-title">Refund Policy</h1>

            <section className="legal-section">
              <h2>1. Guarantee Terms & Fair-Use Limit</h2>
              <p>
                To prevent automated API abuse while protecting genuine business
                evaluations, refund eligibility under our 7-day guarantee
                requires:
              </p>
              <ul>
                <li>
                  The refund request is submitted within{" "}
                  <strong>7 calendar days</strong> from the transaction date.
                </li>
                <li>
                  The workspace has consumed{" "}
                  <strong>fewer than 300 AI responses</strong> during the active
                  cycle.
                </li>
              </ul>
            </section>

            <section className="legal-section">
              <h2>2. How to Request a Refund</h2>
              <p>You can initiate a refund in two ways:</p>
              <ul>
                <li>
                  <strong>Direct Dashboard Action:</strong> Navigate to{" "}
                  <em>Plan & Billing</em> in your dashboard and click{" "}
                  <strong>"Request Refund"</strong> if your plan is within the
                  eligible window.
                </li>
                <li>
                  <strong>Email Support:</strong> Send an email to{" "}
                  <code>kausap-support@gmail.com</code> with your workspace
                  email address and invoice reference.
                </li>
              </ul>
            </section>

            <section className="legal-section">
              <h2>3. Processing & Reversal Times</h2>
              <p>
                Approved refunds are returned to the original payment method:
              </p>
              <ul>
                <li>
                  <strong>GCash / Maya:</strong> Typically credited back within
                  1–3 business days.
                </li>
                <li>
                  <strong>Credit / Debit Cards:</strong> 5–10 business days
                  depending on your issuing bank.
                </li>
              </ul>
            </section>
          </main>
        </div>
      </div>
    </div>
  );
}
