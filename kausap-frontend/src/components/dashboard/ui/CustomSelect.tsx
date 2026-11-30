import { useState, useRef, useEffect, type CSSProperties } from "react";
import { ChevronDown, Check, type LucideIcon } from "lucide-react";

type IconComponent = LucideIcon;

export type SelectOption<V extends string = string> =
  | V
  | { value: V; label?: string; icon?: IconComponent };

interface CustomSelectProps<V extends string = string> {
  value: V;
  onChange: (value: V) => void;
  options?: SelectOption<V>[];
  placeholder?: string;
  disabled?: boolean;
  size?: "sm" | "md";
  fullWidth?: boolean;
  align?: "left" | "right";
  className?: string;
  style?: CSSProperties;
}

export function CustomSelect<V extends string = string>({
  value,
  onChange,
  options = [],
  placeholder = "Select...",
  disabled = false,
  size = "md", // "sm" | "md"
  fullWidth = false,
  align = "left", // "left" | "right"
  className = "",
  style = {},
}: CustomSelectProps<V>) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Normalize options into { value, label, icon: Icon }
  const normalizedOptions = options.map((opt): { value: V; label: string; icon?: IconComponent } => {
    if (typeof opt === "object" && opt !== null) {
      return {
        value: opt.value,
        label: opt.label ?? opt.value,
        icon: opt.icon,
      };
    }
    return { value: opt as V, label: String(opt) };
  });

  const selectedOption = normalizedOptions.find((opt) => opt.value === value);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const isSmall = size === "sm";

  return (
    <div
      ref={containerRef}
      className={`custom-select-wrap ${className}`.trim()}
      style={{
        position: "relative",
        display: fullWidth ? "flex" : "inline-flex",
        width: fullWidth ? "100%" : "auto",
        zIndex: open ? 60 : 1,
        ...style,
      }}
    >
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        className="custom-select-trigger"
        style={{
          width: "100%",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: isSmall ? "0.45rem" : "0.6rem",
          background: "var(--overlay-sm)",
          border: `1px solid ${open ? "var(--line-strong)" : "var(--line)"}`,
          borderRadius: isSmall ? "6px" : "8px",
          color: disabled ? "var(--muted-2)" : "var(--fg)",
          fontSize: isSmall ? "0.78rem" : "0.85rem",
          fontWeight: 500,
          fontFamily: "var(--sans)",
          padding: isSmall ? "0.35rem 0.65rem" : "0.5rem 0.85rem",
          cursor: disabled ? "not-allowed" : "pointer",
          opacity: disabled ? 0.6 : 1,
          transition: "background 0.15s ease, border-color 0.15s ease",
          textAlign: "left",
          whiteSpace: "nowrap",
        }}
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.45rem",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            minWidth: 0,
          }}
        >
          {selectedOption?.icon && (
            <selectedOption.icon
              size={isSmall ? 13 : 15}
              style={{ flexShrink: 0, color: "var(--muted)" }}
            />
          )}
          <span>{selectedOption ? selectedOption.label : placeholder}</span>
        </span>

        <ChevronDown
          size={isSmall ? 12 : 14}
          style={{
            flexShrink: 0,
            color: "var(--muted)",
            transform: open ? "rotate(180deg)" : "rotate(0deg)",
            transition: "transform 0.2s cubic-bezier(0.16, 1, 0.3, 1)",
            marginLeft: "0.25rem",
          }}
        />
      </button>

      {open && (
        <div
          className="custom-select-menu"
          role="listbox"
          style={{
            position: "absolute",
            top: "calc(100% + 5px)",
            [align === "right" ? "right" : "left"]: 0,
            minWidth: fullWidth ? "100%" : "160px",
            maxWidth: "320px",
            maxHeight: "260px",
            overflowY: "auto",
            background: "var(--panel-bg)",
            border: "1px solid var(--line-strong)",
            borderRadius: isSmall ? "8px" : "10px",
            boxShadow: "0 12px 32px rgba(0, 0, 0, 0.65)",
            padding: "0.3rem",
            display: "flex",
            flexDirection: "column",
            gap: "2px",
            zIndex: 100,
          }}
        >
          {normalizedOptions.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={String(opt.value)}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                style={{
                  width: "100%",
                  textAlign: "left",
                  background: isSelected ? "var(--overlay-md)" : "transparent",
                  border: "none",
                  borderRadius: "6px",
                  color: isSelected ? "var(--fg)" : "var(--muted)",
                  fontSize: isSmall ? "0.76rem" : "0.82rem",
                  fontWeight: isSelected ? 600 : 400,
                  fontFamily: "var(--sans)",
                  padding: isSmall ? "0.35rem 0.55rem" : "0.45rem 0.65rem",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "0.6rem",
                  transition: "background 0.12s ease, color 0.12s ease",
                }}
                onMouseEnter={(e) => {
                  if (!isSelected) {
                    e.currentTarget.style.background = "var(--overlay-sm)";
                    e.currentTarget.style.color = "var(--fg)";
                  }
                }}
                onMouseLeave={(e) => {
                  if (!isSelected) {
                    e.currentTarget.style.background = "transparent";
                    e.currentTarget.style.color = "var(--muted)";
                  }
                }}
              >
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.5rem",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {opt.icon && (
                    <opt.icon
                      size={isSmall ? 13 : 15}
                      style={{
                        flexShrink: 0,
                        color: isSelected ? "var(--fg)" : "var(--muted)",
                      }}
                    />
                  )}
                  <span>{opt.label}</span>
                </span>

                {isSelected && (
                  <Check
                    size={isSmall ? 12 : 14}
                    style={{ color: "var(--success)", flexShrink: 0 }}
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
