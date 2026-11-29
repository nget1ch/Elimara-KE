import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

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

const deanEmail = process.env.E2E_DEAN_EMAIL || "dean@elimara.dev";
const deanPassword = process.env.E2E_DEAN_PASSWORD;

test.describe("Academic Portal real browser acceptance", () => {
  test("Dean signs in, lands directly on /academics, navigates sidebar, refreshes, and signs out cleanly", async ({
    page,
  }) => {
    test.skip(
      !deanPassword,
      "E2E_DEAN_PASSWORD is not set in apps/web/.env.e2e.local or environment",
    );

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

    await page.goto("/login");
    await expect(page.getByText("Sign in to Elimara")).toBeVisible();

    await page.getByLabel("Email").fill(deanEmail);
    await page.getByLabel("Password").fill(deanPassword!);
    await page.getByRole("button", { name: "Sign in" }).click();

    // Must land directly on /academics (not generic /dashboard)
    await expect(page).toHaveURL(/\/academics$/);
    await expect(page.getByText("Academic Portal")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Academic Portal" })).toBeVisible();
    await expect(page.getByText("Welcome to your school workspace")).toHaveCount(0);

    // Sidebar navigation works
    const organisationButton = page.getByRole("button", { name: "Academic Organisation" });
    await expect(organisationButton).toBeVisible();
    await organisationButton.click();
    await expect(organisationButton).toHaveClass(/bg-primary/);

    // Browser refresh preserves /academics and Academic Portal layout
    await page.reload();
    await expect(page).toHaveURL(/\/academics$/);
    await expect(page.getByText("Academic Portal")).toBeVisible();

    // Sign out returns to /login
    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText("Sign in to Elimara")).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });
});
