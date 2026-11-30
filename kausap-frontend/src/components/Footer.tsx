import { Link } from "@tanstack/react-router";
import { LogoMark } from "./ui/LogoMark";

export function Footer() {
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-inner">
          <div className="footer-brand">
            <LogoMark />
            <span>Kausap</span>
          </div>

          <div className="footer-links-row">
            <Link to="/privacy">Privacy Policy</Link>
            <Link to="/terms">Terms of Service</Link>
            <Link to="/refund">Refund Policy</Link>
            <Link to="/cookies">Cookie Policy</Link>
          </div>
        </div>

        <div className="footer-bottom">
          <p>© {new Date().getFullYear()} Kausap. All rights reserved.</p>
        </div>
      </div>
    </footer>
  );
}
