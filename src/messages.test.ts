import { describe, expect, it } from "vitest";
import { message } from "./messages";

describe("message", () => {
  it("is in the display locale, matched by base language", () => {
    expect(message("copy", "ja")).toBe("本文をコピー");
    expect(message("copy", "ja-JP")).toBe("本文をコピー");
  });

  it("falls back to English", () => {
    expect(message("copy", "en")).toBe("Copy the body");
    expect(message("copy", "fr")).toBe("Copy the body");
  });
});
