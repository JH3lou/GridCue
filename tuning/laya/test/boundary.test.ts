import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const PACKAGE = new URL("../../../packages/gridcue/", import.meta.url).pathname;
const SKIP = new Set(["node_modules", "dist"]);
/** A static import, a dynamic `import()` or a `require()` of anything under tuning/, or of the tuning package. */
const IMPORTS_TUNING = /(?:from\s+|import\s*\(\s*|require\s*\(\s*)["'`](?:[^"'`]*\/)?tuning\/|@gridcue-internal\/laya-tuning/;

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    if (SKIP.has(name)) return [];
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sourceFiles(path) : /\.(?:[cm]?[jt]sx?)$/.test(name) ? [path] : [];
  });

describe("the tuning pilot stays outside the package", () => {
  it("finds an import, a dynamic import() and a require() of tuning/", () => {
    const reads = (text: string) => IMPORTS_TUNING.test(text);
    expect(reads(`import { x } from "../../tuning/laya/src/gold";`)).toBe(true);
    expect(reads(`const m = await import("../../tuning/laya/src/gold");`)).toBe(true);
    expect(reads(`const m = require('../tuning/laya');`)).toBe(true);
    expect(reads(`const m = require("@gridcue-internal/laya-tuning");`)).toBe(true);
    expect(reads(`import { x } from "./tuning-fork";`)).toBe(false);
  });

  it("nothing in packages/gridcue imports from tuning/", () => {
    const files = sourceFiles(PACKAGE);
    expect(files.length).toBeGreaterThan(0);
    const offenders = files.filter((file) => IMPORTS_TUNING.test(readFileSync(file, "utf8")));
    expect(offenders).toEqual([]);
  });
});
