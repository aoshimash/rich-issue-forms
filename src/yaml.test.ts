import { describe, expect, it } from "vitest";
import { parseYaml } from "./yaml";

describe("parseYaml", () => {
  it("reads YAML 1.1 boolean words as strings", () => {
    expect(
      parseYaml("[yes, no, Yes, No, YES, NO, on, off, On, OFF, y, n, Y, N]"),
    ).toEqual([
      "yes",
      "no",
      "Yes",
      "No",
      "YES",
      "NO",
      "on",
      "off",
      "On",
      "OFF",
      "y",
      "n",
      "Y",
      "N",
    ]);
  });

  it("reads choice values and labels written as yes and no as strings", () => {
    expect(
      parseYaml(
        "choices:\n  - value: yes\n    text: Yes\n  - value: no\n    text: No\n",
      ),
    ).toEqual({
      choices: [
        { value: "yes", text: "Yes" },
        { value: "no", text: "No" },
      ],
    });
  });

  it("keeps the core schema when the file declares YAML 1.1", () => {
    expect(parseYaml("%YAML 1.1\n---\na: yes\nb: no\n")).toEqual({
      a: "yes",
      b: "no",
    });
  });

  it("reads the YAML 1.2 core booleans as booleans", () => {
    expect(parseYaml("[true, false, True, False, TRUE, FALSE]")).toEqual([
      true,
      false,
      true,
      false,
      true,
      false,
    ]);
  });

  it("leaves dates as strings", () => {
    expect(parseYaml("due: 2026-11-22")).toEqual({ due: "2026-11-22" });
  });
});
