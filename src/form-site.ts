// The form site runtime: renders the navigation page or the form that the site
// generator embedded in the current page.
import "survey-core/survey-core.css";
// The library's own interface text (buttons, built-in error messages) in every
// locale it ships, so that any display locale a definition uses gets it.
import "survey-core/i18n";
import "./form-site.css";
import { renderSurvey } from "survey-js-ui";
import { writeOnCompletion } from "./completion";
import { createForm } from "./form";
import { localize, pickLocale } from "./locale";
import { type MessageKey, message } from "./messages";
import type { Handover } from "./new-issue";
import type { FormData, NavigationData, PageData } from "./page-data";

const STORAGE_KEY = "rich-issue-forms:locale";

// The locale the requester chose with the switcher, if any. Storage can be
// unavailable (private windows, blocked site data); the site works without it.
function storedLocale(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function storeLocale(locale: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // Not remembered; the switcher still works on this page.
  }
}

function displayLocale(
  available: readonly string[],
  defaultLocale: string,
): string {
  const stored = storedLocale();
  if (stored !== null && available.includes(stored)) return stored;
  return pickLocale(navigator.languages, available, defaultLocale);
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// The locale's name in its own language, or the code itself when the browser
// cannot name it. A locale used inside a form definition is not checked by the
// site generator, so a malformed code must not stop the page from rendering.
function localeName(locale: string): string {
  try {
    return (
      new Intl.DisplayNames([locale], { type: "language" }).of(locale) ?? locale
    );
  } catch {
    return locale;
  }
}

// A switcher that names each locale in its own language.
function localeSwitcher(
  available: readonly string[],
  current: string,
  onChange: (locale: string) => void,
): HTMLElement {
  const select = element("select", "rif-locale");
  select.setAttribute("aria-label", "Language");
  for (const locale of available) {
    const option = document.createElement("option");
    option.value = locale;
    option.textContent = localeName(locale);
    option.selected = locale === current;
    select.append(option);
  }
  select.addEventListener("change", () => {
    storeLocale(select.value);
    onChange(select.value);
  });
  return select;
}

function setDocumentLocale(locale: string): void {
  document.documentElement.lang = locale;
}

function renderNavigation(root: HTMLElement, data: NavigationData): void {
  const draw = (locale: string) => {
    const text = (value: Parameters<typeof localize>[0]) =>
      localize(value, locale, data.defaultLocale);
    setDocumentLocale(locale);
    document.title = text(data.title);

    const header = element("header", "rif-header");
    header.append(element("h1", "rif-title", text(data.title)));
    if (data.locales.length > 1) {
      header.append(localeSwitcher(data.locales, locale, draw));
    }

    const list = element("ul", "rif-choices");
    for (const choice of data.choices) {
      const link = element("a", "rif-choice");
      link.href = choice.href;
      link.append(element("span", "rif-choice-label", text(choice.label)));
      if (choice.description !== undefined) {
        link.append(
          element("span", "rif-choice-description", text(choice.description)),
        );
      }
      const item = document.createElement("li");
      item.append(link);
      list.append(item);
    }

    root.replaceChildren(
      header,
      element("p", "rif-description", text(data.description)),
      list,
    );
  };
  draw(displayLocale(data.locales, data.defaultLocale));
}

// Puts text on the clipboard. Resolves to false when the browser refuses or
// has no clipboard access.
function writeClipboard(text: string): Promise<boolean> {
  try {
    return navigator.clipboard.writeText(text).then(
      () => true,
      () => false,
    );
  } catch {
    return Promise.resolve(false);
  }
}

// What the page shows after completion, redrawn when the locale changes.
type Outcome =
  | { kind: "written"; handover: Handover; copied?: boolean }
  | { kind: "failed"; detail: string };

function outcomePanel(outcome: Outcome, locale: string): HTMLElement {
  const text = (key: MessageKey) => message(key, locale);
  const panel = element("section", "rif-outcome");
  panel.setAttribute("role", "status");
  if (outcome.kind === "failed") {
    panel.classList.add("rif-outcome-failed");
    panel.setAttribute("role", "alert");
    panel.append(
      element("p", "rif-outcome-text", text("failed")),
      element("pre", "rif-outcome-detail", outcome.detail),
    );
    return panel;
  }
  const { handover } = outcome;
  panel.append(
    element(
      "p",
      "rif-outcome-text",
      text(handover.kind === "prefilled" ? "opened" : "tooLong"),
    ),
  );
  const link = element("a", "rif-outcome-link", text("openPage"));
  link.href = handover.url;
  link.target = "_blank";
  link.rel = "noopener";
  panel.append(link);
  if (handover.kind === "prefilled") return panel;

  const status = element("p", "rif-outcome-status");
  const showCopied = (copied: boolean | undefined) => {
    if (copied !== undefined) {
      outcome.copied = copied;
      status.textContent = text(copied ? "copied" : "notCopied");
    }
  };
  showCopied(outcome.copied);
  const id = "rif-outcome-body";
  const label = element("label", "rif-outcome-label", text("body"));
  label.htmlFor = id;
  const body = element("textarea", "rif-outcome-body");
  body.id = id;
  body.readOnly = true;
  body.rows = 12;
  body.value = handover.body;
  const copy = element("button", "rif-outcome-copy", text("copy"));
  copy.type = "button";
  copy.addEventListener("click", () => {
    // Selected first, so that the body can be copied by hand if every way
    // of writing to the clipboard is refused.
    body.select();
    // Copying the selection works where the Clipboard API is refused, such
    // as without clipboard permission; it is deprecated but still supported.
    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch {
      // Falls through to the Clipboard API.
    }
    if (copied) showCopied(true);
    else writeClipboard(handover.body).then(showCopied);
  });
  panel.append(status, label, body, copy);
  return panel;
}

function renderForm(root: HTMLElement, data: FormData): void {
  const model = createForm(data.definition);
  // The form site shows its own panel instead of the library's completed page.
  model.showCompletedPage = false;
  const defaultLocale = data.definition.defaultLocale;
  const available = [
    defaultLocale,
    ...model.getUsedLocales().filter((locale) => locale !== defaultLocale),
  ];
  const outcomeArea = element("div", "rif-outcome-area");
  let outcome: Outcome | undefined;
  let current = displayLocale(available, defaultLocale);
  const drawOutcome = () => {
    outcomeArea.replaceChildren(
      ...(outcome === undefined ? [] : [outcomePanel(outcome, current)]),
    );
  };
  const apply = (locale: string) => {
    current = locale;
    model.locale = locale;
    setDocumentLocale(locale);
    document.title = model.locTitle.renderedHtml || data.definition.formId;
    drawOutcome();
  };
  apply(current);

  writeOnCompletion(model, data.definition, data.repository, {
    written(handover) {
      const written: Outcome = { kind: "written", handover };
      outcome = written;
      // The clipboard write starts before the page opens, both on the
      // requester's completion action (decision 22).
      if (handover.kind === "clipboard") {
        writeClipboard(handover.body).then((copied) => {
          if (outcome === written && written.copied === undefined) {
            written.copied = copied;
            drawOutcome();
          }
        });
      }
      window.open(handover.url, "_blank", "noopener");
      drawOutcome();
    },
    failed(error) {
      // A fault, not a requester error: shown, and reported to the console.
      console.error(error);
      outcome = {
        kind: "failed",
        detail: error instanceof Error ? error.message : String(error),
      };
      drawOutcome();
    },
  });

  const header = element("header", "rif-header rif-form-header");
  if (available.length > 1)
    header.append(localeSwitcher(available, current, apply));
  const container = element("div", "rif-form");
  root.replaceChildren(header, outcomeArea, container);
  renderSurvey(model, container);
}

const root = document.getElementById("form-site");
const source = document.getElementById("form-site-data");
if (root !== null && source?.textContent) {
  const data = JSON.parse(source.textContent) as PageData;
  if (data.kind === "navigation") renderNavigation(root, data);
  else renderForm(root, data);
}
