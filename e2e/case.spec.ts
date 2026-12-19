import { expect, test, type Page } from "@playwright/test";

const SHOTS = process.env.SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }); };
const clock = (page: Page) => page.getByTestId("clock");

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("favicon")) errors.push(m.text()); });
  (page as any).__errors = errors;
});
test.afterEach(async ({ page }) => { expect((page as any).__errors, "nothing was logged as an error").toEqual([]); });

test("a full case, start to debrief, with no model", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "LubDub" })).toBeVisible();
  await shot(page, "01-start");
  await page.getByRole("link", { name: "Go straight to the first patient" }).click();

  // The brief never names the diagnosis.
  await expect(page.getByRole("heading", { name: "Ramesh, 58, male" })).toBeVisible();
  await expect(page.getByText(/heart attack/i)).toHaveCount(0);
  await shot(page, "05-brief");
  await page.getByRole("button", { name: /Start the consultation/ }).click();

  // Ask: a composed screen offers questions; tapping one is answered and saved.
  await expect(page.getByRole("heading", { name: "Start with" })).toBeVisible();
  await expect(clock(page)).toHaveText("00:00");
  await page.getByRole("button", { name: "Does it go anywhere else?" }).click();
  await expect(page.getByRole("heading", { name: /Down my left arm/ })).toBeVisible();
  await expect(page.getByText("◆ Abnormal · saved to notes")).toBeVisible();
  await expect(clock(page)).toHaveText("00:01");
  await expect(page.getByRole("button", { name: "Does it go anywhere else?" })).toHaveCount(0);
  await shot(page, "06-ask");

  // A question typed in the student's own words finds the stored fact.
  await page.getByLabel("Ask in your own words").fill("are you a smoker?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByRole("heading", { name: /packet a day/ })).toBeVisible();
  await expect(page.getByText("You asked · “are you a smoker?”")).toBeVisible();
  // One that matches nothing is not answered with an invented fact.
  await page.getByLabel("Ask in your own words").fill("what is your favourite film?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByText("Nothing new for your notes")).toBeVisible();
  // The person who came with him can be asked too.
  await page.getByRole("button", { name: "His son" }).click();
  await page.getByRole("button", { name: "What did you see happen?" }).click();
  await expect(page.getByText(/His son says/)).toBeVisible();
  await expect(clock(page)).toHaveText("00:04");

  // Examine: a finding, with a sound to play.
  await page.getByRole("link", { name: /Examine/ }).click();
  await page.getByRole("button", { name: "Look", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Pale, sweating/ })).toBeVisible();
  await page.getByRole("button", { name: "Heart", exact: true }).click();
  await page.getByRole("button", { name: "Listen", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Fast, regular/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Play fast heart sounds" })).toBeVisible();
  await shot(page, "07-examine");

  // Tests: order three, on the case clock.
  await page.getByRole("link", { name: /Order tests/ }).click();
  for (const t of ["Heart tracing", "Blood test for heart damage", "Chest X-ray"]) await page.getByRole("button", { name: `Add ${t}` }).click();
  await shot(page, "08-tests");
  await page.getByRole("button", { name: "Order 3 tests →" }).click();
  await expect(page.getByText(/Heart tracing is next, in 5 minutes/)).toBeVisible();
  await page.getByRole("button", { name: /Wait for it/ }).click();
  await expect(page.getByRole("img", { name: /Heart tracing, regular/ })).toBeVisible();
  await expect(page.getByText(/lower wall/).first()).toBeVisible();
  await page.getByRole("button", { name: /Wait for it/ }).click();
  await page.getByRole("button", { name: /Wait for it/ }).click();
  await expect(page.getByText("860")).toBeVisible();
  await expect(page.getByRole("img", { name: "Drawing of the chest" })).toBeVisible();
  // A hard word explains itself.
  await page.getByRole("button", { name: "lower wall" }).click();
  await expect(page.getByText(/the underside of the heart/)).toBeVisible();
  await shot(page, "09-results");

  // Notes: suspect something and tag a finding to it.
  await page.getByRole("link", { name: /Notes/ }).click();
  await page.getByRole("button", { name: "Add a suspicion" }).click();
  await page.getByRole("button", { name: "Heart attack" }).click();
  await page.getByRole("button", { name: "Tag" }).first().click();
  await page.getByRole("button", { name: "Supports Heart attack" }).click();
  await expect(page.getByText("1 supports").first()).toBeVisible();
  await shot(page, "10-notes");

  // Decide.
  await page.getByRole("link", { name: "Ready to decide →" }).click();
  await expect(page.getByRole("radio", { name: "Heart attack" })).toBeChecked();
  await page.getByRole("checkbox", { name: /Heart tracing: changes/ }).check();
  await page.getByRole("checkbox", { name: /Blood test for heart damage/ }).check();
  await page.getByLabel("Search treatments").fill("aspirin");
  await page.getByRole("button", { name: /^Aspirin/ }).click();
  await page.getByRole("button", { name: "Give now" }).click();
  await expect(page.getByText(/Given at 00:/)).toBeVisible();
  await page.getByLabel("Search treatments").fill("blocked artery");
  await page.getByRole("button", { name: /Urgent procedure to open/ }).click();
  await page.getByRole("radio", { name: "Admit" }).check();
  await shot(page, "11-decide");
  await page.getByRole("button", { name: "Confirm my decision →" }).click();
  await page.getByRole("button", { name: "Yes, confirm →" }).click();

  // Close: a strong handover gets a ready reply.
  await expect(page.getByRole("heading", { name: "Hand over to the receiving team" })).toBeVisible();
  await page.getByRole("button", { name: /He is having a heart attack/ }).click();
  await page.getByRole("button", { name: /Heavy chest pain going to his left arm/ }).click();
  await page.getByRole("button", { name: /The heart tracing shows a heart attack/ }).click();
  await page.getByRole("button", { name: /He has had aspirin/ }).click();
  await expect(page.getByText("“Understood. We are ready for him.”")).toBeVisible();
  await shot(page, "12-close");
  await page.getByRole("button", { name: /Finish · see how you did/ }).click();

  // Debrief: a mark, the areas, the explanation, the timeline.
  await expect(page.getByRole("heading", { name: "You caught it in time" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Four areas" })).toBeVisible();
  await expect(page.getByText("The diagnosis · Heart attack")).toBeVisible();
  await expect(page.getByText("Chest X-ray").first()).toBeVisible();
  const total = Number(await page.getByRole("img", { name: /out of 100/ }).getAttribute("aria-label").then((s) => s!.split(" ")[0]));
  expect(total).toBeGreaterThan(60);
  expect(total).toBeLessThan(100);
  await shot(page, "13-debrief");

  // Expert replay marks what was done and what was missed.
  await page.getByRole("link", { name: /Watch how an expert ran it/ }).click();
  await expect(page.getByText(/You did this at 00:/).first()).toBeVisible();
  await shot(page, "14-replay");

  // The profile remembers the attempt; behind the scenes shows the code of each screen.
  await page.getByRole("link", { name: "Profile" }).click();
  await expect(page.getByText("1 attempt so far")).toBeVisible();
  await shot(page, "15-profile");
  await page.getByRole("link", { name: "Behind the scenes" }).click();
  await expect(page.locator("pre.code")).toContainText("root = Stage(");
  await expect(page.getByText(/built-in composer is writing the screens/)).toBeVisible();
  await shot(page, "18-behind");

  // The case list now shows the best score, and a reload keeps everything.
  await page.goto("/#/cases");
  await expect(page.getByText("best score")).toBeVisible();
  await page.reload();
  await expect(page.getByText("best score")).toBeVisible();
  await shot(page, "03-cases");
});

test("the patient gets worse when the critical step is late, and an unsafe plan is capped", async ({ page }) => {
  await page.goto("/#/brief/ramesh");
  await page.getByRole("button", { name: /Start the consultation/ }).click();
  await expect(page.getByRole("heading", { name: "Start with" })).toBeVisible();
  for (let i = 0; i < 20; i++) await page.getByRole("button", { name: "Recheck" }).click();
  await expect(page.getByText("Getting worse")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: /greyer and more breathless/ })).toBeVisible();
  await page.getByRole("link", { name: /Decide/ }).click();
  await page.getByRole("radio", { name: "Acid reflux" }).check();
  await page.getByLabel("Search treatments").fill("antacid");
  await page.getByRole("button", { name: /^Antacid/ }).click();
  await page.getByRole("radio", { name: "Send home" }).check();
  await page.getByRole("button", { name: "Confirm my decision →" }).click();
  await page.getByRole("button", { name: "Yes, confirm →" }).click();
  await page.getByRole("button", { name: /Finish · see how you did/ }).click();
  await expect(page.getByRole("heading", { name: "Not safe this time" })).toBeVisible();
  await expect(page.getByText("You chose · Acid reflux")).toBeVisible();
  const total = Number(await page.getByRole("img", { name: /out of 100/ }).getAttribute("aria-label").then((s) => s!.split(" ")[0]));
  expect(total).toBeLessThanOrEqual(50);
});

test("every case opens, and the clinic, hints, levels and themes work", async ({ page }) => {
  for (const [id, name] of [["meera", "Meera"], ["arjun", "Arjun"], ["lakshmi", "Lakshmi"], ["kabir", "Kabir"], ["savitri", "Savitri"]]) {
    await page.goto(`/#/brief/${id}`);
    await page.getByRole("button", { name: /Start the consultation/ }).click();
    await expect(page.getByRole("heading", { name: "Start with" })).toBeVisible();
    await page.locator(".qgrid .q").first().click();
    await expect(page.getByText(new RegExp(`${name} says|says`)).first()).toBeVisible();
    await page.getByRole("link", { name: /Order tests/ }).click();
    await page.getByRole("button", { name: /^Add / }).first().click();
    await page.getByRole("button", { name: /Order 1 test/ }).click();
    await page.getByRole("button", { name: /Wait for it/ }).click();
    await expect(page.locator(".stage .card").first()).toBeVisible();
  }
  // A hint costs points and never names the diagnosis.
  await page.goto("/#/play/ask");
  await page.getByRole("button", { name: /Get a hint/ }).click();
  await expect(page.getByRole("heading", { name: "A nudge from your senior" })).toBeVisible();
  await expect(page.getByText("Hints used 1")).toBeVisible();
  await expect(page.getByText(/stroke/i)).toHaveCount(0);

  // The clinic: walk with the arrows and the nearest patient changes.
  await page.goto("/#/clinic");
  await expect(page.getByRole("heading", { name: /, \d+/ }).first()).toBeVisible();
  // The clinic is a 3D model: dragging turns it, and clicking the floor walks there.
  const model = page.getByTestId("clinic-3d");
  await expect(model.locator("canvas")).toBeVisible();
  const box = (await model.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 200, box.y + box.height / 2 - 40, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole("heading", { name: "Ramesh, 58" })).toBeVisible(); // turning the view moves nobody
  await page.getByRole("button", { name: "Reset the view" }).click();
  for (let i = 0; i < 12; i++) await page.getByRole("button", { name: "Walk right" }).click();
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Walk up" }).click();
  await expect(page.getByRole("heading", { name: "Kabir, 21" })).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/02-clinic.png`, fullPage: true });

  // Exam level: no suggested questions and no hints.
  await page.getByRole("button", { name: "Exam", exact: true }).click();
  await page.getByRole("link", { name: "Go to this patient →" }).click();
  await page.getByRole("button", { name: /Start the consultation/ }).click();
  await expect(page.getByText(/no suggested questions/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Get a hint/ })).toHaveCount(0);

  // Day clinic theme.
  await page.goto("/#/settings");
  await page.getByRole("button", { name: "Day clinic · light" }).click();
  await expect(page.locator(".app.th-day")).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/19-settings-day.png`, fullPage: true });
  await page.goto("/#/play/ask");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/06-ask-day.png`, fullPage: true });
});

test("an emergency shift: one clock for everyone", async ({ page }) => {
  await page.goto("/#/shift");
  await page.getByRole("button", { name: /Start the shift/ }).click();
  await expect(page.getByRole("heading", { name: "Emergency bay" })).toBeVisible();
  await expect(page.getByText("1 here · more arriving")).toBeVisible();

  // See the first patient and order a test that takes five minutes.
  await page.getByRole("button", { name: "See now" }).click();
  await expect(page.getByRole("heading", { name: "Start with" })).toBeVisible();
  await page.getByRole("link", { name: /Order tests/ }).click();
  await page.getByRole("button", { name: "Add Heart tracing" }).click();
  await page.getByRole("button", { name: /Order 1 test/ }).click();
  await page.getByRole("link", { name: /Back to the emergency bay/ }).click();
  await expect(page.getByText("Waiting for results")).toBeVisible();
  await expect(page.getByRole("button", { name: /Heart tracing · Ramesh/ })).toContainText("5 min");

  // Time spent with a second patient passes for the first: his tracing comes back meanwhile.
  await page.getByRole("button", { name: "See", exact: true }).click();
  await expect(page.getByText("Arjun, 19").first()).toBeVisible();
  for (let i = 0; i < 5; i++) { await page.locator(".qgrid .q").first().click(); await expect(page.getByTestId("clock")).toHaveText(`00:0${i + 2}`); }
  await expect(page.getByRole("status").filter({ hasText: /is getting worse|is ready/ })).toHaveCount(0);
  await page.getByRole("link", { name: /Back to the emergency bay/ }).click();
  await expect(page.getByText("Results ready")).toBeVisible();
  await expect(page.getByText("4 here · more arriving")).toBeVisible();

  // A critical patient nobody has seen raises the alarm.
  await page.getByRole("button", { name: "Let 5 minutes pass" }).click();
  await expect(page.getByRole("alert")).toContainText(/Kabir is still waiting/);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/04-shift.png`, fullPage: true });

  // Finish the first patient; he comes back to the bay marked.
  await page.getByRole("button", { name: /Heart tracing · Ramesh/ }).click();
  await page.getByRole("link", { name: /Decide/ }).click();
  await page.getByRole("radio", { name: "Heart attack" }).check();
  for (const [s, n] of [["aspirin", /^Aspirin/], ["blocked artery", /Urgent procedure/]] as const) { await page.getByLabel("Search treatments").fill(s); await page.getByRole("button", { name: n }).click(); }
  await page.getByRole("radio", { name: "Admit" }).check();
  await page.getByRole("button", { name: "Confirm my decision →" }).click();
  await page.getByRole("button", { name: "Yes, confirm →" }).click();
  for (const n of [/He is having a heart attack/, /Heavy chest pain going/, /The heart tracing shows/, /He has had aspirin/]) await page.getByRole("button", { name: n }).click();
  await page.getByRole("button", { name: /Finish · see how you did/ }).click();
  await expect(page.getByRole("heading", { name: "Four areas" })).toBeVisible();
  await page.getByRole("link", { name: /Back to the emergency bay/ }).click();
  await expect(page.getByText(/Marked \d+/)).toBeVisible();
  await expect(page.getByText(/1 of 6 patients marked/)).toBeVisible();
});
