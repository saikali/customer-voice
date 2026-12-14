import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { z } from "zod";

/** Reads a JSON file and validates it. Fails loudly on a schema mismatch. */
export function readJson<T extends z.ZodTypeAny>(path: string, schema: T): z.infer<T> {
  return schema.parse(JSON.parse(readFileSync(path, "utf8")));
}

/** Writes pretty JSON with a trailing newline, creating folders as needed. */
export function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}
