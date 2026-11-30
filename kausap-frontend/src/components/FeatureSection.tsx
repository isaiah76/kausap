import {
  Smartphone,
  Tablet,
  AppWindow,
  Languages,
  Archive,
} from "lucide-react";
import { Reveal } from "./ui/Reveal";

export function FeatureSection() {
  return (
    <section id="features" className="section features-section">
      <div className="container">
        {/* 3-Card Bento Grid */}
        <div className="features-bento-grid">
          {/* 1. Cross-compatible */}
          <Reveal className="bento-card">
            <div className="bento-visual">
              <div className="devices-2x2-grid">
                <div className="device-card">
                  <Smartphone size={22} className="device-card-icon" />
                  <span>iOS</span>
                </div>
                <div className="device-card">
                  <Smartphone size={22} className="device-card-icon" />
                  <span>Android</span>
                </div>
                <div className="device-card">
                  <AppWindow size={22} className="device-card-icon" />
                  <span>Desktop</span>
                </div>
                <div className="device-card">
                  <Tablet size={22} className="device-card-icon" />
                  <span>iPad</span>
                </div>
              </div>
            </div>
            <div className="bento-copy">
              <h4>Cross-compatible</h4>
              <p>
                Runs in any browser on desktop, tablet and phone. Nothing to
                install. Your chats sync across every device you sign in on.
              </p>
            </div>
          </Reveal>

          {/* 2. Multilingual support */}
          <Reveal className="bento-card">
            <div className="bento-visual">
              <div className="radar-orbit-wrap">
                <span className="lang-tag tag-top-left">Hello</span>
                <span className="lang-tag tag-top-right">Γειά σου</span>
                <span className="lang-tag tag-bottom-left">Hej</span>
                <span className="lang-tag tag-bottom-right">Olá</span>
                <span className="lang-tag tag-right">Merhaba</span>

                <div className="radar-rings">
                  <div className="ring ring-3" />
                  <div className="ring ring-2" />
                  <div className="ring ring-1" />
                  <div className="radar-center">
                    <Languages size={18} color="#000000" />
                  </div>
                </div>
              </div>
            </div>
            <div className="bento-copy">
              <h4>Multilingual support</h4>
              <p>
                Understands and responds in 100+ languages, a versatile model.
              </p>
            </div>
          </Reveal>

          {/* 3. Chat history */}
          <Reveal className="bento-card">
            <div className="bento-visual">
              <div className="history-drawer-wrap">
                <div className="history-stack">
                  <div className="history-card">
                    <small>Today, Oct 24</small>
                    <p>How do I troubleshoot my connection?</p>
                  </div>
                  <div className="history-card">
                    <p>What are the latest developments in AI?</p>
                  </div>
                  <div className="history-card">
                    <p>Generate a recipe using leftover pasta...</p>
                  </div>
                </div>
                <div className="archive-box-tray">
                  <Archive size={18} />
                </div>
              </div>
            </div>
            <div className="bento-copy">
              <h4>Chat history</h4>
              <p>All AI models recall and continue conversations seamlessly.</p>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
