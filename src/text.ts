// SPEC 6.3: CR LF and CR become LF, then white space at either end is
// removed. The body writer and the form site's completion both use it, so the
// value the form validates is the value written (decision 27).
export function normalizeText(value: string): string {
  return value.replace(/\r\n?/g, "\n").trim();
}
