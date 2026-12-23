// The parts of a page's header that the site generator writes into the page
// and the form site runtime draws again in the display locale. Both use the
// HTML written here, so that the page does not change when the runtime loads.
import { escapeHtml } from "./html";
import { localize } from "./locale";
import { message } from "./messages";
import type { Trail } from "./page-data";

// The breadcrumb trail (decision 47). `current` is the page's own title.
export function trailHtml(
  trail: Trail | undefined,
  current: string,
  locale: string,
): string {
  if (trail === undefined) return "";
  const links = trail.pages.map(({ title, href }) => {
    const text = localize(title, locale, trail.defaultLocale);
    return `<li><a href="${escapeHtml(href)}">${escapeHtml(text)}</a></li>`;
  });
  return `<nav class="rif-trail" aria-label="${escapeHtml(message("trail", locale))}"><ol>${links.join("")}<li><span aria-current="page">${escapeHtml(current)}</span></li></ol></nav>`;
}
