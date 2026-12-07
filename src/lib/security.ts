/**
 * Security — path validation and traversal prevention.
 *
 * All file access must go through resolveSafePath to ensure confinement
 * to the configured vault root directory.
 */

import { resolve, relative, sep, isAbsolute, dirname, basename, join } from "node:path";
import { realpathSync, lstatSync } from "node:fs";

/**
 * Resolve a user-supplied path relative to the vault root, ensuring it stays
 * within the vault boundary. Rejects path traversal and symlink escapes.
 *
 * @param vaultRoot Canonical (realpath-resolved) vault root directory
 * @param requestedPath Relative note path (e.g. "Projects/Home Assistant/Battery.md")
 * @returns Canonical absolute path guaranteed to be inside vaultRoot
 * @throws Error if path escapes vault or targets a symlink outside vault
 */
export function resolveSafePath(vaultRoot: string, requestedPath: string): string {
  if (!requestedPath) {
    throw new Error("Path must not be empty");
  }

  // Reject obviously malicious patterns before doing any filesystem work
  const normalized = requestedPath.replace(/\\/g, "/");
  if (isAbsolute(requestedPath) || normalized.startsWith("/") || normalized.includes("\0")) {
    throw new Error("Invalid path: absolute paths and null bytes are not allowed");
  }

  const assertInVault = (path: string) => {
    const rel = relative(vaultRoot, path);
    if (rel === ".." || rel.startsWith(".." + sep) || isAbsolute(rel)) {
      throw new Error("Path escapes vault root");
    }
  };

  let ancestor = resolve(vaultRoot, requestedPath);
  assertInVault(ancestor);
  const missing: string[] = [];

  for (;;) {
    let canonical: string;
    try {
      canonical = realpathSync(ancestor);
    } catch (e: unknown) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT" || ancestor === vaultRoot) throw e;
      // A dangling symlink exists even though its target does not.
      if (lstatSync(ancestor, { throwIfNoEntry: false })?.isSymbolicLink()) throw e;
      missing.unshift(basename(ancestor));
      ancestor = dirname(ancestor);
      continue;
    }

    assertInVault(canonical);
    return join(canonical, ...missing);
  }
}

/**
 * Canonicalize the vault root directory, ensuring it exists and is a directory.
 */
export function canonicalizeVaultRoot(vaultRoot: string): string {
  try {
    const canonical = realpathSync(vaultRoot);
    const stat = lstatSync(canonical);
    if (!stat.isDirectory()) {
      throw new Error(`Vault root is not a directory: ${vaultRoot}`);
    }
    return canonical;
  } catch (e: unknown) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      throw new Error(`Vault root does not exist: ${vaultRoot}`);
    }
    throw e;
  }
}

/**
 * Validate that the index location is not inside the vault root.
 */
export function validateIndexLocation(vaultRoot: string, indexLocation: string): void {
  const canonicalIndex = resolve(indexLocation);
  if (canonicalIndex.startsWith(vaultRoot + sep) || canonicalIndex === vaultRoot) {
    throw new Error(
      `Index location must not be inside vault root. ` +
      `vaultRoot=${vaultRoot}, indexLocation=${indexLocation}`
    );
  }
}
