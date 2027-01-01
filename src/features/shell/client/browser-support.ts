export interface BrowserCapabilities {
  urlParse: boolean;
  arrayToSorted: boolean;
  popover: boolean;
  customElements: boolean;
  cssHas: boolean;
}

export type BrowserIssue = { kind: "in-app"; app: string } | { kind: "unsupported" };

const IN_APP_BROWSERS: readonly (readonly [RegExp, string])[] = [
  [/MicroMessenger/iu, "WeChat"],
  [/FBAN\/Messenger|FB_IAB\/MESSENGER|\bMessenger|Orca-Android/iu, "Messenger"],
  [/Instagram/iu, "Instagram"],
  [/FBAN|FBAV|FB_IAB|FBIOS|FB4A/iu, "Facebook"],
  [/Zalo/iu, "Zalo"],
  [/\bLine\//iu, "LINE"],
  [/BytedanceWebview|musical_ly|TikTok/iu, "TikTok"],
  [/LinkedInApp/iu, "LinkedIn"],
  [/Snapchat/iu, "Snapchat"],
  [/Twitter/iu, "X"],
];

/** Identify common in-app WebViews from a user-agent string. */
export function detectInAppBrowser(userAgent: string): string | null {
  for (const [pattern, name] of IN_APP_BROWSERS) {
    if (pattern.test(userAgent)) {
      return name;
    }
  }

  return null;
}

/** Check the browser features this site relies on without throwing on missing globals. */
function readBrowserCapabilities(): BrowserCapabilities {
  return {
    urlParse: typeof URL === "function" && typeof URL.parse === "function",
    arrayToSorted: typeof Array.prototype.toSorted === "function",
    popover: typeof HTMLElement !== "undefined" && "popover" in HTMLElement.prototype,
    customElements:
      typeof customElements !== "undefined" &&
      typeof HTMLElement !== "undefined" &&
      "attachShadow" in HTMLElement.prototype,
    cssHas:
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("selector(:has(*))"),
  };
}

/** Return whether the visitor is in an in-app browser or an unsupported browser. */
export function detectBrowserIssue(
  userAgent: string,
  capabilities: BrowserCapabilities = readBrowserCapabilities(),
): BrowserIssue | null {
  const app = detectInAppBrowser(userAgent);

  if (app !== null) {
    return { kind: "in-app", app };
  }

  if (
    !capabilities.urlParse ||
    !capabilities.arrayToSorted ||
    !capabilities.popover ||
    !capabilities.customElements ||
    !capabilities.cssHas
  ) {
    return { kind: "unsupported" };
  }

  return null;
}
