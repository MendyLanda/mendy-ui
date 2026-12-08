import { expect, test, type Page } from "@playwright/test";

test.use({ baseURL: "http://127.0.0.1:8795" });

const rect = (page: Page, slot: string) =>
  page.locator(`[data-slot="${slot}"]`).evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    return { left, top, width, height };
  });

async function open(page: Page, dir: string, edge: boolean, radius?: string) {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto(`/?consumer&corners&dir=${dir}${edge ? "&edge" : ""}`);
  if (radius) await page.addStyleTag({ content: `:root { --radius: ${radius}; }` });
  await page
    .getByRole("button", { name: dir === "ltr" ? "Open filters" : "פתיחת מסננים", exact: true })
    .click();
  const list = page.locator('[data-slot="filter-menu-list"]');
  await expect(list.getByRole("button", { name: "Choice 1", exact: true })).toBeFocused();
  await expect(page.locator('[data-slot="filter-menu-editor"]')).toHaveCount(0);
  return list;
}

for (const dir of ["ltr", "rtl"]) {
  test(`${dir} menu at the inline-end edge opens editors at inline-start without moving the list`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Adjacent panels are desktop only");
    const list = await open(page, dir, true);
    const panel = page.locator('[data-slot="filter-menu-panel"]');
    await expect(panel).toHaveAttribute("data-editor-side", "start");
    const before = await rect(page, "filter-menu-list");
    // The search field sits against the viewport's inline-end edge.
    expect(dir === "ltr" ? 1280 - (before.left + before.width) : before.left).toBeLessThan(40);

    const first = await list.getByRole("button", { name: "Choice 1", exact: true }).boundingBox();
    const x = first!.x + first!.width / 2;
    await page.mouse.move(x, first!.y + first!.height / 2);
    const editor = page.locator('[data-slot="filter-menu-editor"]');
    await expect(editor.getByRole("searchbox")).toBeVisible();
    expect(await rect(page, "filter-menu-list")).toEqual(before);
    const opened = await rect(page, "filter-menu-editor");
    if (dir === "ltr") expect(opened.left + opened.width).toBeLessThanOrEqual(before.left + 1);
    else expect(opened.left).toBeGreaterThanOrEqual(before.left + before.width - 1);

    // Straight down the list, every row previews its editor and the last one stays selected.
    const lastRow = list.getByRole("button", { name: "מצב הפרויקט", exact: true });
    const last = await lastRow.boundingBox();
    await page.mouse.move(x, last!.y + last!.height / 2, { steps: 30 });
    await expect(lastRow).toHaveAttribute("aria-expanded", "true");
    await expect(lastRow).toBeFocused();
    expect(await rect(page, "filter-menu-list")).toEqual(before);

    // Arrow keys follow the editor's actual side.
    const toEditor = dir === "ltr" ? "ArrowLeft" : "ArrowRight";
    const toList = dir === "ltr" ? "ArrowRight" : "ArrowLeft";
    await page.keyboard.press(toList);
    await expect(lastRow).toBeFocused();
    await page.keyboard.press(toEditor);
    await expect(page.getByRole("menuitemradio", { name: "Active", exact: true })).toBeFocused();
    await page.keyboard.press(toList);
    await expect(lastRow).toBeFocused();
    expect(await rect(page, "filter-menu-list")).toEqual(before);
  });

  test(`${dir} inline-start editor squares the corners that meet the list`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Adjacent panels are desktop only");
    const list = await open(page, dir, true, "22px");
    const editor = page.locator('[data-slot="filter-menu-editor"]');
    const radii = () =>
      editor.evaluate((el) => {
        const css = getComputedStyle(el);
        return {
          facing: [parseFloat(css.borderStartEndRadius), parseFloat(css.borderEndEndRadius)],
          outer: [parseFloat(css.borderStartStartRadius), parseFloat(css.borderEndStartRadius)],
        };
      });
    await list.getByRole("button", { name: "Choice 1", exact: true }).click();
    await expect.poll(radii).toEqual({ facing: [20, 20], outer: [20, 20] });
    await list.getByRole("button", { name: "Choice 5", exact: true }).click();
    await expect.poll(radii).toEqual({ facing: [0, 0], outer: [20, 20] });
    await list.getByRole("button", { name: "מצב הפרויקט", exact: true }).click();
    await expect.poll(radii).toEqual({ facing: [0, 20], outer: [20, 20] });
  });

  test(`${dir} reopening after the search moves to the edge decides the side again`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Adjacent panels are desktop only");
    await open(page, dir, false);
    const panel = page.locator('[data-slot="filter-menu-panel"]');
    await expect(panel).toHaveAttribute("data-editor-side", "end");
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    // Like a sidebar folding: the search ends up against the viewport's inline-end edge.
    const trigger = page.getByRole("button", {
      name: dir === "ltr" ? "Open filters" : "פתיחת מסננים",
      exact: true,
    });
    await trigger.evaluate((button, ltr) => {
      const root = button.parentElement!.closest<HTMLElement>("[data-mendy-ui]")!;
      root.style.justifyContent = "flex-end";
      root.dir = ltr ? "ltr" : "rtl";
      root.parentElement!.dir = ltr ? "ltr" : "rtl";
    }, dir === "ltr");
    await trigger.click();
    await expect(panel).toHaveAttribute("data-editor-side", "start");
    const list = page.locator('[data-slot="filter-menu-list"]');
    const before = await rect(page, "filter-menu-list");
    await list.getByRole("button", { name: "Choice 5", exact: true }).hover();
    await expect(page.getByRole("menuitemradio", { name: "Option 1", exact: true })).toBeVisible();
    expect(await rect(page, "filter-menu-list")).toEqual(before);
  });

  test(`${dir} diagonal path into an inline-start editor keeps its row`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Adjacent panels are desktop only");
    const list = await open(page, dir, true);
    const row = list.getByRole("button", { name: "Choice 5", exact: true });
    const from = (await row.boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await expect(row).toHaveAttribute("aria-expanded", "true");
    const editor = await rect(page, "filter-menu-editor");
    const next = (await list.getByRole("button", { name: "Choice 6", exact: true }).boundingBox())!;
    // Cross the next row on the way to the editor's far side of the list.
    const target = {
      x: dir === "ltr" ? editor.left + editor.width - 20 : editor.left + 20,
      y: next.y + next.height,
    };
    await page.mouse.move(target.x, target.y, { steps: 12 });
    await page.waitForTimeout(400);
    await expect(row).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("menuitemradio", { name: "Option 2", exact: true })).toBeVisible();
  });

  test(`${dir} menu with room at inline-end keeps editors there`, async ({ page, isMobile }) => {
    test.skip(isMobile, "Adjacent panels are desktop only");
    const list = await open(page, dir, false);
    await expect(page.locator('[data-slot="filter-menu-panel"]')).toHaveAttribute(
      "data-editor-side",
      "end",
    );
    const before = await rect(page, "filter-menu-list");
    await list.getByRole("button", { name: "Choice 5", exact: true }).hover();
    await expect(page.getByRole("menuitemradio", { name: "Option 1", exact: true })).toBeVisible();
    expect(await rect(page, "filter-menu-list")).toEqual(before);
    const editor = await rect(page, "filter-menu-editor");
    if (dir === "ltr") expect(Math.abs(editor.left - (before.left + before.width))).toBeLessThan(2);
    else expect(Math.abs(editor.left + editor.width - before.left)).toBeLessThan(2);
    // 19rem plus the 1px that overlaps the list border, as in 0.6.0.
    expect(editor.width).toBeCloseTo(19 * 16 + 1, 0);
  });
}
