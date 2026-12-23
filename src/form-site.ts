// The form site runtime: renders the navigation page or the form that the site
// generator embedded in the current page.
import "survey-core/survey-core.css";
// The library's own interface text (buttons, built-in error messages) in every
// locale it ships, so that any display locale a definition uses gets it.
import "survey-core/i18n";
import "./form-site.css";
import { type PageModel, surveyLocalization } from "survey-core";
import { renderSurvey } from "survey-js-ui";
import { reopen, writeOnCompletion } from "./completion";
import {
  type CheckFunction,
  registerCheck,
  revalidateDependents,
  setFaultPolicy,
} from "./custom-check";
import { addTypedEntriesOnLeave, typedEntryFields } from "./custom-entries";
import type { FormDefinition } from "./definition";
import { descriptionHtml } from "./description";
import { createForm } from "./form";
import { drawSteps } from "./form-steps";
import { keepInput, versionOf } from "./kept-input";
import { baseLanguage, localize, pickLocale } from "./locale";
import { hasMessages, type MessageKey, message } from "./messages";
import type { Handover } from "./new-issue";
import type { FormData, NavigationData, PageData } from "./page-data";
import { trailHtml } from "./page-header";
import { RecordForm } from "./record-form";
import { drawRecordNotes } from "./record-notes";
import { formTheme } from "./theme";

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

// The nodes of HTML that trailHtml or descriptionHtml wrote. Both escape every
// text; nothing else may be passed here.
function nodesOf(html: string): Node[] {
  const template = document.createElement("template");
  template.innerHTML = html;
  return [...template.content.childNodes];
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
  const switcher = element("div", "rif-locale");
  const select = element("select", "rif-locale-select");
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
  switcher.append(select);
  return switcher;
}

// The two parts of every page: the guide (where the requester is and what the
// page is for) and the work (what they do there).
function drawPage(
  root: HTMLElement,
  guide: readonly Node[],
  work: readonly Node[],
): void {
  const guideArea = element("div", "rif-guide");
  guideArea.append(...guide);
  const workArea = element("div", "rif-work");
  workArea.append(...work);
  root.replaceChildren(guideArea, workArea);
}

// The text direction comes from the form library's bundled locales, the only
// place that records it, by base language (`ar` for `ar-EG`); a locale it does
// not know is left to right.
function localeDirection(locale: string): string {
  const directions = surveyLocalization.localeDirections;
  return directions[locale] ?? directions[baseLanguage(locale)] ?? "ltr";
}

function setDocumentLocale(locale: string): void {
  document.documentElement.lang = locale;
  document.documentElement.dir = localeDirection(locale);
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

    drawPage(
      root,
      [
        ...nodesOf(trailHtml(data.trail, text(data.title), locale)),
        header,
        ...nodesOf(descriptionHtml(text(data.description))),
      ],
      [list],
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

type Pasted = Extract<Handover, { kind: "clipboard" }>;

// What the page shows after a completion attempt, redrawn when the locale
// changes. `toPaste`: the requester has not been sent to the new-issue page yet.
type Outcome =
  | { kind: "written"; handover: Handover; copied?: boolean }
  | { kind: "toPaste"; handover: Pasted; copied?: boolean }
  | { kind: "unencodable" }
  | { kind: "noChange" }
  | { kind: "failed"; detail: string };

// Copies the text of a selected text control. Selected first, so that the
// text can be copied by hand if every way of writing to the clipboard is
// refused. Copying the selection works where the Clipboard API is refused,
// such as without clipboard permission; it is deprecated but still supported.
function copySelected(
  control: HTMLTextAreaElement | HTMLInputElement,
): Promise<boolean> {
  control.select();
  try {
    if (document.execCommand("copy")) return Promise.resolve(true);
  } catch {
    // Falls through to the Clipboard API.
  }
  return writeClipboard(control.value);
}

let controlIds = 0;

// A read-only text control with its label and a copy control.
function copyBlock(
  labelText: string,
  copyText: string,
  value: string,
  multiline: boolean,
  copied?: (copied: boolean) => void,
): HTMLElement[] {
  const id = `rif-outcome-text-${++controlIds}`;
  const label = element("label", "rif-outcome-label", labelText);
  label.htmlFor = id;
  let control: HTMLTextAreaElement | HTMLInputElement;
  if (multiline) {
    control = element("textarea", "rif-outcome-body");
    control.rows = 12;
  } else {
    control = element("input", "rif-outcome-title");
  }
  control.id = id;
  control.readOnly = true;
  control.value = value;
  const button = element("button", "rif-button rif-outcome-copy", copyText);
  button.type = "button";
  button.addEventListener("click", () => {
    copySelected(control).then((result) => copied?.(result));
  });
  return [label, control, button];
}

// What the requester pastes into the new-issue page when the URL cannot carry
// the issue (decision 22), and whether the body is on the clipboard.
function pasteBlocks(
  outcome: { copied?: boolean },
  handover: Pasted,
  text: (key: MessageKey) => string,
  redraw: () => void,
): { status: HTMLElement; blocks: HTMLElement[] } {
  const status = element("p", "rif-outcome-status");
  if (outcome.copied !== undefined) {
    status.textContent = text(outcome.copied ? "copied" : "notCopied");
  }
  const showCopied = (copied: boolean) => {
    outcome.copied = copied;
    // The panel may have been redrawn for another locale meanwhile.
    if (status.isConnected) {
      status.textContent = text(copied ? "copied" : "notCopied");
    } else {
      redraw();
    }
  };
  const title =
    handover.title === undefined
      ? []
      : [
          element("p", "rif-outcome-text", text("titleTooLong")),
          ...copyBlock(text("title"), text("copyTitle"), handover.title, false),
        ];
  return {
    status,
    blocks: [
      ...title,
      ...copyBlock(text("body"), text("copy"), handover.body, true, showCopied),
    ],
  };
}

// What the requester is asked to attach on GitHub, if anything.
function attachmentNote(
  { attachments, defaultLocale }: FormDefinition,
  locale: string,
): HTMLElement[] {
  if (attachments === undefined) return [];
  const note = element("section", "rif-attach");
  note.append(
    element("h2", "rif-attach-heading", message("attach", locale)),
    element(
      "p",
      "rif-attach-what",
      localize(attachments, locale, defaultLocale),
    ),
    element("p", "rif-attach-how", message("howToAttach", locale)),
  );
  return [note];
}

function outcomePanel(
  outcome: Outcome,
  definition: FormDefinition,
  locale: string,
  redraw: () => void,
  edit: () => void,
  opened: () => void,
): HTMLElement {
  const text = (key: MessageKey) => message(key, locale);
  const panel = element("section", "rif-outcome");
  if (outcome.kind !== "written" && outcome.kind !== "toPaste") {
    panel.classList.add("rif-outcome-failed");
    panel.setAttribute("role", "alert");
    if (outcome.kind !== "failed") {
      panel.append(element("p", "rif-outcome-text", text(outcome.kind)));
    } else {
      panel.append(
        element("p", "rif-outcome-text", text("failed")),
        element("pre", "rif-outcome-detail", outcome.detail),
      );
    }
    return panel;
  }
  panel.setAttribute("role", "status");
  const { handover } = outcome;
  if (outcome.kind === "toPaste") {
    // What to paste is told before GitHub's page covers this one (decision 59).
    const { link, actions } = outcomeActions(handover, text("openToPaste"));
    link.classList.add("rif-button-primary");
    // After the browser has followed the link, which the redraw removes.
    link.addEventListener("click", () => setTimeout(opened));
    const heading = element("h2", "rif-outcome-heading", text("pasteTitle"));
    heading.tabIndex = -1;
    const { status, blocks } = pasteBlocks(
      outcome,
      outcome.handover,
      text,
      redraw,
    );
    panel.append(
      heading,
      element("p", "rif-outcome-text", text("paste")),
      status,
      actions,
      ...attachmentNote(definition, locale),
      ...blocks,
    );
    return panel;
  }
  panel.append(
    element("h2", "rif-outcome-heading", text("handoverTitle")),
    element(
      "p",
      "rif-outcome-text",
      text(handover.kind === "prefilled" ? "opened" : "tooLong"),
    ),
  );
  if (handover.kind === "clipboard") {
    const { status, blocks } = pasteBlocks(outcome, handover, text, redraw);
    panel.append(status, ...blocks);
  }
  panel.append(...attachmentNote(definition, locale));
  // Requesters come back to this page after creating the issue, and the page
  // cannot tell whether they did. What leads to a second issue is therefore
  // offered only for an issue not created yet, and not as the primary action
  // (decision 53).
  panel.append(
    element("p", "rif-outcome-not-created", text("notCreated")),
    outcomeActions(handover, text("openPage")).actions,
  );
  return panel;

  function outcomeActions(
    { url }: Handover,
    openText: string,
  ): { link: HTMLAnchorElement; actions: HTMLElement } {
    const link = element("a", "rif-button rif-outcome-link", openText);
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener";
    const editButton = element("button", "rif-button", text("edit"));
    editButton.type = "button";
    editButton.addEventListener("click", edit);
    const actions = element("div", "rif-outcome-actions");
    actions.append(link, editButton);
    return { link, actions };
  }
}

// Says that the form was filled in with input kept from before, and offers to
// clear it, which a reload no longer does (decision 60).
function restoredNotice(locale: string, startOver: () => void): HTMLElement {
  const notice = element("section", "rif-restored");
  notice.setAttribute("role", "status");
  const button = element("button", "rif-button", message("startOver", locale));
  button.type = "button";
  button.addEventListener("click", startOver);
  notice.append(element("p", "", message("restored", locale)), button);
  return notice;
}

function renderForm(root: HTMLElement, data: FormData, version: string): void {
  const model = createForm(data.definition);
  revalidateDependents(model);
  const record =
    data.definition.recordField === undefined
      ? undefined
      : new RecordForm(model, data.definition);
  // The form site shows its own panel instead of the library's completed page.
  model.showCompletedPage = false;
  // The page header shows the title and description, as on a navigation
  // page, and the form fills the page's column (decision 40).
  model.showTitle = false;
  model.widthMode = "responsive";
  // Errors below the field they belong to, not above its title, where they
  // read as belonging to the field before it.
  model.questionErrorLocation = "bottom";
  model.fitToContainer = false;
  model.applyTheme(formTheme);
  // This project's own classes on the entries of a tagbox, which the library
  // has no design tokens for (src/form-site.css, decision 49).
  model.onUpdateQuestionCssClasses.add((_, { question, cssClasses }) => {
    if (question.codeLanguage) cssClasses.root += " rif-code";
    if (question.getType() !== "tagbox") return;
    cssClasses.controlValue += " rif-tags";
    cssClasses.tagItem += " rif-tag";
    cssClasses.cleanItem += " rif-tag-remove";
    if (question.choices.length === 0)
      cssClasses.selectWrapper += " rif-no-list";
  });
  // Unlike a dropdown, a radiogroup has no way to take a choice back unless it
  // is allowed one, which a field that may stay empty needs (decision 54).
  for (const question of model.getAllQuestions()) {
    if (question.getType() === "radiogroup" && !question.isRequired) {
      question.allowClear = true;
    }
  }
  addTypedEntriesOnLeave(model);
  // The text of a choice "Other" is one line.
  model.commentAreaRows = 1;
  // This project's own look for the library's navigation buttons, whose design
  // tokens do not tell the previous button from the next one.
  const { prev, next, complete } = model.css.navigation;
  model.css = {
    navigation: {
      prev: `${prev} rif-button`,
      next: `${next} rif-button rif-button-primary`,
      complete: `${complete} rif-button rif-button-primary`,
    },
  };
  const trail = element("div", "rif-trail-area");
  const title = element("h1", "rif-title");
  const description = element("div", "rif-description-area");
  const defaultLocale = data.definition.defaultLocale;
  const available = [
    defaultLocale,
    ...model.getUsedLocales().filter((locale) => locale !== defaultLocale),
  ];
  const kept = keepInput(
    model,
    () => sessionStorage,
    `rich-issue-forms:input:${location.pathname}`,
    version,
  );
  const restoredArea = element("div", "rif-restored-area");
  let showsRestored = kept.restored;
  const drawRestored = () => {
    restoredArea.replaceChildren(
      ...(showsRestored
        ? [
            restoredNotice(current, () => {
              kept.forget();
              location.reload();
            }),
          ]
        : []),
    );
  };
  // It has been seen once the requester goes on.
  const dropRestored = () => {
    showsRestored = false;
    drawRestored();
  };
  model.onCurrentPageChanged.add(dropRestored);
  model.onComplete.add(dropRestored);
  const outcomeArea = element("div", "rif-outcome-area");
  let outcome: Outcome | undefined;
  let current = displayLocale(available, defaultLocale);
  const drawOutcome = () => {
    outcomeArea.replaceChildren(
      ...(outcome === undefined
        ? []
        : [
            outcomePanel(
              outcome,
              data.definition,
              current,
              drawOutcome,
              () => {
                edit();
                steps.focusCurrent();
              },
              () => {
                if (outcome?.kind !== "toPaste") return;
                outcome = { ...outcome, kind: "written" };
                kept.forget();
                drawOutcome();
                outcomeArea
                  .querySelector<HTMLElement>(".rif-outcome-link")
                  ?.focus({ preventScroll: true });
              },
            ),
          ]),
    );
  };
  // GitHub's page opens at once on completion, so the last page says already
  // what follows there.
  const attachArea = element("div", "rif-attach-area");
  const drawAttach = () => {
    const last = model.state === "running" && model.isLastPage;
    attachArea.replaceChildren(
      ...(last ? attachmentNote(data.definition, current) : []),
    );
  };
  // At the end of the page that is shown, above its buttons. Empty except on the
  // last page, which can change with the requester's answers.
  model.onAfterRenderPage.add((_, { htmlElement }) => {
    htmlElement.append(attachArea);
  });
  model.onCurrentPageChanged.add(drawAttach);
  model.onPageVisibleChanged.add(drawAttach);
  model.onComplete.add(drawAttach);
  // Shows the completed form again with its values, so that a mistake noticed
  // on GitHub does not mean filling in the form from the start.
  const edit = (page?: PageModel) => {
    if (model.state === "completed") {
      outcome = undefined;
      drawOutcome();
      reopen(model);
      kept.keep();
    }
    if (page !== undefined) model.currentPage = page;
    drawAttach();
    steps.redraw();
  };
  const steps = drawSteps(model, () => current, edit);
  const redrawNotes =
    record === undefined
      ? undefined
      : drawRecordNotes(model, record, () => current);
  // A custom check that throws or returns something other than true or false
  // shows the form site's own message on the field, which blocks completion,
  // and the error is logged (docs/custom-checks.md).
  setFaultPolicy((fault) => {
    console.error(fault);
    return message("checkFault", current);
  });
  const apply = (locale: string) => {
    current = locale;
    model.locale = locale;
    // The library's own text says that the form is complete, but the issue is
    // still to be created.
    if (hasMessages(locale)) model.completeText = message("complete", locale);
    for (const field of typedEntryFields(model)) {
      const hint = field.choices.length === 0 ? "typeEntry" : "selectOrType";
      field.placeholder = message(hint, locale);
      field.createCustomChoiceText = message("addEntry", locale);
    }
    setDocumentLocale(locale);
    // As formTitle (src/definition.ts), in the display locale.
    const shown = model.locTitle.renderedHtml;
    document.title = shown.trim() === "" ? data.definition.formId : shown;
    trail.replaceChildren(
      ...nodesOf(trailHtml(data.trail, document.title, locale)),
    );
    title.textContent = document.title;
    const intro = model.locDescription.renderedHtml;
    description.replaceChildren(
      ...(intro.trim() === "" ? [] : nodesOf(descriptionHtml(intro))),
    );
    drawRestored();
    drawOutcome();
    drawAttach();
    steps.redraw();
    redrawNotes?.();
  };
  apply(current);

  // Each completion attempt replaces what an earlier one showed. Added before
  // the issue writing, whose result it would otherwise clear.
  model.onCompleting.add(() => {
    outcome = undefined;
    drawOutcome();
  });
  writeOnCompletion(model, data.definition, data.repository, record, {
    written(handover) {
      if (handover.kind === "prefilled") {
        outcome = { kind: "written", handover };
        window.open(handover.url, "_blank", "noopener");
        kept.forget();
        drawOutcome();
        return;
      }
      const toPaste: Outcome = { kind: "toPaste", handover };
      outcome = toPaste;
      // The requester has to act here, and the button they used is gone.
      const show = () => {
        drawOutcome();
        outcomeArea.querySelector<HTMLElement>(".rif-outcome-heading")?.focus();
      };
      // On the requester's completion action, which a browser may require
      // (decision 22).
      writeClipboard(handover.body).then((copied) => {
        if (outcome === toPaste && toPaste.copied === undefined) {
          toPaste.copied = copied;
          show();
        }
      });
      show();
    },
    noChange() {
      outcome = { kind: "noChange" };
      drawOutcome();
      // The complete button can be far below the panel.
      outcomeArea.scrollIntoView({ block: "center" });
    },
    failed(error) {
      if (error instanceof URIError) {
        // A lone UTF-16 surrogate in the input, which a URL cannot carry.
        outcome = { kind: "unencodable" };
      } else {
        // A fault, not a requester error: shown, and reported to the console.
        console.error(error);
        outcome = {
          kind: "failed",
          detail: error instanceof Error ? error.message : String(error),
        };
      }
      drawOutcome();
    },
  });

  const header = element("header", "rif-header");
  header.append(title);
  if (available.length > 1)
    header.append(localeSwitcher(available, current, apply));
  const container = element("div", "rif-form");
  drawPage(
    root,
    [trail, header, description, steps.element],
    [restoredArea, outcomeArea, container],
  );
  renderSurvey(model, container);
}

// Imports every custom check the form uses before the form is built. A
// relative specifier given to import() resolves against this module, not the
// page, so each URL is resolved against the page first.
async function loadChecks(checks: FormData["checks"]): Promise<void> {
  for (const { name, url } of checks) {
    const module = (await import(
      /* @vite-ignore */ new URL(url, document.baseURI).href
    )) as { default?: unknown };
    if (typeof module.default !== "function") {
      throw new Error(
        `the default export of the custom check "${name}" is not a function`,
      );
    }
    registerCheck(name, module.default as CheckFunction);
  }
}

// A form is never shown without one of its rules: if a check cannot be
// loaded, the page says so instead, with the error.
function renderLoadFailure(
  root: HTMLElement,
  data: FormData,
  error: unknown,
): void {
  console.error(error);
  const locale = displayLocale(
    [data.definition.defaultLocale, "en", "ja"],
    data.definition.defaultLocale,
  );
  setDocumentLocale(locale);
  const panel = element("section", "rif-outcome rif-outcome-failed");
  panel.setAttribute("role", "alert");
  panel.append(
    element("p", "rif-outcome-text", message("loadFailed", locale)),
    element(
      "pre",
      "rif-outcome-detail",
      error instanceof Error ? error.message : String(error),
    ),
  );
  // In place of the form area, below the header the page was generated with,
  // which stays in the default locale and is marked so.
  const { defaultLocale } = data.definition;
  for (const node of root.querySelectorAll<HTMLElement>(
    ".rif-trail, .rif-header, .rif-description",
  )) {
    node.lang = defaultLocale;
    node.dir = localeDirection(defaultLocale);
  }
  const formArea = root.querySelector(".rif-form");
  if (formArea !== null) formArea.replaceWith(panel);
  else root.replaceChildren(panel);
}

// The library's Japanese texts for these are mistranslated ("blank", "a type
// that searches").
Object.assign(surveyLocalization.locales.ja ?? {}, {
  clearCaption: "クリア",
  filterStringPlaceholder: "入力して検索",
});

const root = document.getElementById("form-site");
const source = document.getElementById("form-site-data");
if (root !== null && source?.textContent) {
  const data = JSON.parse(source.textContent) as PageData;
  if (data.kind === "navigation") renderNavigation(root, data);
  else
    loadChecks(data.checks).then(
      () => renderForm(root, data, versionOf(source.textContent ?? "")),
      (error: unknown) => renderLoadFailure(root, data, error),
    );
}
