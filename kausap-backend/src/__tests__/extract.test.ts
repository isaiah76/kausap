import { describe, it, expect, vi, beforeEach } from "vitest";

const transcribeFile = vi.hoisted(() => vi.fn());
vi.mock("../lib/ai.js", () => ({ transcribeFile }));

import { extractText, isSupportedFile, UnsupportedFileError } from "../lib/extract.js";

const file = (originalname: string, bytes: number[] | string) => ({
  originalname,
  buffer: Buffer.from(typeof bytes === "string" ? bytes : Uint8Array.from(bytes)),
});

beforeEach(() => vi.resetAllMocks());

describe("extractText", () => {
  it("reads plain text and markdown as UTF-8", async () => {
    expect(await extractText(file("a.txt", "Hello ₱5"))).toBe("Hello ₱5");
    expect(await extractText(file("A.MD", "# Title"))).toBe("# Title");
  });

  it("turns CSV into one line per row", async () => {
    expect(await extractText(file("p.csv", "Item,Price\nRice,55"))).toBe("Item: Rice; Price: 55");
  });

  it("sends PDFs and images to Gemini with the right MIME type", async () => {
    transcribeFile.mockResolvedValue("transcribed");
    expect(await extractText(file("m.pdf", [0x25, 0x50, 0x44, 0x46, 1, 2]))).toBe("transcribed");
    expect(transcribeFile.mock.calls[0][1]).toBe("application/pdf");

    await extractText(file("menu.JPG", [0xff, 0xd8, 0xff, 0xe0]));
    expect(transcribeFile.mock.calls[1][1]).toBe("image/jpeg");
  });

  it("hides provider errors from the user", async () => {
    transcribeFile.mockRejectedValue(new Error('{"error":{"code":404,"message":"model gone"}}'));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(extractText(file("m.png", [0x89, 0x50, 0x4e, 0x47]))).rejects.toThrow(
      "Could not read that file right now. Try again in a moment.",
    );
  });

  it("rejects files whose contents do not match their extension", async () => {
    await expect(extractText(file("evil.pdf", "<html>not a pdf</html>"))).rejects.toThrow(
      UnsupportedFileError,
    );
    expect(transcribeFile).not.toHaveBeenCalled();
  });

  it("rejects unsupported extensions", async () => {
    await expect(extractText(file("run.exe", "MZ"))).rejects.toThrow(UnsupportedFileError);
    expect(isSupportedFile("menu.webp")).toBe(true);
    expect(isSupportedFile("run.exe")).toBe(false);
  });
});
