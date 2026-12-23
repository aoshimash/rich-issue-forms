// The new-issue URL that the form site opens on completion (SPEC 6.1,
// decisions 4, 22, and 52), and the repository it belongs to (decision 29).
import type { WrittenIssue } from "./issue-body";

// The repository whose new-issue page the form site opens.
export interface Repository {
  owner: string;
  name: string;
}

// A page of the local preview that stands in for GitHub's new-issue page, given
// as its path (decision 66).
export interface StandIn {
  newIssuePage: string;
}

export type NewIssueTarget = Repository | StandIn;

// A shape check, not GitHub's complete naming rules: it keeps anything that
// could change the URL's path or start its query or fragment out of the URL.
const OWNER = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
const NAME = /^[A-Za-z0-9._-]{1,100}$/;

export class RepositoryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RepositoryError";
  }
}

// Reads `<owner>/<name>`, the form of `github.repository` in a workflow.
export function parseRepository(text: string): Repository {
  const parts = text.split("/");
  const [owner, name] = parts;
  if (
    parts.length !== 2 ||
    owner === undefined ||
    name === undefined ||
    !OWNER.test(owner) ||
    !NAME.test(name) ||
    name === "." ||
    name === ".."
  ) {
    throw new RepositoryError(
      `"${text}" is not a repository in the form <owner>/<name>`,
    );
  }
  return { owner, name };
}

// The repository of a github.com remote URL, as `git remote get-url` prints
// it: `https://github.com/<owner>/<name>`, `git@github.com:<owner>/<name>`, or
// `ssh://git@github.com/<owner>/<name>`, each with or without `.git`.
export function repositoryFromRemote(url: string): Repository {
  const match =
    /^(?:https:\/\/(?:[^@/]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([^/]+\/[^/]+?)(?:\.git)?\/?$/.exec(
      url.trim(),
    );
  if (match?.[1] === undefined) {
    // The URL is not repeated: a remote URL can carry a credential.
    throw new RepositoryError("the remote is not a github.com repository");
  }
  return parseRepository(match[1]);
}

// Measured in Chrome, Safari, and Firefox: 8,191 bytes open the new-issue
// page, 8,192 do not (decision 22). The limit counts the whole URL.
export const MAX_URL_BYTES = 8191;

// The new-issue URL with `template`, `title`, and `body` when given, and no
// other query parameter (SPEC 8). `template` names a Markdown issue template;
// `body` replaces its text (decision 52). Every character of the result is ASCII, so its length is
// its size in bytes. Throws URIError for text with a lone UTF-16 surrogate,
// which has no UTF-8 encoding.
export function newIssueUrl(
  target: NewIssueTarget,
  title?: string,
  body?: string,
  template?: string,
): string {
  const query: string[] = [];
  if (template !== undefined)
    query.push(`template=${encodeURIComponent(template)}`);
  if (title !== undefined) query.push(`title=${encodeURIComponent(title)}`);
  if (body !== undefined) query.push(`body=${encodeURIComponent(body)}`);
  const base =
    "newIssuePage" in target
      ? target.newIssuePage
      : `https://github.com/${target.owner}/${target.name}/issues/new`;
  return query.length === 0 ? base : `${base}?${query.join("&")}`;
}

// How the written issue reaches the new-issue page: in the URL, or, when the
// URL with the body would be longer than the limit, through the clipboard
// with the URL carrying the title only (decision 22). When even the URL with
// the title only would be longer than the limit, the URL carries neither, and
// the title is handed over with the body. Every URL names the template, if the
// form has one.
export type Handover =
  | { kind: "prefilled"; url: string }
  | { kind: "clipboard"; url: string; body: string; title?: string };

export function handover(
  target: NewIssueTarget,
  issue: WrittenIssue,
  template?: string,
): Handover {
  const url = newIssueUrl(target, issue.title, issue.body, template);
  if (url.length <= MAX_URL_BYTES) return { kind: "prefilled", url };
  const titleOnly = newIssueUrl(target, issue.title, undefined, template);
  if (titleOnly.length <= MAX_URL_BYTES) {
    return { kind: "clipboard", url: titleOnly, body: issue.body };
  }
  return {
    kind: "clipboard",
    url: newIssueUrl(target, undefined, undefined, template),
    body: issue.body,
    title: issue.title,
  };
}
