import { ref } from "vue";
import { vi } from "vitest";
import { mockNuxtImport } from "@nuxt/test-utils/runtime";
import { redirectToLogin } from "~~/app/composables/useAuthSession";

export const mockAuthState = {
  isAuthenticated: ref(true),
  isLoading: ref(false),
  user: ref({ sub: "auth0|test-user" }),
  error: ref<Error | null>(null),
  getAccessTokenSilently: vi.fn().mockResolvedValue("test-access-token"),
  redirectToLogin: (target?: string) => redirectToLogin(target),
  logout: vi.fn(),
};

mockNuxtImport("useAuthSession", () => () => mockAuthState);
