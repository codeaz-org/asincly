import { expect, test, type Page } from "@playwright/test";
import { invitations, notifications } from "../src/db/schema";
import { seedOrgWithTeam, seedUserWithSession, setUserName, signInAs, testDb } from "./fixtures";

/** Clicks a submit button while its request is held, and expects it locked until the action finishes. */
async function expectLockedWhileSaving(page: Page, name: string, scope = page.locator("body")) {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let posts = 0;
  await page.route("**/*", async (route) => {
    if (route.request().method() !== "POST" || !route.request().headers()["next-action"]) return route.fallback();
    posts++;
    await held;
    await route.continue();
  });
  const button = scope.getByRole("button", { name });
  await button.click();
  await expect(button).toBeDisabled();
  await expect(button).toHaveAttribute("aria-busy", "true");
  await button.click({ force: true });
  expect(posts).toBe(1);
  release();
}

test("sign-in locks the button while the link is sent", async ({ page }) => {
  await page.goto("/sign-in", { waitUntil: "networkidle" });
  await page.getByLabel("Work email").fill(`pending-${Date.now()}@e2e.local`);
  await expectLockedWhileSaving(page, "Email me a link");
  await expect(page.getByRole("button", { name: "Email me a link" })).toHaveCount(0);
});

test("joining a team locks the button until the team opens", async ({ page, context }) => {
  const owner = await seedUserWithSession("pending-owner");
  const { org, team } = await seedOrgWithTeam(owner.user.id);
  const invitee = await seedUserWithSession("pending-invitee");
  await testDb.insert(invitations).values({
    teamId: team.id,
    email: invitee.user.email,
    invitedByUserId: owner.user.id,
    expiresAt: new Date(Date.now() + 24 * 3600 * 1000),
  });
  await signInAs(context, invitee.sessionToken);
  await page.goto("/invites", { waitUntil: "networkidle" });
  await expectLockedWhileSaving(page, `Join ${team.name}`);
  await page.waitForURL(new RegExp(`/${org.slug}/${team.slug}$`));
});

test("saving the profile locks the button, then frees it", async ({ page, context }) => {
  const { sessionToken } = await seedUserWithSession("pending-profile");
  await signInAs(context, sessionToken);
  await page.goto("/account", { waitUntil: "networkidle" });
  await page.getByLabel("Name").fill("Mara");
  await expectLockedWhileSaving(page, "Save", page.locator("form").filter({ has: page.locator("#name") }));
  await expect(page.locator("form").filter({ has: page.locator("#name") }).getByRole("button", { name: "Save" })).toBeEnabled();
  await page.reload();
  await expect(page.getByLabel("Name")).toHaveValue("Mara");
});

test("the name banner and the inbox lock their buttons", async ({ page, context }) => {
  const { user, sessionToken } = await seedUserWithSession("pending-shell");
  const { org, team } = await seedOrgWithTeam(user.id);
  await signInAs(context, sessionToken);
  await page.goto(`/${org.slug}/${team.slug}`, { waitUntil: "networkidle" });
  await page.getByLabel("What should teammates call you?").fill("Mara");
  await expectLockedWhileSaving(page, "Save");
  await expect(page.getByLabel("What should teammates call you?")).toHaveCount(0);

  await setUserName(user.id, "Mara");
  await testDb.insert(notifications).values({ userId: user.id, teamId: team.id, type: "nudged", title: "Time to check in" });
  await page.unrouteAll();
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("button", { name: /inbox/i }).first().click();
  await expectLockedWhileSaving(page, "Mark all read");
  await expect(page.getByRole("button", { name: "Mark all read" })).toHaveCount(0);
});
