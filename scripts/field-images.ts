// The pictures of docs/guide/field-types.md, one for each field of the sample
// form sample/rich-issue-forms/site/field-types.yaml:
//
//   npm run field-images             takes every picture
//   npm run field-images -- <name>…  takes only those of the named fields
//
// It serves the sample with the prebuilt site generator, fills in each field in
// Chromium, and writes docs/images/field-types/<name>.png. After a change under
// src/, run `npm run build` first.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium, type Locator, type Page } from "playwright-core";

const root = fileURLToPath(new URL("..", import.meta.url));
const OUT_DIR = `${root}docs/images/field-types`;
// Space around the field, in CSS pixels.
const MARGIN = 12;

// Opens the list of a dropdown or a tagbox. `force`, because another part of the
// control covers its input and receives the click.
async function openList(field: Locator): Promise<void> {
  await field.getByRole("combobox").click({ force: true });
}

// What the requester has done in the picture, by field name. A field that is
// not listed is shown untouched.
const actions: Record<string, (field: Locator, page: Page) => Promise<void>> = {
  text: (field) =>
    field.getByRole("textbox").fill("Export button does nothing"),
  comment: (field) =>
    field
      .getByRole("textbox")
      .fill("1. Open a report\n2. Select Export\n3. Nothing happens"),
  code: (field) =>
    field
      .getByRole("textbox")
      .fill(
        "TypeError: report is undefined\n    at exportReport (report.js:42)\n    at onClick (toolbar.js:17)",
      ),
  date: (field) => field.locator("input").fill("2026-12-24"),
  datetime: (field) => field.locator("input").fill("2026-12-24T14:30"),
  number: (field) => field.locator("input").fill("12"),
  dropdown: (field) => openList(field),
  radiogroup: (field) => field.getByText("Sometimes").click(),
  "dropdown-custom": async (field, page) => {
    await openList(field);
    await page.keyboard.type("Lynx");
  },
  "radiogroup-custom": async (field) => {
    await field.getByText("Other").click();
    await field.getByRole("textbox").fill("Desktop app");
  },
  "tagbox-custom": async (field, page) => {
    await openList(field);
    for (const name of ["web-1", "web-2", "db-1"]) {
      await page.keyboard.type(name);
      await page.keyboard.press("Enter");
    }
  },
  checkbox: async (field) => {
    await field.getByText("Windows").click();
    await field.getByText("macOS").click();
  },
  tagbox: async (field, page) => {
    for (const name of ["billing-api", "warehouse"]) {
      await openList(field);
      await page.keyboard.type(name);
      await page.keyboard.press("Enter");
    }
    await openList(field);
    await page.keyboard.type("search");
  },
};

function startPreview(): Promise<{ url: string; stop: () => void }> {
  const preview = spawn(
    process.execPath,
    [
      ".github/rich-issue-forms/generate-site.js",
      "--preview",
      "sample/rich-issue-forms",
      "example/example",
    ],
    { cwd: root, stdio: ["ignore", "pipe", "inherit"] },
  );
  return new Promise((resolve, reject) => {
    let output = "";
    preview.stdout.on("data", (chunk) => {
      output += chunk;
      const url = /Previewing \S+ at (\S+)/.exec(output)?.[1];
      if (url !== undefined) resolve({ url, stop: () => preview.kill() });
    });
    preview.on("exit", () =>
      reject(new Error(`the preview stopped:\n${output}`)),
    );
  });
}

// The part of the page that holds the field and, when it is open, its list.
async function area(field: Locator, page: Page) {
  const list = page.locator(".sv-popup__container:visible");
  const boxes = [await field.boundingBox()];
  if ((await list.count()) > 0) boxes.push(await list.first().boundingBox());
  const found = boxes.filter((box) => box !== null);
  const left = Math.min(...found.map((box) => box.x)) - MARGIN;
  const top = Math.min(...found.map((box) => box.y)) - MARGIN;
  const right = Math.max(...found.map((box) => box.x + box.width)) + MARGIN;
  const bottom = Math.max(...found.map((box) => box.y + box.height)) + MARGIN;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

const preview = await startPreview();
const browser = await chromium.launch();
try {
  const open = async () => {
    const page = await browser.newPage({
      viewport: { width: 720, height: 1600 },
      deviceScaleFactor: 2,
      locale: "en-US",
    });
    page.setDefaultTimeout(5000);
    await page.goto(`${preview.url}forms/field-types/`);
    await page.locator("[data-name]").first().waitFor();
    return page;
  };

  const first = await open();
  const fields = await first
    .locator("[data-name]")
    .evaluateAll((all) => all.map((field) => field.getAttribute("data-name")));
  await first.close();

  const wanted = process.argv.slice(2);
  const unknown = wanted.filter((name) => !fields.includes(name));
  if (unknown.length > 0) {
    throw new Error(`no field ${unknown.join(", ")} in the sample form`);
  }

  mkdirSync(OUT_DIR, { recursive: true });
  for (const name of fields) {
    if (name === null || (wanted.length > 0 && !wanted.includes(name))) {
      continue;
    }
    // A page of its own, so that one field's list or value is in no other
    // picture.
    const page = await open();
    const field = page.locator(`[data-name="${name}"]`);
    await actions[name]?.(field, page);
    // The other fields keep their place but show nothing behind an open list.
    await page.addStyleTag({
      content: `[data-name]:not([data-name="${name}"]) { visibility: hidden }`,
    });
    // No control in its hover look, and every transition finished.
    await page.mouse.move(0, 0);
    await page.waitForTimeout(500);
    await page.screenshot({
      path: `${OUT_DIR}/${name}.png`,
      clip: await area(field, page),
      animations: "disabled",
      caret: "hide",
    });
    await page.close();
    console.log(`wrote docs/images/field-types/${name}.png`);
  }
} finally {
  await browser.close();
  preview.stop();
}
