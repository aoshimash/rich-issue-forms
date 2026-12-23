// The folders of the site definition, read by name only: each folder is a
// navigation page, and holds the page's own file, the form definitions that
// belong to it, and the folders of the pages below it
// (docs/site-definition.md, Structure).
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

export const SITE_DIR = "site";
export const PAGE_FILE = "_page.yaml";
const FORM_EXTENSION = ".yaml";

export interface SiteFolder {
  path: string;
  // The folder's name, which is the page's identifier.
  name: string;
  hasPageFile: boolean;
  // In name order. A form's name is its file's, without the extension, which
  // is the form ID.
  forms: { path: string; name: string }[];
  folders: SiteFolder[];
  // The paths of entries that are none of these.
  others: string[];
}

// Reads the folder at `path` and every folder in it. A name that starts with
// `.` is a file of the operating system or an editor, and is skipped.
export function readSiteFolder(path: string, name: string): SiteFolder {
  const folder: SiteFolder = {
    path,
    name,
    hasPageFile: false,
    forms: [],
    folders: [],
    others: [],
  };
  const entries = readdirSync(path, { withFileTypes: true })
    .filter((entry) => !entry.name.startsWith("."))
    .sort((a, b) => (a.name < b.name ? -1 : 1));
  for (const entry of entries) {
    const entryPath = join(path, entry.name);
    // A link to a directory is not followed: it could lead back up.
    if (entry.isDirectory()) {
      folder.folders.push(readSiteFolder(entryPath, entry.name));
    } else if (!statSync(entryPath, { throwIfNoEntry: false })?.isFile()) {
      folder.others.push(entryPath);
    } else if (entry.name === PAGE_FILE) {
      folder.hasPageFile = true;
    } else if (entry.name.endsWith(FORM_EXTENSION)) {
      folder.forms.push({
        path: entryPath,
        name: entry.name.slice(0, -FORM_EXTENSION.length),
      });
    } else {
      folder.others.push(entryPath);
    }
  }
  return folder;
}
