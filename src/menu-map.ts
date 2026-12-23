// The menu map of the local preview (SPEC 6.6): the navigation pages and the
// forms of a form site as one tree, so that the form author sees the whole menu
// at once. Never part of a generated site.
import { type FormDefinition, formTitle } from "./definition";
import { escapeHtml } from "./html";
import { type LocalizableString, localesOf, localize } from "./locale";
import { previewMessage } from "./preview-messages";
import {
  type NavigationPage,
  type PlacedPage,
  placePages,
  type SiteDefinition,
} from "./site-definition";

export interface MenuForm {
  kind: "form";
  formId: string;
  href: string;
  label: LocalizableString;
  // The other navigation pages with a choice for this form, as the map labels
  // them.
  alsoIn: LocalizableString[];
}

export interface MenuPage {
  kind: "page";
  href: string;
  label: LocalizableString;
  choices: (MenuPage | MenuForm)[];
}

export interface MenuMap {
  defaultLocale: string;
  // Every locale the map has text for.
  locales: string[];
  top: MenuPage;
  // The forms that no choice targets.
  unlisted: MenuForm[];
}

export function menuMap(
  site: SiteDefinition,
  forms: ReadonlyMap<string, FormDefinition>,
): MenuMap {
  const { defaultLocale } = site;
  const placed = placePages(site);
  const locales = new Set([defaultLocale]);
  const text = (value: LocalizableString) => {
    for (const locale of localesOf(value, defaultLocale)) locales.add(locale);
    return value;
  };
  // A navigation page is labeled as the choice that opens it; the top page, which
  // none does, with its title.
  const labels = new Map([
    [site.top, site.top.title],
    ...placed.flatMap(({ page }) =>
      page.choices.flatMap((choice) =>
        choice.page === undefined ? [] : [[choice.page, choice.label] as const],
      ),
    ),
  ]);
  const labelOf = (page: NavigationPage) =>
    text(labels.get(page) ?? page.title);
  // Form ID -> every navigation page with a choice for the form.
  const parents = new Map(
    [...forms.keys()].map((formId) => [
      formId,
      placed
        .map(({ page }) => page)
        .filter((page) => page.choices.some(({ form }) => form === formId)),
    ]),
  );
  const formHref = (formId: string) => `/forms/${formId}/`;

  const pageNode = ({ path, page }: PlacedPage): MenuPage => ({
    kind: "page",
    href: `/${path.map((segment) => `${segment}/`).join("")}`,
    label: labelOf(page),
    choices: page.choices.flatMap((choice) => {
      if (choice.form !== undefined) {
        const others = parents.get(choice.form) ?? [];
        return {
          kind: "form" as const,
          formId: choice.form,
          href: formHref(choice.form),
          label: text(choice.label),
          alsoIn: others.filter((other) => other !== page).map(labelOf),
        };
      }
      const target = placed.find((place) => place.page === choice.page);
      return target === undefined ? [] : pageNode(target);
    }),
  });

  const [top] = placed;
  if (top === undefined) throw new Error("unreachable: no top page");
  return {
    defaultLocale,
    top: pageNode(top),
    unlisted: [...forms.values()]
      .filter(({ formId }) => parents.get(formId)?.length === 0)
      .map((definition) => ({
        kind: "form",
        formId: definition.formId,
        href: formHref(definition.formId),
        // The form ID stands in for a title that is absent or blank.
        label:
          formTitle(definition) === definition.formId
            ? definition.formId
            : text(definition.title ?? definition.formId),
        alsoIn: [],
      })),
    locales: [...locales],
  };
}

// `from`: the path of the page the form author came from, which is marked.
export function menuMapHtml(
  { defaultLocale, top, unlisted }: MenuMap,
  locale: string,
  from: string | null,
): string {
  const text = (value: LocalizableString) =>
    escapeHtml(localize(value, locale, defaultLocale));
  const message = (key: Parameters<typeof previewMessage>[0]) =>
    escapeHtml(previewMessage(key, locale));

  // The data attributes say what a comment on the node is about
  // (src/preview-page.ts).
  const node = (item: MenuPage | MenuForm, parent?: MenuPage): string => {
    const current = item.href === from ? ' aria-current="page"' : "";
    const link = (attributes: string, details: string) =>
      `<a class="rifp-node rifp-node-${item.kind}" href="${escapeHtml(item.href)}"${current} ${attributes}><span class="rifp-node-label">${text(item.label)}</span>${details}</a>`;
    if (item.kind === "page") {
      const choices = item.choices
        .map((choice) => `<li>${node(choice, item)}</li>`)
        .join("");
      return (
        link(
          `data-part="page" data-menu-page="${escapeHtml(item.href)}"`,
          `<span class="rifp-node-detail">${escapeHtml(item.href)}</span>`,
        ) + (choices === "" ? "" : `<ul>${choices}</ul>`)
      );
    }
    const alsoIn =
      item.alsoIn.length === 0
        ? ""
        : `<span class="rifp-node-also">${message("alsoIn")} ${item.alsoIn.map(text).join(", ")}</span>`;
    const place =
      parent === undefined
        ? 'data-part="page"'
        : `data-part="choice" data-menu-page="${escapeHtml(parent.href)}"`;
    return link(
      `${place} data-form="${escapeHtml(item.formId)}"`,
      `<span class="rifp-node-detail">${escapeHtml(item.formId)}</span>${alsoIn}`,
    );
  };

  const rest =
    unlisted.length === 0
      ? ""
      : `<h2>${message("unlisted")}</h2><ul class="rifp-unlisted">${unlisted.map((form) => `<li>${node(form)}</li>`).join("")}</ul>`;
  return `<h1>${message("menuMap")}</h1><p>${message("menuMapIntro")}</p><ul class="rifp-tree"><li>${node(top)}</li></ul>${rest}`;
}
