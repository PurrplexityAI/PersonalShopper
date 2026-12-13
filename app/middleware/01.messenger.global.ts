/*
  This middleware forms part of the authentication UX.
  Messenger web views prevent the user from re-using their existing PWA or browser authentication.
  Allowing the user to break out of their web view smooths the experience.
*/
import {
  hasMessengerContinueCookie,
  isMessengerWebView,
  MESSENGER_HOLDING_PATH,
} from "~~/app/utils/messenger";

export default defineNuxtRouteMiddleware((to) => {
  if (import.meta.server) return;
  if (to.path === MESSENGER_HOLDING_PATH || to.path === "/auth/callback") return;

  if (hasMessengerContinueCookie()) return;

  if (typeof navigator !== "undefined" && isMessengerWebView(navigator.userAgent)) {
    return navigateTo(
      {
        path: MESSENGER_HOLDING_PATH,
        query: { redirectUrl: to.fullPath },
      },
      { replace: true }
    );
  }
});
