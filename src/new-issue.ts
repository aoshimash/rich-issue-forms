// The new-issue URL that the form site opens on completion (SPEC 6.1,
// decisions 4 and 22), and the repository it belongs to (decision 28).
import type { WrittenIssue } from "./issue-body";

// The repository whose new-issue page the form site opens.
export interface Repository {
  owner: string;
  name: string;
}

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

// The new-issue URL with `title`, and `body` when given, and no other query
// parameter (SPEC 8). Every character of the result is ASCII, so its length is
// its size in bytes.
export function newIssueUrl(
  repository: Repository,
  title: string,
  body?: string,
): string {
  let url = `https://github.com/${repository.owner}/${repository.name}/issues/new?title=${encodeURIComponent(title)}`;
  if (body !== undefined) url += `&body=${encodeURIComponent(body)}`;
  return url;
}

// How the written issue reaches the new-issue page: in the URL, or, when the
// URL with the body would be longer than the limit, through the clipboard
// with the URL carrying the title only (decision 22).
export type Handover =
  | { kind: "prefilled"; url: string }
  | { kind: "clipboard"; url: string; body: string };

export function handover(
  repository: Repository,
  issue: WrittenIssue,
): Handover {
  const url = newIssueUrl(repository, issue.title, issue.body);
  if (url.length <= MAX_URL_BYTES) return { kind: "prefilled", url };
  return {
    kind: "clipboard",
    url: newIssueUrl(repository, issue.title),
    body: issue.body,
  };
}
