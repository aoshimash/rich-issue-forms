import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  commentFile,
  type PageComment,
  parseComment,
} from "./preview-comments";

const comment: PageComment = {
  path: "/",
  part: "page",
  label: "Requests",
  comment: "One\ntwo",
};

describe("parseComment", () => {
  it("takes the known keys only", () => {
    expect(
      parseComment(JSON.stringify({ ...comment, id: 9, other: "x" })),
    ).toEqual(comment);
  });

  it.each([
    "",
    "null",
    "[]",
    JSON.stringify({ ...comment, comment: " " }),
    JSON.stringify({ ...comment, label: undefined }),
    JSON.stringify({ ...comment, form: 1 }),
  ])("refuses %s", (text) => {
    expect(parseComment(text)).toBeUndefined();
  });
});

describe("commentFile", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "preview-comments-test-"));
  });
  afterEach(() => rmSync(dir, { recursive: true }));

  it("numbers on from the comments the file has, one on each line", () => {
    const path = join(dir, "comments.jsonl");
    const add = commentFile(path);
    add(comment);
    add(comment);
    commentFile(path)(comment);
    const lines = readFileSync(path, "utf8").trimEnd().split("\n");
    expect(lines.map((line) => JSON.parse(line).id)).toEqual([1, 2, 3]);
  });
});
