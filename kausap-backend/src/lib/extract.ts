import mammoth from "mammoth";
import { transcribeFile } from "./ai.js";
import { csvToText } from "./sheet.js";

interface UploadedFile {
  buffer: Buffer;
  originalname: string;
}

type Kind = "text" | "csv" | "docx" | "gemini";

// Extension decides the kind (browsers report unreliable MIME types); magic
// bytes confirm binary formats so a renamed file is not sent on as something else.
const TYPES: Record<string, { kind: Kind; mime?: string; magic?: number[] }> = {
  txt: { kind: "text" },
  md: { kind: "text" },
  csv: { kind: "csv" },
  docx: { kind: "docx", magic: [0x50, 0x4b] }, // "PK" (zip)
  pdf: { kind: "gemini", mime: "application/pdf", magic: [0x25, 0x50, 0x44, 0x46] }, // %PDF
  png: { kind: "gemini", mime: "image/png", magic: [0x89, 0x50, 0x4e, 0x47] },
  jpg: { kind: "gemini", mime: "image/jpeg", magic: [0xff, 0xd8, 0xff] },
  jpeg: { kind: "gemini", mime: "image/jpeg", magic: [0xff, 0xd8, 0xff] },
  webp: { kind: "gemini", mime: "image/webp", magic: [0x52, 0x49, 0x46, 0x46] }, // RIFF
};

export const SUPPORTED_EXTENSIONS = Object.keys(TYPES);

const extensionOf = (name: string) => name.split(".").pop()?.toLowerCase() ?? "";

export const isSupportedFile = (name: string) => extensionOf(name) in TYPES;

export class UnsupportedFileError extends Error {}

/** Plain text of an uploaded knowledge file. */
export async function extractText({ buffer, originalname }: UploadedFile): Promise<string> {
  const type = TYPES[extensionOf(originalname)];
  if (!type) {
    throw new UnsupportedFileError(
      `Unsupported file type. Use ${SUPPORTED_EXTENSIONS.map((e) => "." + e).join(", ")}.`,
    );
  }
  if (type.magic && !type.magic.every((byte, i) => buffer[i] === byte)) {
    throw new UnsupportedFileError("That file's contents do not match its extension.");
  }

  switch (type.kind) {
    case "text":
      return buffer.toString("utf-8");
    case "csv":
      return csvToText(buffer.toString("utf-8"));
    case "docx":
      return (await mammoth.extractRawText({ buffer })).value;
    case "gemini":
      try {
        return await transcribeFile(buffer, type.mime!);
      } catch (err) {
        // Provider errors can carry internal details; only our own message reaches the user.
        console.error("Transcription failed:", err);
        throw new UnsupportedFileError(
          (err as Error).message.startsWith("No readable text")
            ? (err as Error).message
            : "Could not read that file right now. Try again in a moment.",
        );
      }
  }
}
