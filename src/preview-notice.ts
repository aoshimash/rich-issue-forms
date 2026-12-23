// What the local preview's server (src/preview.ts) and the script it adds to a
// page (src/preview-page.ts) agree on. The paths start with `_`, so they cannot
// collide with a page (decision 19).
export const EVENTS_PATH = "/_preview/events";
export const COMMENTS_PATH = "/_preview/comments";
export const MENU_MAP_PATH = "/_preview/menu";

export const PREVIEW_NOTICE_ID = "rich-issue-forms-preview";
export const MENU_MAP_DATA_ID = "rich-issue-forms-menu-map";
