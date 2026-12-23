import type { FormDefinition } from "./definition";
import type { LocalizableString } from "./locale";
import type { NewIssueTarget } from "./new-issue";

// What the site generator embeds in each page for the form site runtime.
export type PageData = NavigationData | FormData;

// The pages that lead to a page, from the top page down (decision 47).
export interface Trail {
  // The site definition's, whose texts these are.
  defaultLocale: string;
  pages: {
    title: LocalizableString;
    // Relative to the page.
    href: string;
  }[];
}

export interface NavigationData {
  kind: "navigation";
  // Absent on the top page.
  trail?: Trail;
  defaultLocale: string;
  // Every locale the site definition has text for, the default locale first.
  locales: string[];
  title: LocalizableString;
  description: LocalizableString;
  choices: {
    label: LocalizableString;
    description?: LocalizableString;
    // Relative to the page.
    href: string;
  }[];
}

export interface FormData {
  kind: "form";
  // Absent if no choice targets the form.
  trail?: Trail;
  definition: FormDefinition;
  // Whose new-issue page the form opens on completion (decision 29), or what
  // stands in for it in the local preview (decision 66).
  repository: NewIssueTarget;
  // Every custom check the form uses, with its URL relative to the page. The
  // runtime imports each before it builds the form (docs/custom-checks.md).
  checks: { name: string; url: string }[];
}
