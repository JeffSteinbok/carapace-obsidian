/**
 * Obsidian plugin entry — creates the plugin registration for OpenClaw.
 *
 * Vault reads with optional editing and deletion. Queries the FTS5 index
 * maintained by the obsidian-indexer service.
 */

import { definePlugin } from "carapace-plugin-sdk";
import { Type } from "@sinclair/typebox";
import { resolve } from "node:path";
import { homedir } from "node:os";
import {
  canonicalizeVaultRoot,
  validateIndexLocation,
  type VaultConfig,
} from "../lib/index.js";
import { VaultReader } from "./reader.js";
import {
  handleSearch,
  handleRead,
  handleRecent,
  handleTags,
  handleBacklinks,
  handleRelated,
  handleWrite,
  handleAppend,
  handleDelete,
} from "./handlers.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function expandHome(p: string): string {
  if (p.startsWith("~/") || p === "~") {
    return resolve(homedir(), p.slice(2));
  }
  return p;
}

interface ResolvedConfig extends VaultConfig {
  _reader?: VaultReader;
}

function resolveConfig(raw: { vaultRoot: string; indexLocation?: string }): ResolvedConfig {
  const vaultRoot = raw.vaultRoot.trim();
  if (!vaultRoot) throw new Error("obsidian plugin requires 'vaultRoot' configuration");

  const rawIndex = (raw.indexLocation ?? "").trim() || "~/.openclaw/obsidian-index.db";
  const canonicalRoot = canonicalizeVaultRoot(expandHome(vaultRoot));
  const indexLocation = resolve(expandHome(rawIndex));
  validateIndexLocation(canonicalRoot, indexLocation);

  return { vaultRoot: canonicalRoot, indexLocation };
}

/** Lazily create and cache a VaultReader per config. */
function getReader(config: { vaultRoot: string; indexLocation?: string }): VaultReader {
  const resolved = config as ResolvedConfig;
  if (!resolved._reader) {
    const cfg = resolveConfig(config);
    resolved._reader = new VaultReader(cfg.indexLocation);
    // Copy resolved paths back
    resolved.vaultRoot = cfg.vaultRoot;
    resolved.indexLocation = cfg.indexLocation;
  }
  return resolved._reader;
}

// ---------------------------------------------------------------------------
// Plugin definition
// ---------------------------------------------------------------------------

const createVaultEntry = definePlugin({
  id: "obsidian-vault",
  name: "Obsidian Vault",
  description: "Search, read and explore Obsidian notes. Editing and permanent deletion are separate opt-ins.",

  configSchema: Type.Object({
    vaultRoot: Type.String({
      description: "Absolute path to the Obsidian vault root directory",
    }),
    allowWrites: Type.Optional(Type.Boolean({
      description: "Allow creating, overwriting and appending notes",
      default: false,
    })),
    allowPermanentDelete: Type.Optional(Type.Boolean({
      description: "Allow permanently deleting notes without using the trash",
      default: false,
    })),
    indexLocation: Type.Optional(
      Type.String({
        description: "Path for the SQLite index database (must be outside vaultRoot)",
        default: "~/.openclaw/obsidian-index.db",
      }),
    ),
  }),

  tools: (tool) => [
    tool({
      name: "vault_search",
      label: "Vault Search",
      description:
        "Full-text search across all notes in the Obsidian vault. Returns ranked results with snippets. " +
        "Uses prefix matching by default (e.g. 'wash' finds 'washer', 'washing'). " +
        "Falls back to substring search if no FTS results found. " +
        "Tip: try multiple related terms with OR (e.g. 'washer OR washing OR laundry').",
      parameters: Type.Object({
        query: Type.String({ description: "Search query string (FTS5 syntax supported)" }),
        limit: Type.Optional(
          Type.Number({ description: "Maximum number of results (default: 20)", default: 20, minimum: 1, maximum: 100 }),
        ),
      }),
      async execute(params, config) {
        const reader = getReader(config);
        const query = (params.query ?? "").trim();
        const limit = Math.min(Math.max(Number(params.limit) || 20, 1), 100);
        return handleSearch(reader, query, limit);
      },
    }),

    tool({
      name: "vault_read",
      label: "Vault Read",
      description:
        "Read a single note from the Obsidian vault. Returns parsed content, frontmatter, tags, and wikilinks.",
      parameters: Type.Object({
        path: Type.String({
          description: "Relative path to the note within the vault (e.g. 'Projects/Home Assistant/Battery Monitoring.md')",
        }),
      }),
      async execute(params, config) {
        getReader(config); // ensure config is resolved
        const resolved = resolveConfig(config);
        const notePath = (params.path ?? "").trim();
        return handleRead(resolved, notePath);
      },
    }),

    tool({
      name: "vault_recent",
      label: "Vault Recent Notes",
      description: "List recently modified notes, sorted by modification time.",
      parameters: Type.Object({
        limit: Type.Optional(
          Type.Number({ description: "Maximum number of results (default: 20)", default: 20, minimum: 1, maximum: 100 }),
        ),
      }),
      async execute(params, config) {
        const reader = getReader(config);
        const limit = Math.min(Math.max(Number(params.limit) || 20, 1), 100);
        return handleRecent(reader, limit);
      },
    }),

    tool({
      name: "vault_tags",
      label: "Vault Tags",
      description: "List all tags used across the Obsidian vault.",
      parameters: Type.Object({}),
      async execute(_params, config) {
        const reader = getReader(config);
        return handleTags(reader);
      },
    }),

    tool({
      name: "vault_backlinks",
      label: "Vault Backlinks",
      description: "Find notes that link to a given note using [[wikilinks]].",
      parameters: Type.Object({
        path: Type.String({ description: "Path of the target note to find backlinks for" }),
      }),
      async execute(params, config) {
        const reader = getReader(config);
        const notePath = (params.path ?? "").trim();
        return handleBacklinks(reader, notePath);
      },
    }),

    tool({
      name: "vault_related",
      label: "Vault Related Notes",
      description:
        "Find notes related to a given note via wikilinks and shared tags. " +
        "Returns results sorted by relevance with relationship reasons.",
      parameters: Type.Object({
        path: Type.String({ description: "Path of the note to find related notes for" }),
      }),
      async execute(params, config) {
        const reader = getReader(config);
        const notePath = (params.path ?? "").trim();
        return handleRelated(reader, notePath);
      },
    }),

    tool({
      name: "vault_write",
      label: "Vault Write",
      description:
        "Create or overwrite a note in the Obsidian vault. " +
        "Provide a vault-relative path (e.g. 'Projects/MyNote.md') and the full Markdown content. " +
        "Creates the file if it does not exist, or replaces it entirely if it does. " +
        "The indexer will automatically pick up the change.",
      parameters: Type.Object({
        path: Type.String({
          description: "Vault-relative path to the note (e.g. 'Projects/MyNote.md')",
        }),
        content: Type.String({
          description: "Full Markdown content to write",
        }),
        createDirs: Type.Optional(
          Type.Boolean({
            description: "Create missing parent directories (default: true)",
            default: true,
          }),
        ),
      }),
      async execute(params, config) {
        const resolved = resolveConfig(config);
        const notePath = (params.path ?? "").trim();
        const content = params.content ?? "";
        const createDirs = params.createDirs !== false;
        return handleWrite(resolved, notePath, content, createDirs);
      },
    }),

    tool({
      name: "vault_append",
      label: "Vault Append",
      description:
        "Append text to an existing note in the Obsidian vault. " +
        "The note must already exist. A newline is inserted automatically if the file doesn't end with one.",
      parameters: Type.Object({
        path: Type.String({
          description: "Vault-relative path to the note (e.g. 'Journal/2024-01-15.md')",
        }),
        content: Type.String({
          description: "Markdown text to append",
        }),
      }),
      async execute(params, config) {
        const resolved = resolveConfig(config);
        const notePath = (params.path ?? "").trim();
        const content = params.content ?? "";
        return handleAppend(resolved, notePath, content);
      },
    }),

    tool({
      name: "vault_delete",
      label: "Vault Delete",
      description:
        "Permanently delete a note from the Obsidian vault. " +
        "This is irreversible — the file is removed from disk. " +
        "The indexer will automatically remove it from the search index.",
      parameters: Type.Object({
        path: Type.String({
          description: "Vault-relative path to the note to delete (e.g. 'Drafts/OldNote.md')",
        }),
      }),
      async execute(params, config) {
        const resolved = resolveConfig(config);
        const notePath = (params.path ?? "").trim();
        return handleDelete(resolved, notePath);
      },
    }),
  ],
});

// The manifest describes every capability. Expose only enabled tools to the
// host and CLI. The SDK reads CLI environment variables as strings.
function enabled(value: unknown): boolean {
  return value === true || value === "true";
}

export function createEntry() {
  const entry = createVaultEntry();
  return {
    ...entry,
    register(api: Parameters<typeof entry.register>[0]) {
      const config = api.pluginConfig;
      entry.register({
        pluginConfig: config,
        logger: api.logger,
        registerTool(tool, options) {
          const name = options?.name;
          if (!name) throw new Error("Expected a named vault tool");
          if (name === "vault_delete" && !enabled(config?.allowPermanentDelete)) return;
          if ((name === "vault_write" || name === "vault_append") && !enabled(config?.allowWrites)) return;
          api.registerTool(tool, options);
        },
      });
    },
  };
}
