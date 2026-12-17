import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { defineVitestProject } from "@nuxt/test-utils/config";

const rootDir = fileURLToPath(new URL(".", import.meta.url));
const appDir = fileURLToPath(new URL("./app", import.meta.url));

export default defineConfig({
  test: {
    testTimeout: 20000,
    projects: [
      {
        resolve: {
          alias: {
            "~~": rootDir,
            "@@": rootDir,
            "~": appDir,
            "@": appDir,
          },
        },
        test: {
          name: "unit",
          include: ["test/unit/*.{test,spec}.ts"],
          environment: "node",
          sequence: { groupOrder: 0 },
        },
      },
      {
        test: {
          name: "e2e",
          include: ["test/e2e/*.{test,spec}.ts"],
          globalSetup: ["test/e2e/global-setup.ts"],
          environment: "node",
          sequence: { groupOrder: 2 },
        },
      },
      await defineVitestProject({
        test: {
          name: "nuxt",
          include: ["test/nuxt/*.{test,spec}.ts"],
          setupFiles: ["test/nuxt/setup.ts"],
          environment: "nuxt",
          maxWorkers: 2,
          sequence: { groupOrder: 1 },
        },
      }),
    ],
  },
});