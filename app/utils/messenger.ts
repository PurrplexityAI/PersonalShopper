export const MESSENGER_CONTINUE_COOKIE = "ps_messenger_continue";
export const MESSENGER_HOLDING_PATH = "/system/using-messenger";

const MESSENGER_COOKIE_OPTIONS = {
  sameSite: "lax" as const,
  path: "/",
  encode: (value: string | null | undefined) => value ?? "",
  decode: (value: string | null | undefined) => value ?? null,
};

/**
 * Checks whether the messenger bypass session cookie is active.
 */
export function hasMessengerContinueCookie(): boolean {
  const continueCookie = useCookie<string | null>(
    MESSENGER_CONTINUE_COOKIE,
    MESSENGER_COOKIE_OPTIONS
  );
  return continueCookie.value === "1";
}

/**
 * Sets the messenger bypass session cookie synchronously so immediate route
 * navigations see it before Vue flushes useCookie watchers.
 */
export function setMessengerContinueCookie(): void {
  if (typeof document !== "undefined") {
    document.cookie = `${MESSENGER_CONTINUE_COOKIE}=1; Path=/; SameSite=Lax`;
  }
  const continueCookie = useCookie<string | null>(
    MESSENGER_CONTINUE_COOKIE,
    MESSENGER_COOKIE_OPTIONS
  );
  continueCookie.value = "1";
}

const MESSENGER_UA_PATTERN =
  /FBAN|FBAV|FB_IAB|FBIOS|FB4A|FBPN\/|FBMD\/|FBSN\/|FBBV\/|FBRV\/|FBOP\/|com\.facebook\.orca|com\.facebook\.mlite|com\.facebook\.katana|Orca-Android|Instagram|WhatsApp|Messenger|MicroMessenger|Snapchat|\bLine\/|;\s*wv\)/i;

/**
 * Detects whether the current user agent belongs to a messenger or in-app webview
 * (e.g. Meta Messenger, Facebook, Instagram, WhatsApp, Android WebView) where auth
 * state is isolated from the system browser and installed PWA.
 */
export function isMessengerWebView(userAgent: string): boolean {
  if (!userAgent) return false;
  if (/Capacitor/i.test(userAgent)) return false;
  return MESSENGER_UA_PATTERN.test(userAgent);
}

/**
 * Ensures redirectUrl stays a safe internal relative path and does not loop back
 * to the holding page itself.
 */
export function sanitizeRedirectUrl(raw: unknown): string {
  if (typeof raw !== "string") return "/";
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) {
    return "/";
  }
  if (
    raw === MESSENGER_HOLDING_PATH ||
    raw.startsWith(`${MESSENGER_HOLDING_PATH}?`) ||
    raw.startsWith(`${MESSENGER_HOLDING_PATH}#`)
  ) {
    return "/";
  }
  return raw;
}

/**
 * Builds an Android intent:// URL to force breaking out of in-app webviews into
 * the default browser on Android, or returns the original URL elsewhere.
 */
export function buildExternalBrowserUrl(
  fullUrl: string,
  userAgent: string
): { url: string; isIntent: boolean } {
  if (/Android/i.test(userAgent)) {
    try {
      const parsed = new URL(fullUrl);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        const scheme = parsed.protocol.slice(0, -1);
        return {
          url: `intent://${parsed.host}${parsed.pathname}${parsed.search}${parsed.hash}#Intent;scheme=${scheme};action=android.intent.action.VIEW;end`,
          isIntent: true,
        };
      }
    } catch {
      // Fall back to plain URL if parsing fails.
    }
  }
  return { url: fullUrl, isIntent: false };
}
