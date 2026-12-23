// What the local preview adds to the pages it serves (SPEC 6.6): reloading, the
// menu map, comments that the agent reads, and marks on the fields that changed.
// A generated site does not contain this script.
import "./preview-page.css";
import { changedFields, type FieldTexts, fieldTexts } from "./changed-fields";
import type { FormDefinition } from "./definition";
import { displayLocale } from "./display-locale";
import { type MenuMap, menuMapHtml } from "./menu-map";
import type { PageData } from "./page-data";
import type { CommentTarget, PageComment } from "./preview-comments";
import { type PreviewMessageKey, previewMessage } from "./preview-messages";
import {
  COMMENTS_PATH,
  EVENTS_PATH,
  MENU_MAP_DATA_ID,
  MENU_MAP_PATH,
  NEW_ISSUE_PATH,
  PREVIEW_NOTICE_ID,
} from "./preview-notice";

const notice = document.getElementById(PREVIEW_NOTICE_ID);
const build = notice?.dataset.build;
const takesComments = notice?.dataset.takesComments !== undefined;

const text = (key: PreviewMessageKey) =>
  previewMessage(key, document.documentElement.lang);

function embedded<T>(id: string): T | undefined {
  const source = document.getElementById(id)?.textContent;
  return source ? (JSON.parse(source) as T) : undefined;
}

function button(className: string, act: () => void): HTMLButtonElement {
  const node = document.createElement("button");
  node.type = "button";
  node.className = className;
  node.addEventListener("click", act);
  return node;
}

// The page reloads when the definitions change, but not while a comment is
// being written, which would be lost.
let latest = build;
let box: HTMLElement | undefined;
function reloadIfChanged(): void {
  if (latest !== build && box === undefined) location.reload();
}
new EventSource(EVENTS_PATH).onmessage = (event) => {
  latest = event.data;
  reloadIfChanged();
};

// The menu map.

const menu = embedded<MenuMap>(MENU_MAP_DATA_ID);
if (menu !== undefined) {
  const locale = displayLocale(menu.locales, menu.defaultLocale);
  document.documentElement.lang = locale;
  document.title = previewMessage("menuMap", locale);
  const from = new URLSearchParams(location.search).get("from");
  const area = document.querySelector(".rifp-menu-map");
  // menuMapHtml escapes every text.
  if (area !== null) area.innerHTML = menuMapHtml(menu, locale, from);
}

// What stands in for GitHub's new-issue page: the title and the body of the
// query, in fields that can be pasted into, as there.

function issueField(
  field: HTMLInputElement | HTMLTextAreaElement,
  label: PreviewMessageKey,
  value: string,
): HTMLLabelElement {
  field.value = value;
  const area = document.createElement("label");
  area.append(text(label), field);
  return area;
}

if (location.pathname === NEW_ISSUE_PATH) {
  document.documentElement.lang = displayLocale(["en", "ja"], "en");
  document.title = text("newIssue");
  const query = new URLSearchParams(location.search);
  const heading = document.createElement("h1");
  heading.className = "rif-title";
  heading.textContent = text("newIssue");
  const intro = document.createElement("p");
  intro.textContent = text("newIssueIntro");
  const body = document.createElement("textarea");
  body.rows = 24;
  body.placeholder = text("pasteBody");
  document
    .querySelector(".rifp-new-issue")
    ?.append(
      heading,
      intro,
      issueField(
        document.createElement("input"),
        "issueTitle",
        query.get("title") ?? "",
      ),
      issueField(body, "issueBody", query.get("body") ?? ""),
    );
}

// Marks on the fields that changed since this tab showed the form before. Rules
// for the field names, so that they hold on every page of the form.

const pageData = embedded<PageData>("form-site-data");
const definition = pageData?.kind === "form" ? pageData.definition : undefined;

function markChanges(form: FormDefinition): void {
  const key = `rich-issue-forms:preview-fields:${location.pathname}`;
  const seen = sessionStorage.getItem(key);
  const now = fieldTexts(form);
  sessionStorage.setItem(key, JSON.stringify(now));
  if (seen === null) return;
  const changes = changedFields(JSON.parse(seen) as FieldTexts, now);
  if (changes.length === 0) return;
  const selector = (name: string) => `[data-name=${CSS.escape(name)}]`;
  const styles = document.createElement("style");
  document.head.append(styles);
  const draw = () => {
    styles.textContent = changes
      .map(
        ({ name, change }) => `${selector(name)} {
  position: relative;
  border-radius: var(--rif-radius);
  box-shadow: 0 0 0 4px var(--rifp-changed-tint);
}
${selector(name)}::after {
  position: absolute;
  top: -0.75rem;
  inset-inline-end: 0.5rem;
  padding: 0 0.5rem;
  font: 600 var(--rif-text-sm) / 1.5rem var(--rif-font);
  color: var(--rif-on-accent);
  border-radius: 0.75rem;
  background: var(--rifp-changed);
  content: ${JSON.stringify(text(change))};
}`,
      )
      .join("\n");
  };
  draw();
  onLocaleChange(draw);
  // Once the form is drawn, which waits for its custom checks.
  const names = changes.map(({ name }) => selector(name)).join(", ");
  const show = () => {
    const [first] = document.querySelectorAll(names);
    first?.scrollIntoView({ block: "center" });
    return document.querySelector("[data-name]") !== null;
  };
  if (show()) return;
  const observer = new MutationObserver(() => {
    if (show()) observer.disconnect();
  });
  observer.observe(document.body, { childList: true, subtree: true });
}

// The form site's script sets the display locale, and can change it.
function onLocaleChange(act: () => void): void {
  new MutationObserver(act).observe(document.documentElement, {
    attributeFilter: ["lang"],
  });
}

if (definition !== undefined) markChanges(definition);

// Comments.

const COMMENTING = "rifp-commenting";
const COMMENTING_KEY = "rich-issue-forms:preview-commenting";
const TARGETS = ".rif-title, .rif-choice, [data-name], .rifp-node";

function visibleText(node: Element | null): string {
  return node?.textContent.trim() ?? "";
}

// The page of the form that is shown, by the fields on it.
function shownFormPage(form: FormDefinition): string | undefined {
  const field = document.querySelector<HTMLElement>("[data-name]");
  const page = form.pages.find(({ elements }) =>
    elements.some(({ name }) => name === field?.dataset.name),
  );
  return typeof page?.name === "string" ? page.name : undefined;
}

function describe(target: HTMLElement): CommentTarget {
  const path = location.pathname;
  const { name, part, form, menuPage } = target.dataset;
  if (target.matches(".rifp-node")) {
    const label = visibleText(target.querySelector(".rifp-node-label"));
    return {
      path,
      part: part === "choice" ? part : "page",
      label,
      form,
      menuPage,
    };
  }
  if (target.matches(".rif-choice")) {
    const label = visibleText(target.querySelector(".rif-choice-label"));
    const formId = /\/forms\/([^/]+)\/$/.exec(
      new URL((target as HTMLAnchorElement).href).pathname,
    )?.[1];
    return { path, part: "choice", label, form: formId, menuPage: path };
  }
  if (definition === undefined)
    return { path, part: "page", label: visibleText(target), menuPage: path };
  const formPage = shownFormPage(definition);
  const place = { path, form: definition.formId, formPage };
  if (name === undefined)
    return { ...place, part: "page", label: visibleText(target) };
  // The title, without the mark of a required field.
  const title = target.querySelector(".sv-string-viewer");
  return {
    ...place,
    part: "field",
    field: name,
    label: visibleText(title) || name,
  };
}

const bar = document.createElement("div");
bar.className = "rifp-bar";
const status = document.createElement("span");
status.className = "rifp-status";
status.setAttribute("role", "status");
let statusKey: PreviewMessageKey | undefined;
const mapLink = document.createElement("a");
mapLink.className = "rifp-button";
mapLink.href = `${MENU_MAP_PATH}?from=${encodeURIComponent(location.pathname)}`;
let commenting =
  takesComments && sessionStorage.getItem(COMMENTING_KEY) === "on";
const toggle = button("rifp-button", () => {
  commenting = !commenting;
  sessionStorage.setItem(COMMENTING_KEY, commenting ? "on" : "off");
  statusKey = undefined;
  closeBox();
  drawBar();
});

function drawBar(): void {
  document.documentElement.classList.toggle(COMMENTING, commenting);
  const key = statusKey ?? (commenting ? "howToComment" : undefined);
  status.textContent = key === undefined ? "" : text(key);
  mapLink.textContent = text("menuMap");
  toggle.textContent = text(commenting ? "stopCommenting" : "startCommenting");
}

function closeBox(): void {
  box?.remove();
  box = undefined;
  document.querySelector(".rifp-target")?.classList.remove("rifp-target");
  reloadIfChanged();
}

async function send(comment: PageComment): Promise<boolean> {
  try {
    const { ok } = await fetch(COMMENTS_PATH, {
      method: "POST",
      body: JSON.stringify(comment),
    });
    return ok;
  } catch {
    return false;
  }
}

function openBox(target: HTMLElement): void {
  box?.remove();
  document.querySelector(".rifp-target")?.classList.remove("rifp-target");
  target.classList.add("rifp-target");
  const about = describe(target);
  const form = document.createElement("form");
  form.className = "rifp-box";
  const label = document.createElement("label");
  const name = document.createElement("strong");
  name.textContent = about.label;
  const field = document.createElement("textarea");
  field.required = true;
  field.rows = 3;
  field.maxLength = 4000;
  field.placeholder = text("comment");
  label.append(name, field);
  const submit = document.createElement("button");
  submit.className = "rifp-button rifp-button-primary";
  submit.textContent = text("send");
  const cancel = button("rifp-button", closeBox);
  cancel.textContent = text("cancel");
  form.append(label, submit, cancel);
  form.addEventListener("keydown", ({ key }) => {
    if (key === "Escape") closeBox();
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (field.value.trim() === "") return;
    submit.disabled = true;
    const sent = await send({ ...about, comment: field.value.trim() });
    submit.disabled = false;
    statusKey = sent ? "sent" : "notSent";
    drawBar();
    // A comment that was not sent stays, to be sent again.
    if (sent) closeBox();
  });
  const rect = target.getBoundingClientRect();
  document.body.append(form);
  const left = Math.min(rect.left, innerWidth - form.offsetWidth - 16);
  form.style.left = `${Math.max(left, 0) + scrollX}px`;
  form.style.top = `${rect.bottom + scrollY + 8}px`;
  box = form;
  form.scrollIntoView({ block: "nearest" });
  field.focus({ preventScroll: true });
}

// While commenting, a click selects a part of the page and does nothing else.
function selectPart(event: Event): void {
  if (!commenting || !(event.target instanceof Element)) return;
  if (event.target.closest(".rifp-bar, .rifp-box") !== null) return;
  const target = event.target.closest<HTMLElement>(TARGETS);
  if (target === null) return;
  event.preventDefault();
  event.stopPropagation();
  if (event.type === "click") openBox(target);
}

// The error page has nothing to comment on, and no menu.
if (pageData !== undefined || menu !== undefined) {
  bar.append(status);
  if (menu === undefined) bar.append(mapLink);
  if (takesComments) bar.append(toggle);
  document.body.append(bar);
  drawBar();
  onLocaleChange(drawBar);
  for (const type of ["pointerdown", "mousedown", "click"])
    document.addEventListener(type, selectPart, true);
}
