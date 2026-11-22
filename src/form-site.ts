// The form site runtime: renders the navigation page or the form that the site
// generator embedded in the current page.
import "survey-core/survey-core.css";
// The library's own interface text (buttons, built-in error messages) in every
// locale it ships, so that any display locale a definition uses gets it.
import "survey-core/i18n";
import "./form-site.css";
import { renderSurvey } from "survey-js-ui";
import { createForm } from "./form";
import { localize, pickLocale } from "./locale";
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

function renderForm(root: HTMLElement, data: FormData): void {
  const model = createForm(data.definition);
  const defaultLocale = data.definition.defaultLocale;
  const available = [
    defaultLocale,
    ...model.getUsedLocales().filter((locale) => locale !== defaultLocale),
  ];
  const apply = (locale: string) => {
    model.locale = locale;
    setDocumentLocale(locale);
    document.title = model.locTitle.renderedHtml || data.definition.formId;
  };
  const locale = displayLocale(available, defaultLocale);
  apply(locale);

  const header = element("header", "rif-header rif-form-header");
  if (available.length > 1)
    header.append(localeSwitcher(available, locale, apply));
  const container = element("div", "rif-form");
  root.replaceChildren(header, container);
  renderSurvey(model, container);
}

const root = document.getElementById("form-site");
const source = document.getElementById("form-site-data");
if (root !== null && source?.textContent) {
  const data = JSON.parse(source.textContent) as PageData;
  if (data.kind === "navigation") renderNavigation(root, data);
  else renderForm(root, data);
}
