import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { chromium } from "playwright-core";
import { loadEnv } from "vite";
import type { TestProject } from "vitest/node";

const LOGIN_PORT = 3001;
const LOGIN_HOST = "127.0.0.1";
const LOGIN_ORIGIN = `http://localhost:${LOGIN_PORT}`;

async function waitForReady(targetUrl: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(targetUrl, { signal: AbortSignal.timeout(3000) });
      if (res.ok) {
        const html = await res.text();
        if (!html.includes("__NUXT_LOADING__")) {
          return;
        }
      }
    } catch {
      // Server still starting
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`[e2e-auth] Timed out waiting for Nuxt server at ${targetUrl}`);
}

function stopProcessTree(pid: number | undefined): void {
  if (!pid) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" });
    return;
  }
  try {
    process.kill(pid, "SIGTERM");
  } catch {
    // Ignore if already exited
  }
}

/**
 * Performs a single Auth0 Universal Login flow on localhost:3001 in memory,
 * captures the resulting Auth0 localStorage cache entries, and provides them
 * to all E2E test workers via Vitest's in-memory IPC provide/inject mechanism.
 */
export async function setup(project: TestProject): Promise<void> {
  const loadedEnv = loadEnv("test", process.cwd(), "");
  for (const [key, value] of Object.entries(loadedEnv)) {
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }

  const email = process.env.TEST_AUTH_EMAIL?.trim();
  const password = process.env.TEST_AUTH_PASSWORD;
  if (!email || !password) {
    throw new Error(
      "[e2e-auth] TEST_AUTH_EMAIL and TEST_AUTH_PASSWORD must be set in .env.test (or environment variables) to run E2E tests."
    );
  }

  const nuxtBin = path.resolve("node_modules/nuxt/bin/nuxt.mjs");
  const nuxtArgs = [nuxtBin, "dev", "--port", String(LOGIN_PORT), "--host", LOGIN_HOST];
  if (fs.existsSync(path.resolve(".env.test"))) {
    nuxtArgs.push("--dotenv", ".env.test");
  }

  const serverProcess = spawn(process.execPath, nuxtArgs, {
    cwd: process.cwd(),
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      ...loadedEnv,
    },
  });

  const serverLogs: string[] = [];
  serverProcess.stdout?.on("data", (chunk: Buffer) => {
    serverLogs.push(chunk.toString());
  });
  serverProcess.stderr?.on("data", (chunk: Buffer) => {
    serverLogs.push(chunk.toString());
  });

  const browser = await chromium.launch({
    channel: "chromium",
    args: ["--log-level=3"],
  });

  try {
    try {
      await waitForReady(`${LOGIN_ORIGIN}/`, 60000);
    } catch (err) {
      throw new Error(
        `${(err as Error).message}\n--- server output ---\n${serverLogs.join("").slice(-2000)}`,
        { cause: err }
      );
    }

    const context = await browser.newContext();
    const page = await context.newPage();

    try {
      await page.goto(`${LOGIN_ORIGIN}/`);

      const usernameInput = page
        .locator("input[name=\"username\"], input[name=\"email\"], input#username")
        .first();
      await usernameInput.waitFor({ state: "visible", timeout: 30000 });
      await usernameInput.fill(email);

      const passwordInput = page
        .locator("input[name=\"password\"], input#password")
        .first();
      const submitBtn = page
        .locator("button[type=\"submit\"][name=\"action\"], button[type=\"submit\"]")
        .first();

      // Support both single-screen and identifier-first Auth0 Universal Login flows
      if (!(await passwordInput.isVisible())) {
        await submitBtn.click();
        await passwordInput.waitFor({ state: "visible", timeout: 15000 });
      }

      await passwordInput.fill(password);
      await submitBtn.click();

      // Wait until Auth0 callback finishes and index.vue resolves the household route,
      // guaranteeing both the ID token and API access token are cached in localStorage.
      await page.waitForURL(
        (target) =>
          target.origin === LOGIN_ORIGIN && target.pathname.startsWith("/household/"),
        { timeout: 30000 }
      );

      const localStorageEntries = await page.evaluate(() =>
        Object.entries(window.localStorage).filter(([key]) =>
          key.startsWith("@@auth0spajs@@")
        )
      );

      if (localStorageEntries.length === 0) {
        throw new Error(
          `[e2e-auth] Login reached ${page.url()}, but no @@auth0spajs@@ entries were found in localStorage.`
        );
      }

      project.provide("e2eAuthStorage", { localStorageEntries });
    } finally {
      await context.close();
    }
  } finally {
    await browser.close();
    stopProcessTree(serverProcess.pid);
  }
}
