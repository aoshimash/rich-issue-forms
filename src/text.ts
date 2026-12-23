// SPEC 6.3: CR LF and CR become LF, then white space at either end is
// removed. The body writer and the form site's completion both use it, so the
// value the form validates is the value written (decision 27).
export function normalizeText(value: string): string {
  return value.replace(/\r\n?/g, "\n").trim();
}

// The text that starts and ends the code block of a code value.
export const FENCE = "```";

// The normalized value of a `text` or `comment` field with this `codeLanguage`,
// if any. From a code value, SPEC 6.3 also removes every fence, so that no
// value ends its own code block.
export function normalizeFieldText(
  value: string,
  codeLanguage: string | undefined,
): string {
  return normalizeText(codeLanguage ? value.replaceAll(FENCE, "") : value);
}
