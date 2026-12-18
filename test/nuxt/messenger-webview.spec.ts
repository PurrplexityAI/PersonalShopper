import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mockNuxtImport, mountSuspended } from "@nuxt/test-utils/runtime";
import UsingMessengerPage from "~~/app/pages/system/using-messenger.vue";
import messengerMiddleware from "~~/app/middleware/01.messenger.global";
import {
  buildExternalBrowserUrl,
  hasMessengerContinueCookie,
  isMessengerWebView,
  MESSENGER_CONTINUE_COOKIE,
  sanitizeRedirectUrl,
  setMessengerContinueCookie,
} from "~~/app/utils/messenger";

const { navigateToMock } = vi.hoisted(() => ({
  navigateToMock: vi.fn(),
}));

mockNuxtImport("navigateTo", () => navigateToMock);

const ANDROID_MESSENGER_UA =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/116.0.0.0 Mobile Safari/537.36 [FBAN/MessengerForAndroid;FBAV/420.0.0.0;]";
const IOS_INSTAGRAM_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21A329 Instagram 301.0.0.15.109";
const WHATSAPP_UA =
  "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/116.0.0.0 Mobile Safari/537.36 WhatsApp/2.23.20.76";
const CHROME_MOBILE_UA =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";

describe("messenger webview utilities", () => {
  it("detects Meta/Facebook, Messenger, Instagram, WhatsApp, and Android WebViews", () => {
    expect(isMessengerWebView(ANDROID_MESSENGER_UA)).toBe(true);
    expect(isMessengerWebView(IOS_INSTAGRAM_UA)).toBe(true);
    expect(isMessengerWebView(WHATSAPP_UA)).toBe(true);
    expect(isMessengerWebView("Mozilla/5.0 [FB_IAB/FB4A;FBAV/400.0.0.0;]")).toBe(true);
    expect(isMessengerWebView("Mozilla/5.0 [FBPN/com.facebook.orca;FBMD/Pixel;]")).toBe(true);
    expect(
      isMessengerWebView(
        "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36"
      )
    ).toBe(true);
  });

  it("does not flag standard mobile or desktop browsers", () => {
    expect(isMessengerWebView(CHROME_MOBILE_UA)).toBe(false);
    expect(
      isMessengerWebView(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
      )
    ).toBe(false);
    expect(isMessengerWebView("")).toBe(false);
  });

  it("sanitizes redirectUrl to safe internal relative paths", () => {
    expect(sanitizeRedirectUrl("/join/abc?foo=1")).toBe("/join/abc?foo=1");
    expect(sanitizeRedirectUrl("https://evil.example/phish")).toBe("/");
    expect(sanitizeRedirectUrl("//evil.example/phish")).toBe("/");
    expect(sanitizeRedirectUrl("/system/using-messenger?redirectUrl=%2F")).toBe("/");
    expect(sanitizeRedirectUrl(undefined)).toBe("/");
  });

  it("builds Android intent:// URLs on Android and leaves non-Android URLs intact", () => {
    expect(
      buildExternalBrowserUrl("https://shop.example.com/join/123?x=1", ANDROID_MESSENGER_UA)
    ).toEqual({
      url: "intent://shop.example.com/join/123?x=1#Intent;scheme=https;action=android.intent.action.VIEW;end",
      isIntent: true,
    });

    expect(
      buildExternalBrowserUrl("https://shop.example.com/join/123", IOS_INSTAGRAM_UA)
    ).toEqual({
      url: "https://shop.example.com/join/123",
      isIntent: false,
    });
  });
});

describe("01.messenger.global middleware", () => {
  const originalUserAgent = navigator.userAgent;

  function setUserAgent(ua: string) {
    Object.defineProperty(navigator, "userAgent", {
      value: ua,
      configurable: true,
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    document.cookie = `${MESSENGER_CONTINUE_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
    navigateToMock.mockResolvedValue(false);
  });

  afterEach(() => {
    setUserAgent(originalUserAgent);
  });

  it("redirects messenger webviews to /system/using-messenger with redirectUrl", async () => {
    setUserAgent(ANDROID_MESSENGER_UA);
    const router = useRouter();
    const to = router.resolve("/join/invite-42?ref=chat");

    const result = await messengerMiddleware(to, router.resolve("/"));

    expect(navigateToMock).toHaveBeenCalledWith(
      {
        path: "/system/using-messenger",
        query: { redirectUrl: "/join/invite-42?ref=chat" },
      },
      { replace: true }
    );
    expect(result).toBe(false);
  });

  it("allows navigation when ps_messenger_continue session cookie is set", async () => {
    setUserAgent(ANDROID_MESSENGER_UA);
    setMessengerContinueCookie();
    const router = useRouter();

    const result = await messengerMiddleware(
      router.resolve("/join/invite-42"),
      router.resolve("/")
    );

    expect(navigateToMock).not.toHaveBeenCalled();
    expect(result).toBeUndefined();
  });

  it("exempts /system/using-messenger and /auth/callback", async () => {
    setUserAgent(ANDROID_MESSENGER_UA);
    const router = useRouter();

    await messengerMiddleware(
      router.resolve("/system/using-messenger?redirectUrl=%2F"),
      router.resolve("/")
    );
    await messengerMiddleware(
      router.resolve("/auth/callback?code=abc&state=xyz"),
      router.resolve("/")
    );

    expect(navigateToMock).not.toHaveBeenCalled();
  });

  it("passes through normal browser user agents", async () => {
    setUserAgent(CHROME_MOBILE_UA);
    const router = useRouter();

    const result = await messengerMiddleware(router.resolve("/"), router.resolve("/"));

    expect(navigateToMock).not.toHaveBeenCalled();
    expect(result).toBeUndefined();
  });
});

describe("/system/using-messenger page", () => {
  const originalUserAgent = navigator.userAgent;

  beforeEach(() => {
    vi.clearAllMocks();
    document.cookie = `${MESSENGER_CONTINUE_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
    navigateToMock.mockResolvedValue(undefined);
    Object.defineProperty(navigator, "userAgent", {
      value: IOS_INSTAGRAM_UA,
      configurable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(navigator, "userAgent", {
      value: originalUserAgent,
      configurable: true,
    });
  });

  it("renders the holding message and both stacked action buttons", async () => {
    const wrapper = await mountSuspended(UsingMessengerPage, {
      route: "/system/using-messenger?redirectUrl=%2Fjoin%2Fabc",
    });

    expect(wrapper.text()).toContain(
      "Looks like you're opening Personal Shopper from your messenger. Would you like to open in your browser for the best experience?"
    );
    expect(wrapper.text()).toContain("Open in browser");
    expect(wrapper.text()).toContain("Continue here");
  });

  it("sets session cookie and navigates to sanitized redirectUrl on Continue here", async () => {
    const wrapper = await mountSuspended(UsingMessengerPage, {
      route: "/system/using-messenger?redirectUrl=%2Fjoin%2Fabc%3Ffoo%3D1",
    });

    const continueBtn = wrapper.findAll("button").find((b) => b.text().includes("Continue here"));
    expect(continueBtn).toBeDefined();
    await continueBtn!.trigger("click");

    expect(hasMessengerContinueCookie()).toBe(true);
    expect(navigateToMock).toHaveBeenCalledWith("/join/abc?foo=1", { replace: true });
  });

  it("sets session cookie failsafe and falls back to navigateTo if window.open is blocked", async () => {
    const openSpy = vi.spyOn(window, "open").mockReturnValue(null);

    const wrapper = await mountSuspended(UsingMessengerPage, {
      route: "/system/using-messenger?redirectUrl=%2Fjoin%2Fabc",
    });

    const openBtn = wrapper.findAll("button").find((b) => b.text().includes("Open in browser"));
    expect(openBtn).toBeDefined();
    await openBtn!.trigger("click");

    expect(hasMessengerContinueCookie()).toBe(true);
    expect(openSpy).toHaveBeenCalledWith(
      `${window.location.origin}/join/abc`,
      "_blank",
      "noopener,noreferrer"
    );
    expect(navigateToMock).toHaveBeenCalledWith("/join/abc", { replace: true });
  });
});
