import { describe, it, expect, vi, afterEach } from "vitest";
import { sendMetaMessage } from "../lib/meta.js";

const realFetch = globalThis.fetch;

afterEach(() => {
  vi.stubGlobal("fetch", realFetch);
});

describe("sendMetaMessage", () => {
  it("sends one request for text-only and image-only replies", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ message_id: "m1" }) });
    vi.stubGlobal("fetch", fetchMock as any);

    await sendMetaMessage({ pageAccessToken: "tok", recipientPsid: "psid1", text: "Hello" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).message).toEqual({ text: "Hello" });

    fetchMock.mockClear();
    await sendMetaMessage({ pageAccessToken: "tok", recipientPsid: "psid1", imageUrl: "https://x.co/a.png" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).message.attachment.payload.url).toBe(
      "https://x.co/a.png",
    );
  });

  it("sends image followed by caption text when both are present", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ message_id: "m_img" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ message_id: "m_txt" }) });
    vi.stubGlobal("fetch", fetchMock as any);

    const res = await sendMetaMessage({
      pageAccessToken: "tok",
      recipientPsid: "psid1",
      imageUrl: "https://x.co/a.png",
      text: "Here is your receipt",
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).message.attachment.type).toBe("image");
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).message).toEqual({
      text: "Here is your receipt",
    });
    expect(res).toEqual({ message_id: "m_txt" });
  });
});
