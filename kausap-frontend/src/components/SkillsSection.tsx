import { SKILLS } from "../data/content";
import { Reveal } from "./ui/Reveal";
import { SpotlightCard } from "./ui/SpotlightCard";

export function SkillsSection() {
  return (
    <section id="skills" className="section-skills-full">
      <Reveal className="skills-banner-card">
        <img
          src="/skills-banner.jpg"
          alt="Skills banner"
          className="skills-banner-img"
          loading="lazy"
          decoding="async"
        />

        <div className="skills-banner-content">
          <div className="skills-banner-head">
            <h2 className="section-title">Ready to talk to your customers</h2>
            <p className="section-sub">
              It can answer questions and assist customers in multiple languages
              such as English and Filipino.
            </p>
          </div>

          <div className="skills-cards-row">
            {SKILLS.map((s) => (
              <SpotlightCard className="skill-banner-card" key={s.title}>
                <div className="skill-card-icon">
                  <s.icon size={20} strokeWidth={1.75} />
                </div>
                <div>
                  <h4>{s.title}</h4>
                  <p>{s.copy}</p>
                </div>
              </SpotlightCard>
            ))}
          </div>
        </div>
      </Reveal>
    </section>
  );
}
