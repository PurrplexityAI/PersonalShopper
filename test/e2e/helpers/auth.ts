import { inject } from "vitest";
import type { BrowserContext, BrowserContextOptions, Page } from "playwright-core";
import { getBrowser, url, waitForHydration, type GotoOptions, type NuxtPage } from "@nuxt/test-utils/e2e";

export interface E2EAuthStorage {
  localStorageEntries: Array<[string, string]>;
}

declare module "vitest" {
  export interface ProvidedContext {
    e2eAuthStorage?: E2EAuthStorage;
  }
}

/**
 * Retrieves the Auth0 localStorage entries captured once during E2E globalSetup.
 */
export function getE2EAuthStorage(): E2EAuthStorage {
  const authStorage = inject("e2eAuthStorage");
  if (!authStorage || authStorage.localStorageEntries.length === 0) {
    throw new Error(
      "[e2e-auth] Missing authenticated storage state from globalSetup. Ensure TEST_AUTH_EMAIL and TEST_AUTH_PASSWORD are configured in .env.test."
    );
  }
  return authStorage;
}

/**
 * Seeds Auth0's cached localStorage entries into a Playwright BrowserContext
 * before any page script executes, regardless of the test server's random port.
 */
export async function applyAuthToContext(
  context: BrowserContext,
  authStorage: E2EAuthStorage = getE2EAuthStorage()
): Promise<void> {
  await context.addInitScript((entries: Array<[string, string]>) => {
    for (const [key, value] of entries) {
      if (window.localStorage.getItem(key) === null) {
        window.localStorage.setItem(key, value);
      }
    }
  }, authStorage.localStorageEntries);
}

/**
 * Creates a Playwright page pre-seeded with the authenticated Auth0 session.
 * Mirrors @nuxt/test-utils/e2e's createPage hydration behavior while injecting
 * localStorage state into the isolated browser context before the first navigation.
 */
export async function createAuthenticatedPage(
  path?: string,
  options?: BrowserContextOptions
): Promise<NuxtPage> {
  const browser = await getBrowser();
  const context = await browser.newContext(options);
  await applyAuthToContext(context);

  const page = await context.newPage();
  const rawGoto = page.goto.bind(page);

  const nuxtPage = page as unknown as NuxtPage;
  nuxtPage.goto = async (targetUrl: string, gotoOptions?: GotoOptions) => {
    const waitUntil = gotoOptions?.waitUntil;
    const forwardedOptions = { ...gotoOptions } as Parameters<Page["goto"]>[1] & {
      waitUntil?: string;
    };
    if (waitUntil && ["hydration", "route"].includes(waitUntil)) {
      delete forwardedOptions.waitUntil;
    }
    const response = await rawGoto(targetUrl, forwardedOptions);
    await waitForHydration(page, targetUrl, waitUntil);
    return response;
  };

  if (path) {
    await nuxtPage.goto(
      url(path),
      options?.javaScriptEnabled === false ? {} : { waitUntil: "hydration" }
    );
  }

  return nuxtPage;
}
