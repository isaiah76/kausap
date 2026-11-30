import { useRef, useState, useEffect, type ChangeEvent, type FormEvent } from "react";
import { Send, X, Image as ImageIcon } from "lucide-react";
import { useToast } from "../../../context/ToastContext";

interface ComposerProps {
  onSend: (input: { text: string; image: File | null }) => void;
}

export function Composer({ onSend }: ComposerProps) {
  const toast = useToast();
  const [text, setText] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const ready = Boolean(text.trim() || image);

  const handleImageSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please select an image file.");
      return;
    }
    setImage(file);
    setPreview(URL.createObjectURL(file));
  };

  const clearImage = () => {
    setImage(null);
    setPreview(null);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    // The message shows up in the thread at once, so the form is free right away.
    onSend({ text: text.trim(), image });
    setText("");
    clearImage();
  };

  return (
    <form className="dash-reply-form" onSubmit={handleSubmit}>
      {preview && (
        <div style={{ position: "relative", display: "inline-flex", flexShrink: 0 }}>
          <img
            src={preview}
            alt="Selected attachment"
            style={{ width: 38, height: 38, objectFit: "cover", borderRadius: 8, border: "1px solid var(--line)" }}
          />
          <button
            type="button"
            onClick={clearImage}
            aria-label="Remove selected image"
            style={{
              position: "absolute",
              top: -6,
              right: -6,
              width: 16,
              height: 16,
              borderRadius: "50%",
              background: "var(--danger)",
              color: "#fff",
              border: "none",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              padding: 0,
            }}
          >
            <X size={10} />
          </button>
        </div>
      )}

      <input type="file" accept="image/*" ref={fileInputRef} onChange={handleImageSelect} style={{ display: "none" }} />
      <button
        type="button"
        className="dash-icon-btn"
        onClick={() => fileInputRef.current?.click()}
        aria-label="Attach an image"
        title="Attach an image"
      >
        <ImageIcon size={17} />
      </button>

      <input type="text" placeholder="Enter a message..." value={text} onChange={(e) => setText(e.target.value)} />
      <button
        type="submit"
        disabled={!ready}
        aria-label="Send message"
        style={{
          backgroundColor: ready ? "#ffffff" : "var(--overlay-md)",
          color: ready ? "#000000" : "var(--muted)",
          border: ready ? "1px solid #ffffff" : "1px solid var(--line)",
          borderRadius: "8px",
          width: "50px",
          height: "50px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: ready ? "pointer" : "not-allowed",
          transition: "all 0.15s ease",
          boxShadow: ready ? "0 2px 8px rgba(255, 255, 255, 0.2)" : "none",
          flexShrink: 0,
        }}
      >
        <Send size={15} />
      </button>
    </form>
  );
}
