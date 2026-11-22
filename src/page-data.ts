import type { FormDefinition } from "./form";
import type { LocalizableString } from "./locale";

// What the site generator embeds in each page for the form site runtime.
export type PageData = NavigationData | FormData;

export interface NavigationData {
  kind: "navigation";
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
  definition: FormDefinition;
}
