/**
 * Splits a headline into words and reveals them with a short,
 * staggered blur-and-rise animation on mount. Intended for the
 * hero only — a single orchestrated load-in moment.
 */
export function SplitReveal({ text, delay = 0 }: { text: string; delay?: number }) {
  const words = text.split(" ");
  return (
    <span className="split-line">
      {words.map((word, i) => (
        <span className="split-word-wrap" key={`${word}-${i}`}>
          <span className="split-word" style={{ animationDelay: `${delay + i * 70}ms` }}>
            {word}
            {i < words.length - 1 ? "\u00A0" : ""}
          </span>
        </span>
      ))}
    </span>
  );
}
