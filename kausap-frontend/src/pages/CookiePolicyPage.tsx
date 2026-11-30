import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { GrainOverlay } from "../components/ui/GrainOverlay";
import { LogoMark } from "../components/ui/LogoMark";

export function CookiePolicyPage() {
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
            <span className="legal-tag">Privacy</span>
            <h1 className="legal-title">Cookie Policy</h1>

            <section className="legal-section">
              <h2>1. What Are Cookies?</h2>
              <p>
                Cookies and local storage tokens are small text files stored on
                your browser to authenticate user sessions, maintain security,
                and preserve dashboard state.
              </p>
            </section>

            <section className="legal-section">
              <h2>2. How Kausap Uses Cookies & Storage</h2>
              <p>
                Kausap uses minimal storage strictly required for application
                functionality:
              </p>
              <ul>
                <li>
                  <strong>
                    Authentication (`kausap_session`, `kausap_user`):
                  </strong>{" "}
                  A secure session cookie that scripts on the page cannot read
                  keeps you logged in, and your basic profile is stored locally
                  in your browser.
                </li>
                <li>
                  <strong>Meta SDK Integration:</strong> Cookies set by Facebook
                  Login for domain verification and secure OAuth handshakes.
                </li>
              </ul>
            </section>

            <section className="legal-section">
              <h2>3. Managing Preferences</h2>
              <p>
                You can clear cookies and site data through your browser
                settings at any time. Clearing storage will log you out of your
                Kausap dashboard session.
              </p>
            </section>
          </main>
        </div>
      </div>
    </div>
  );
}
