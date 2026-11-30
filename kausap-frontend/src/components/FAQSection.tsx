import { useState } from "react";
import { Plus, Minus } from "lucide-react";
import { FAQS } from "../data/content";
import { Reveal } from "./ui/Reveal";

export function FAQSection() {
  const [openIndex, setOpenIndex] = useState(-1);

  const toggle = (idx: number) => {
    setOpenIndex(openIndex === idx ? -1 : idx);
  };

  return (
    <section id="faq" className="section faq-section">
      <div className="container">
        <div className="faq-head-wrapper">
          <Reveal className="faq-head">
            <h2 className="faq-title">Frequently asked questions</h2>
            <p className="faq-sub">In case you missed anything.</p>
          </Reveal>
        </div>

        <div className="faq-list">
          {FAQS.map((item, idx) => {
            const isOpen = openIndex === idx;
            return (
              <Reveal as="div" delay={idx * 35} key={item.q}>
                <div className={`faq-item ${isOpen ? "faq-item-open" : ""}`}>
                  <button
                    type="button"
                    className="faq-question"
                    onClick={() => toggle(idx)}
                    aria-expanded={isOpen}
                  >
                    <span>{item.q}</span>
                    <span className="faq-toggle-icon">
                      {isOpen ? <Minus size={18} /> : <Plus size={18} />}
                    </span>
                  </button>
                  <div className="faq-answer-wrap">
                    <p className="faq-answer">{item.a}</p>
                  </div>
                </div>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
