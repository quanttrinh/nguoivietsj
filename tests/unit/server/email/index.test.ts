import { beforeEach, describe, expect, test, vi } from "vitest";

import { isEmailConfigured, sendEmail, sendEmails } from "~/platform/server/email";

const ENV = {
  MAILTRAP_API_URL: "https://mailtrap.test/api/send",
  MAILTRAP_API_TOKEN: "token",
  MAILTRAP_FROM_DOMAIN: "example.com",
  MAILTRAP_TEMPLATE: "template-1",
};
const CONTENT = { locale: "en", subject: "Hello", heading: "Hello", paragraphs: ["Hi"] };
const MESSAGE = {
  from: { local: "events", name: "Events" },
  to: "ada@example.com",
  content: CONTENT,
};
const PAYLOAD = {
  from: { email: "events@example.com", name: "Events" },
  to: [{ email: "ada@example.com" }],
  template_uuid: "template-1",
  template_variables: CONTENT,
};

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

function lastRequest() {
  const [url, init] = fetchMock.mock.lastCall ?? [];
  const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : null;

  return { url, body };
}

describe("sending email", () => {
  test("sends one templated email", async () => {
    fetchMock.mockResolvedValue(Response.json({ success: true }));
    await sendEmail(ENV, MESSAGE);

    expect(lastRequest()).toEqual({ url: ENV.MAILTRAP_API_URL, body: PAYLOAD });
  });

  test("sends a batch and reports each result in order", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ success: true, responses: [{ success: true }, { success: false }] }),
    );

    expect(await sendEmails(ENV, [MESSAGE, MESSAGE])).toEqual([true, false]);
    expect(lastRequest()).toEqual({
      url: "https://mailtrap.test/api/batch",
      body: { requests: [PAYLOAD, PAYLOAD] },
    });
  });

  test.for([{ responses: [] }, { success: true }, null])(
    "refuses a batch answer it can't match to emails (%j)",
    async (answer) => {
      fetchMock.mockResolvedValue(Response.json(answer));

      await expect(sendEmails(ENV, [MESSAGE])).rejects.toThrow("unexpected batch response");
    },
  );

  test("fails when Mailtrap refuses, without repeating what it said", async () => {
    fetchMock.mockResolvedValue(new Response("ada@example.com is suppressed", { status: 422 }));

    await expect(sendEmail(ENV, MESSAGE)).rejects.toThrow("Mailtrap rejected the request (422)");
  });

  test("sends nothing when email isn't configured", async () => {
    const env = { ...ENV, MAILTRAP_API_TOKEN: "" };

    expect(isEmailConfigured(env)).toBe(false);
    await expect(sendEmail(env, MESSAGE)).rejects.toThrow("not configured");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
