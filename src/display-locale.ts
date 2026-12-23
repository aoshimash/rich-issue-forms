// The locale a page of the form site is shown in: the one the requester chose
// with the switcher, else the first of the browser's languages it has text for.
import { pickLocale } from "./locale";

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

export function storeLocale(locale: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // Not remembered; the switcher still works on this page.
  }
}

export function displayLocale(
  available: readonly string[],
  defaultLocale: string,
): string {
  const stored = storedLocale();
  if (stored !== null && available.includes(stored)) return stored;
  return pickLocale(navigator.languages, available, defaultLocale);
}
