import { describe, expect, test } from "vitest";

import {
  detectBrowserIssue,
  detectInAppBrowser,
  type BrowserCapabilities,
} from "~/features/shell/client/browser-support";

const MODERN_CAPABILITIES: BrowserCapabilities = {
  urlParse: true,
  arrayToSorted: true,
  popover: true,
  customElements: true,
  cssHas: true,
};

describe("detectInAppBrowser", () => {
  test.for([
    [
      "Facebook iOS",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22A3354 [FBAN/FBIOS;FBAV/480.0.0.45.109;]",
      "Facebook",
    ],
    [
      "Facebook Android",
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/128.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/480.0.0.0;]",
      "Facebook",
    ],
    [
      "Messenger iOS",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22A3354 [FBAN/MessengerForiOS;FBAV/480.0;]",
      "Messenger",
    ],
    [
      "Instagram",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22A3354 Instagram 350.0.0.21.90",
      "Instagram",
    ],
    [
      "Zalo iOS",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22A3354 Zalo iOS/24.09.01",
      "Zalo",
    ],
    [
      "LINE",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22A3354 Safari Line/14.15.0",
      "LINE",
    ],
    [
      "TikTok",
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36 BytedanceWebview/d8a21c6",
      "TikTok",
    ],
    [
      "LinkedIn",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22A3354 [LinkedInApp]",
      "LinkedIn",
    ],
    [
      "WeChat",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22A3354 MicroMessenger/8.0.50",
      "WeChat",
    ],
    [
      "Snapchat",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22A3354 Snapchat/13.0",
      "Snapchat",
    ],
    [
      "X",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22A3354 Twitter for iPhone",
      "X",
    ],
  ] as const)("detects %s", ([, userAgent, expected]) => {
    expect(detectInAppBrowser(userAgent)).toBe(expected);
  });

  test.for([
    [
      "Safari",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    ],
    [
      "Chrome",
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36",
    ],
    [
      "Firefox",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:130.0) Gecko/20100101 Firefox/130.0",
    ],
    [
      "Edge",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36 Edg/128.0.0.0",
    ],
  ] as const)("returns null for standard %s", ([, userAgent]) => {
    expect(detectInAppBrowser(userAgent)).toBeNull();
  });
});

describe("detectBrowserIssue", () => {
  const safari =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

  test("returns null for a modern standard browser", () => {
    expect(detectBrowserIssue(safari, MODERN_CAPABILITIES)).toBeNull();
  });

  test("prefers in-app browser over unsupported capabilities", () => {
    expect(
      detectBrowserIssue("Mozilla/5.0 Mobile Zalo/24.0", {
        ...MODERN_CAPABILITIES,
        urlParse: false,
      }),
    ).toEqual({ kind: "in-app", app: "Zalo" });
  });

  test.for(["urlParse", "arrayToSorted", "popover", "customElements", "cssHas"] as const)(
    "reports unsupported when %s is missing",
    (feature) => {
      expect(detectBrowserIssue(safari, { ...MODERN_CAPABILITIES, [feature]: false })).toEqual({
        kind: "unsupported",
      });
    },
  );
});
