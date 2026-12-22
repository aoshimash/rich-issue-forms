// A localizable string as the form library writes one: a plain string in the
// default locale, or a mapping from locale code to text with a `default` key.
export type LocalizableString =
  | string
  | { default: string; [locale: string]: string };

// The text in the default locale, or undefined for a value without one, which a
// definition that is being linted can hold.
export function defaultText(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  const text = (value as { default?: unknown } | null | undefined)?.default;
  return typeof text === "string" ? text : undefined;
}

export function baseLanguage(locale: string): string {
  const index = locale.indexOf("-");
  return index > 0 ? locale.slice(0, index) : locale;
}

// The text for `locale`: its own translation, else its base language's
// (`pt` for `pt-BR`), else the default text. Same fallback as the form library.
export function localize(
  text: LocalizableString,
  locale: string,
  defaultLocale: string,
): string {
  if (typeof text === "string" || locale === defaultLocale) {
    return typeof text === "string" ? text : text.default;
  }
  return text[locale] ?? text[baseLanguage(locale)] ?? text.default;
}

// The locales a localizable string has text for, with `default` reported as
// `defaultLocale`.
export function localesOf(
  text: LocalizableString,
  defaultLocale: string,
): string[] {
  if (typeof text === "string") return [defaultLocale];
  return Object.keys(text).map((key) =>
    key === "default" ? defaultLocale : key,
  );
}

// The display locale: the first of the requester's preferred languages that
// is available, matched exactly or by base language, else the default locale.
export function pickLocale(
  preferred: readonly string[],
  available: readonly string[],
  defaultLocale: string,
): string {
  const byLowerCase = new Map(
    available.map((locale) => [locale.toLowerCase(), locale]),
  );
  for (const wanted of preferred) {
    const match =
      byLowerCase.get(wanted.toLowerCase()) ??
      byLowerCase.get(baseLanguage(wanted).toLowerCase());
    if (match !== undefined) return match;
  }
  return defaultLocale;
}
