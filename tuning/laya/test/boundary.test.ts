import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const PACKAGE = new URL("../../../packages/gridcue/", import.meta.url).pathname;
const SKIP = new Set(["node_modules", "dist"]);

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    if (SKIP.has(name)) return [];
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sourceFiles(path) : /\.(?:[cm]?[jt]sx?)$/.test(name) ? [path] : [];
  });

describe("the tuning pilot stays outside the package", () => {
  it("nothing in packages/gridcue imports from tuning/", () => {
    const files = sourceFiles(PACKAGE);
    expect(files.length).toBeGreaterThan(0);
    const offenders = files.filter((file) =>
      /from\s+["'](?:[^"']*\/)?tuning\/|@gridcue-internal\/laya-tuning/.test(readFileSync(file, "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});
