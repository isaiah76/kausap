import { useEffect } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Menu, X } from "lucide-react";
import { LogoMark } from "./ui/LogoMark";
import { useAuth } from "../context/AuthContext";

interface NavProps {
  scrolled: boolean;
  menuOpen: boolean;
  setMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

export function Nav({ scrolled, menuOpen, setMenuOpen }: NavProps) {
  const { currentUser } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (menuOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  return (
    <>
      <header className={`nav ${scrolled ? "nav-scrolled" : ""}`}>
        <div className="nav-inner container">
          <Link to="/" className="nav-logo" style={{ textDecoration: "none" }}>
            <LogoMark />
            <span>Kausap</span>
          </Link>

          <div className="nav-right">
            <Link
              to="/pricing"
              className="nav-link-btn"
              style={{ textDecoration: "none" }}
            >
              Pricing
            </Link>

            {currentUser ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => navigate({ to: "/dashboard" })}
              >
                Dashboard
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => navigate({ to: "/auth", search: { mode: "signup" } })}
              >
                Get started
              </button>
            )}
          </div>

          <button
            className="nav-burger"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Toggle menu"
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </header>

      {/* Mobile Drawer */}
      <div className={`nav-mobile ${menuOpen ? "nav-mobile-open" : ""}`}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            width: "100%",
            paddingBottom: "1rem",
            borderBottom: "1px solid rgba(255, 255, 255, 0.1)",
          }}
        >
          <Link
            to="/"
            className="nav-logo"
            style={{ textDecoration: "none" }}
            onClick={() => setMenuOpen(false)}
          >
            <LogoMark />
            <span>Kausap</span>
          </Link>
          <button
            className="nav-burger"
            onClick={() => setMenuOpen(false)}
            aria-label="Close menu"
            style={{ display: "flex" }}
          >
            <X size={22} />
          </button>
        </div>

        <nav
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "1.25rem",
            width: "100%",
            marginTop: "1rem",
            fontSize: "1.15rem",
            fontWeight: 500,
          }}
        >
          <a
            href="#how-it-works"
            onClick={() => setMenuOpen(false)}
            style={{ color: "#ffffff", textDecoration: "none" }}
          >
            How it works
          </a>
          <a
            href="#skills"
            onClick={() => setMenuOpen(false)}
            style={{ color: "#ffffff", textDecoration: "none" }}
          >
            Features
          </a>
          <a
            href="#faq"
            onClick={() => setMenuOpen(false)}
            style={{ color: "#ffffff", textDecoration: "none" }}
          >
            FAQ
          </a>
          <Link
            to="/pricing"
            onClick={() => setMenuOpen(false)}
            style={{ color: "#ffffff", textDecoration: "none" }}
          >
            Pricing
          </Link>
        </nav>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "0.75rem",
            width: "100%",
            marginTop: "auto",
            paddingTop: "2rem",
          }}
        >
          {currentUser ? (
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: "100%", justifyContent: "center" }}
              onClick={() => {
                setMenuOpen(false);
                navigate({ to: "/dashboard" });
              }}
            >
              Go to Dashboard
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: "100%", justifyContent: "center" }}
                onClick={() => {
                  setMenuOpen(false);
                  navigate({ to: "/auth", search: { mode: "signup" } });
                }}
              >
                Get started free
              </button>
              <button
                type="button"
                className="btn btn-outline"
                style={{
                  width: "100%",
                  justifyContent: "center",
                  background: "rgba(255, 255, 255, 0.05)",
                  border: "1px solid rgba(255, 255, 255, 0.15)",
                  color: "#ffffff",
                }}
                onClick={() => {
                  setMenuOpen(false);
                  navigate({ to: "/auth", search: { mode: "login" } });
                }}
              >
                Log in
              </button>
            </>
          )}
        </div>
      </div>
    </>
  );
}
