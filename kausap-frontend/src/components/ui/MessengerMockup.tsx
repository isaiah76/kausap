import { useEffect, useRef, useState, useCallback } from "react";
import {
  SendHorizontal,
  Image as ImageIcon,
  Smile,
  Mic,
  PlusCircle,
  RotateCcw,
} from "lucide-react";
import { HERO_CHAT_DEMO } from "../../data/content";

const START_DELAY = 500;
const TYPING_DURATION = 900;
const MESSAGE_GAP = 700;

export function MessengerMockup() {
  const [visibleCount, setVisibleCount] = useState(0);
  const [typing, setTyping] = useState(false);
  const [isFinished, setIsFinished] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const timeoutsRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearAllTimeouts = () => {
    timeoutsRef.current.forEach(clearTimeout);
    timeoutsRef.current = [];
  };

  const playDemo = useCallback(() => {
    clearAllTimeouts();
    setVisibleCount(0);
    setTyping(false);
    setIsFinished(false);

    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduceMotion) {
      setVisibleCount(HERO_CHAT_DEMO.length);
      setIsFinished(true);
      return;
    }

    let t = START_DELAY;

    HERO_CHAT_DEMO.forEach((msg, i) => {
      if (msg.from === "out") {
        const typingId = setTimeout(() => setTyping(true), t);
        timeoutsRef.current.push(typingId);

        t += TYPING_DURATION;

        const messageId = setTimeout(() => {
          setTyping(false);
          setVisibleCount(i + 1);
          if (i === HERO_CHAT_DEMO.length - 1) {
            setIsFinished(true);
          }
        }, t);
        timeoutsRef.current.push(messageId);
      } else {
        const messageId = setTimeout(() => {
          setVisibleCount(i + 1);
          if (i === HERO_CHAT_DEMO.length - 1) {
            setIsFinished(true);
          }
        }, t);
        timeoutsRef.current.push(messageId);
      }
      t += MESSAGE_GAP;
    });
  }, []);

  useEffect(() => {
    playDemo();
    return () => clearAllTimeouts();
  }, [playDemo]);

  useEffect(() => {
    const el = bodyRef.current;
    if (el) {
      el.scrollTo({
        top: el.scrollHeight,
        behavior: "smooth",
      });
    }
  }, [visibleCount, typing]);

  return (
    <div className="messenger-window">
      {/* Messenger Header */}
      <div className="messenger-header">
        <div className="messenger-header-left">
          <div className="messenger-logo-wrap">
            <img
              src="/messenger-icon.png"
              alt="Messenger"
              className="messenger-app-icon"
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
          </div>
          <div>
            <div className="messenger-title">Kausap AI Assistant</div>
            <div className="messenger-status-line">
              <span className="messenger-online-dot" /> Online
            </div>
          </div>
        </div>

        <div className="messenger-header-actions">
          {isFinished && (
            <button
              type="button"
              className="msgr-replay-btn"
              onClick={playDemo}
              title="Replay conversation"
            >
              <RotateCcw size={15} /> Replay
            </button>
          )}
        </div>
      </div>

      {/* Message Feed */}
      <div className="messenger-body" ref={bodyRef}>
        <div className="messenger-timestamp">TODAY</div>
        {HERO_CHAT_DEMO.slice(0, visibleCount).map((m, i) => (
          <div
            key={i}
            className={`messenger-row ${m.from === "out" ? "row-out" : "row-in"}`}
          >
            <div
              className={`msgr-bubble ${m.from === "out" ? "msgr-bubble-out" : "msgr-bubble-in"}`}
            >
              {m.text}
            </div>
          </div>
        ))}
        {typing && (
          <div className="messenger-row row-out">
            <div
              className="msgr-bubble msgr-bubble-out msgr-typing-bubble"
              aria-label="Typing"
            >
              <span />
              <span />
              <span />
            </div>
          </div>
        )}
      </div>

      {/* Disabled Messenger Input & Send Bar */}
      <div className="messenger-footer messenger-footer-disabled">
        <div className="messenger-toolbar" aria-hidden="true">
          <button type="button" tabIndex={-1} disabled>
            <PlusCircle size={20} />
          </button>
          <button type="button" tabIndex={-1} disabled>
            <ImageIcon size={20} />
          </button>
          <button type="button" tabIndex={-1} disabled>
            <Mic size={20} />
          </button>
        </div>

        <div className="messenger-input-wrap">
          <input
            type="text"
            placeholder="Aa"
            disabled
            readOnly
            tabIndex={-1}
            className="messenger-text-input"
          />
          <button
            type="button"
            className="messenger-emoji-btn"
            aria-label="Emoji"
            tabIndex={-1}
            disabled
          >
            <Smile size={18} />
          </button>
        </div>

        <button
          type="button"
          className="messenger-send-btn"
          aria-label="Send message"
          tabIndex={-1}
          disabled
        >
          <SendHorizontal size={18} />
        </button>
      </div>
    </div>
  );
}
