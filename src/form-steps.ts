// The steps of a form, next to it: the pages it has for the requester's
// current answers, then the creation of the issue on GitHub, which completing
// the form does not do (decision 50).
import type { Model, PageModel } from "survey-core";
import { message } from "./messages";

export interface Step {
  label: string;
  state: "done" | "current" | "next";
  // Absent for the creation of the issue.
  page?: PageModel;
}

// The steps in the state the form is in. A page without a title is numbered.
export function stepsOf(model: Model, locale: string): Step[] {
  const pages = model.visiblePages;
  const completed = model.state === "completed";
  const current = completed ? pages.length : model.currentPageNo;
  const steps: Step[] = pages.map((page, index) => {
    const title = page.locTitle.renderedHtml.trim();
    const untitled =
      pages.length === 1
        ? message("fillIn", locale)
        : message("step", locale).replace("{number}", String(index + 1));
    return {
      label: title === "" ? untitled : title,
      state: index < current ? "done" : index === current ? "current" : "next",
      page,
    };
  });
  steps.push({
    label: message("createIssue", locale),
    state: completed ? "current" : "next",
  });
  return steps;
}

export interface DrawnSteps {
  element: HTMLElement;
  // For a change that the form does not report, such as of the locale.
  redraw: () => void;
  // For an action whose own control is gone afterwards.
  focusCurrent: () => void;
}

// Draws the steps and keeps them up to date. A step that is done is a button
// that opens its page.
export function drawSteps(
  model: Model,
  locale: () => string,
  open: (page: PageModel) => void,
): DrawnSteps {
  const nav = document.createElement("nav");
  nav.className = "rif-steps";
  const list = document.createElement("ol");
  nav.append(list);

  const focusCurrent = () =>
    list.querySelector<HTMLElement>("[aria-current]")?.focus();

  const draw = ({ label, state, page }: Step): HTMLElement => {
    const item = document.createElement("li");
    item.className = `rif-step rif-step-${state}`;
    let content: HTMLElement;
    if (state === "done" && page !== undefined) {
      const button = document.createElement("button");
      button.type = "button";
      button.addEventListener("click", () => {
        open(page);
        focusCurrent();
      });
      content = button;
    } else {
      content = document.createElement("span");
    }
    content.className = "rif-step-label";
    content.textContent = label;
    if (state === "current") {
      content.setAttribute("aria-current", "step");
      content.tabIndex = -1;
    }
    item.append(content);
    return item;
  };

  const redraw = () => {
    nav.setAttribute("aria-label", message("steps", locale()));
    list.replaceChildren(...stepsOf(model, locale()).map(draw));
  };
  model.onCurrentPageChanged.add(redraw);
  model.onPageVisibleChanged.add(redraw);
  model.onComplete.add(redraw);
  redraw();
  return { element: nav, redraw, focusCurrent };
}
