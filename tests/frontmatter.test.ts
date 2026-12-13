import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterEach, expect, it, vi } from "vitest";
import { parseNote } from "../src/lib/parser.js";
import { handleRead } from "../src/plugin/handlers.js";
import { VaultIndexer } from "../src/service/indexer.js";

function note(body: string, language = "js") {
  return `---${language}
(globalThis.frontmatterExecuted = true, { title: "Unexpected" })
---
${body}`;
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, "frontmatterExecuted");
});

it.each(["js", "javascript", "JavaScript"])("treats %s frontmatter as text", (language) => {
  const raw = note("Direct", language);
  const parsed = parseNote(raw, "Note.md");
  expect(globalThis).not.toHaveProperty("frontmatterExecuted");
  expect(parsed).toMatchObject({ content: raw, frontmatter: {} });
});

it("rejects executable YAML tags", () => {
  const raw = "---\nvalue: !!js/function 'function () {}'\n---\nBody";
  expect(parseNote(raw, "Note.md")).toMatchObject({ content: raw, frontmatter: {} });
});

it("keeps JavaScript inert during vault_read, startup and watched changes", async () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), "frontmatter-"));
  const vaultRoot = join(root, "vault");
  mkdirSync(vaultRoot);
  const config = { vaultRoot, indexLocation: join(root, "index.db") };
  const path = join(vaultRoot, "Note.md");
  const indexer = new VaultIndexer(config);
  let db: Database.Database | undefined;
  try {
    const initial = note("Initial");
    writeFileSync(path, initial);
    const result = handleRead(config, "Note.md");
    expect(globalThis).not.toHaveProperty("frontmatterExecuted");
    expect(result).toMatchObject({ output: { content: initial, frontmatter: {} } });

    await indexer.start();
    db = new Database(config.indexLocation, { readonly: true });
    const row = db.prepare("SELECT content, frontmatter_json FROM notes WHERE path = 'Note.md'");
    expect(globalThis).not.toHaveProperty("frontmatterExecuted");
    expect(row.get()).toEqual({ content: initial, frontmatter_json: "{}" });

    const changed = note("Changed body");
    writeFileSync(path, changed);
    await vi.waitFor(() => expect(row.get()).toEqual({ content: changed, frontmatter_json: "{}" }),
      { timeout: 3000 });
    expect(globalThis).not.toHaveProperty("frontmatterExecuted");
  } finally {
    db?.close();
    await indexer.shutdown();
    rmSync(root, { recursive: true, force: true });
  }
});
