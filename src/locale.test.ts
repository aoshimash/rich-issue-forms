import { describe, expect, it } from "vitest";
import { localesOf, localize, pickLocale } from "./locale";

describe("localize", () => {
  const text = { default: "Requests", ja: "依頼", pt: "Pedidos" };

  it("returns a plain string in every locale", () => {
    expect(localize("Requests", "ja", "en")).toBe("Requests");
  });

  it("returns the default text for the default locale", () => {
    expect(localize(text, "en", "en")).toBe("Requests");
  });

  it("returns the translation, then the base language, then the default text", () => {
    expect(localize(text, "ja", "en")).toBe("依頼");
    expect(localize(text, "pt-BR", "en")).toBe("Pedidos");
    expect(localize(text, "de", "en")).toBe("Requests");
  });
});

describe("localesOf", () => {
  it("reports the default key as the default locale", () => {
    expect(localesOf({ default: "a", ja: "b" }, "en")).toEqual(["en", "ja"]);
    expect(localesOf("a", "en")).toEqual(["en"]);
  });
});

describe("pickLocale", () => {
  const available = ["en", "ja", "pt-BR"];

  it("takes the first preferred language that is available", () => {
    expect(pickLocale(["fr", "ja", "en"], available, "en")).toBe("ja");
  });

  it("matches a regional preference by its base language", () => {
    expect(pickLocale(["ja-JP"], available, "en")).toBe("ja");
  });

  it("matches case-insensitively", () => {
    expect(pickLocale(["pt-br"], available, "en")).toBe("pt-BR");
  });

  it("falls back to the default locale", () => {
    expect(pickLocale(["fr"], available, "en")).toBe("en");
    expect(pickLocale([], available, "en")).toBe("en");
  });
});
