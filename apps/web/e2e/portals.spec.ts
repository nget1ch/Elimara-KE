import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

function loadE2eEnv() {
  const envPath = resolve(import.meta.dirname, "../.env.e2e.local");
  if (!existsSync(envPath)) return;
  const content = readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    const value = line.slice(eqIndex + 1).trim();
    if (!process.env[key] && value) {
      process.env[key] = value;
    }
  }
}

loadE2eEnv();

interface PortalTestAccount {
  email: string;
  passwordEnvVar: string;
  expectedPath: string;
  portalName: string;
  portalHeading: string;
}

const testAccounts: PortalTestAccount[] = [
  {
    email: process.env.E2E_DEAN_EMAIL || "dean@elimara.dev",
    passwordEnvVar: "E2E_DEAN_PASSWORD",
    expectedPath: "/academics",
    portalName: "Academic Portal",
    portalHeading: "Academic Portal",
  },
  {
    email: process.env.E2E_LIBRARIAN_EMAIL || "librarian@elimara.dev",
    passwordEnvVar: "E2E_LIBRARIAN_PASSWORD",
    expectedPath: "/library",
    portalName: "Library Portal",
    portalHeading: "Library",
  },
  {
    email: process.env.E2E_FINANCE_EMAIL || "finance@elimara.dev",
    passwordEnvVar: "E2E_FINANCE_PASSWORD",
    expectedPath: "/finance",
    portalName: "Finance Portal",
    portalHeading: "Finance",
  },
  {
    email: process.env.E2E_TEACHER_EMAIL || "teacher@elimara.dev",
    passwordEnvVar: "E2E_TEACHER_PASSWORD",
    expectedPath: "/teacher",
    portalName: "Teaching Portal",
    portalHeading: "Teaching",
  },
  {
    email: process.env.E2E_PARENT_EMAIL || "parent@elimara.dev",
    passwordEnvVar: "E2E_PARENT_PASSWORD",
    expectedPath: "/parent",
    portalName: "Parent Portal",
    portalHeading: "Parent",
  },
];

/**
 * Shared test logic for portal landing verification.
 * Verifies that a user lands on the correct portal after login,
 * refresh preserves the portal, and logout returns to login page.
 */
async function testPortalLanding(
  page: Page,
  account: PortalTestAccount,
  password: string,
) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const serverErrors: string[] = [];

  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });
  page.on("console", (message) => {
    if (message.type() === "error") {
      consoleErrors.push(message.text());
    }
  });
  page.on("response", (response) => {
    if (response.status() >= 500) {
      serverErrors.push(`${response.status()} ${response.url()}`);
    }
  });

  // Navigate to login
  await page.goto("/login");
  await expect(page.getByText("Sign in to Elimara")).toBeVisible();

  // Fill login form
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();

  // Verify landing on correct portal (not generic /dashboard)
  await expect(page).toHaveURL(new RegExp(`${account.expectedPath}$`));
  await expect(page.getByText(account.portalHeading)).toBeVisible({ timeout: 5000 });
  await expect(page.getByText("Welcome to your school workspace")).toHaveCount(0);

  // Verify refresh preserves portal
  await page.reload();
  await expect(page).toHaveURL(new RegExp(`${account.expectedPath}$`));
  await expect(page.getByText(account.portalHeading)).toBeVisible({ timeout: 5000 });

  // Verify logout returns to login
  await page.getByRole("button", { name: "Sign Out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText("Sign in to Elimara")).toBeVisible();

  // Verify no errors
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
  expect(serverErrors).toEqual([]);
}

test.describe("Portal Landing real browser acceptance", () => {
  for (const account of testAccounts) {
    const password = process.env[account.passwordEnvVar];

    test(`${account.portalName}: User signs in, lands on ${account.expectedPath}, refreshes, and signs out`, async ({
      page,
    }) => {
      test.skip(
        !password,
        `${account.passwordEnvVar} is not set in apps/web/.env.e2e.local or environment`,
      );

      await testPortalLanding(page, account, password);
    });
  }
});
