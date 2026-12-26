import { describe, it, expect, vi, beforeEach } from "vitest";

const { send, resendCtor } = vi.hoisted(() => ({
  send: vi.fn(),
  resendCtor: vi.fn(),
}));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send };
    constructor(apiKey?: string) {
      resendCtor(apiKey);
    }
  },
}));
vi.mock("@/components/email-template", () => ({
  default: ({ name, message }: { name: string; message: string }) => (
    <div>{`${name}: ${message}`}</div>
  ),
}));

import { POST } from "./route";

const request = (body: unknown) =>
  new Request("http://localhost/api/send", {
    method: "POST",
    body: JSON.stringify(body),
  }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("RESEND_API_KEY", "test-key");
});

describe("POST /api/send", () => {
  it("sends the email and reports success", async () => {
    send.mockResolvedValue({ error: null });

    const res = await POST(request({ name: " Kelson ", message: " hello " }));

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ success: true });
    expect(resendCtor).toHaveBeenCalledWith("test-key");
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "onboarding@resend.dev",
        to: "kelsonqu@gmail.com",
        subject: "Message from Kelson",
      }),
    );
  });

  it.each([undefined, "   "])("400s when the name is %j", async (name) => {
    const res = await POST(request({ name, message: "hi" }));

    expect(res.status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it("400s when the message is missing", async () => {
    const res = await POST(request({ name: "Kelson" }));

    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: "Message is required" });
    expect(send).not.toHaveBeenCalled();
  });

  it.each(["{not json", "", "null", "[]", '{"message": 5}'])(
    "400s on the body %j",
    async (body) => {
      const res = await POST(
        new Request("http://localhost/api/send", { method: "POST", body }) as never,
      );

      expect(res.status).toBe(400);
      expect(send).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["name", { name: "n".repeat(101), message: "hi" }],
    ["message", { name: "Kelson", message: "m".repeat(5001) }],
  ])("400s when the %s is longer than the form allows", async (_, body) => {
    const res = await POST(request(body));

    expect(res.status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it("sends a name and a message at the limits, spaces around them aside", async () => {
    send.mockResolvedValue({ error: null });

    const res = await POST(
      request({ name: ` ${"n".repeat(100)} `, message: `${"m".repeat(5000)}\n` }),
    );

    expect(res.status).toBe(200);
  });

  it("keeps line breaks out of the subject", async () => {
    send.mockResolvedValue({ error: null });

    await POST(request({ name: "Bob\r\nBcc: x", message: "hi" }));

    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ subject: "Message from Bob Bcc: x" }),
    );
  });

  it("refuses a bad request before it needs the API key", async () => {
    await POST(request({ message: "   " }));

    expect(resendCtor).not.toHaveBeenCalled();
  });

  it("400s when the message is only whitespace", async () => {
    const res = await POST(request({ message: "   " }));

    expect(res.status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it("500s with the provider error message", async () => {
    send.mockResolvedValue({ error: { message: "domain not verified" } });

    const res = await POST(request({ name: "Kelson", message: "hi" }));

    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({ error: "domain not verified" });
  });

  it("500s when the provider throws", async () => {
    send.mockRejectedValue(new Error("network down"));

    const res = await POST(request({ name: "Kelson", message: "hi" }));

    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({ error: "network down" });
  });
});
