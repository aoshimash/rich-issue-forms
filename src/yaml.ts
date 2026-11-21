import { parse } from "yaml";

// Definitions are read with the YAML 1.2 core schema, set explicitly. Without
// the explicit schema, a `%YAML 1.1` directive in the file switches the parser
// to YAML 1.1, where `yes` and `no` are booleans.
export function parseYaml(source: string): unknown {
  return parse(source, { schema: "core" });
}
