import { Reveal } from "./ui/Reveal";

const PLATFORMS = [
  { name: "Facebook", icon: "/facebook-icon.png" },
  { name: "Instagram", icon: "/instagram-icon.png" },
  { name: "Messenger", icon: "/messenger-icon.png" },
];

export function PlatformBanner() {
  return (
    <div className="platform-banner">
      <Reveal className="platform-banner-inner">
        <h2 className="platform-banner-label">BUILT SPECIFICALLY FOR</h2>
        <p className="platform-banner-sub">
          Join thousands of business owners who have already automated their
          social pages.
        </p>
        <div className="platform-chips">
          {PLATFORMS.map((platform) => (
            <div className="platform-chip" key={platform.name}>
              <img
                src={platform.icon}
                alt={platform.name}
                className="platform-chip-icon"
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
              />
              <span>{platform.name}</span>
            </div>
          ))}
        </div>
      </Reveal>
    </div>
  );
}
