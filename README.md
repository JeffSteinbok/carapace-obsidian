# 🦞🐚📝 carapace-obsidian

[![CI](https://github.com/JeffSteinbok/carapace-obsidian/actions/workflows/ci.yml/badge.svg)](https://github.com/JeffSteinbok/carapace-obsidian/actions/workflows/ci.yml)

Obsidian vault integration for [OpenClaw](https://github.com/JeffSteinbok/openclaw) — full-text search, note reading, graph exploration, and note management powered by SQLite FTS5.

Built with [carapace-plugin-sdk](https://github.com/JeffSteinbok/carapace-plugin-sdk). Pairs with [obsidian-onedrive](https://github.com/JeffSteinbok/obsidian-onedrive) for vault sync.

---

## Architecture

```
┌────────────────────┐        ┌───────────────────┐       ┌────────────────┐
│  Obsidian Vault    │        │  Indexer Service  │       │  Plugin        │
│  (markdown files)  │──────> │  (chokidar watch) │──────>│  (VaultReader) │
│                    │ watch  │  SQLite FTS5 DB   │ read  │  6–9 tools     │
└────────────────────┘        └───────────────────┘       └────────────────┘
```

- **Indexer service** — long-running systemd service that watches the vault directory, parses markdown (frontmatter, tags, wikilinks), and maintains a SQLite FTS5 index in WAL mode.
- **Plugin** — OpenClaw plugin that queries the index for reads and writes directly to the vault for mutations. Reads open the DB with `readonly: true` so they never conflict with the indexer; writes go to the filesystem and the indexer picks up changes automatically.

---

## Tools

The six search and reading tools are enabled by default. Set `allowWrites` to
`true` to enable `vault_write` and `vault_append`. Set `allowPermanentDelete`
to `true` separately to enable `vault_delete`, which bypasses the trash.

| Tool | Description |
|------|-------------|
| `vault_search` | Full-text search with FTS5. Auto prefix matching (`wash` → `washer`, `washing`). Falls back to LIKE substring search if no FTS results. Supports OR syntax. |
| `vault_read` | Read a single note — returns parsed content, frontmatter, tags, and wikilinks. |
| `vault_recent` | List recently modified notes, sorted by modification time. |
| `vault_tags` | List all tags used across the vault with note counts. |
| `vault_backlinks` | Find notes that link to a given note via `[[wikilinks]]`. |
| `vault_related` | Find related notes via shared wikilinks and tags, ranked by relevance. |
| `vault_write` | Create or overwrite a note. Provide a vault-relative path and full Markdown content. Creates parent directories by default. The indexer picks up the change automatically. |
| `vault_append` | Append text to an existing note. A newline is inserted automatically if the file doesn't end with one. |
| `vault_delete` | Permanently delete a note from the vault. Irreversible — the indexer removes it from the search index automatically. |

---

## Installation

### 1. Clone and build

Use Node.js 22.16.0 or later on the 22.x line, or Node.js 24.0.0 or later, for
the built-in SQLite reader and its busy timeout.

```bash
git clone https://github.com/JeffSteinbok/carapace-obsidian.git
cd carapace-obsidian
npm install && npm run build
```

### 2. Vault sync (OneDrive)

If your Obsidian vault lives on OneDrive, use [obsidian-onedrive](https://github.com/JeffSteinbok/obsidian-onedrive) to keep it synced to your server:

```bash
# Install and configure obsidian-onedrive to sync your vault to e.g. ~/OneDrive/MyVault
# The indexer will watch this directory for changes
```

### 3. Indexer service

The indexer is a long-running service that watches your vault directory and maintains the FTS5 search index. It must be running for the plugin to return results.

**Linux (systemd --user):**

```bash
# Copy the service file
cp obsidian-indexer.service ~/.config/systemd/user/

# Edit to match your paths:
#   ExecStart=/usr/bin/node /path/to/carapace-obsidian/dist/service/index.js
#   Environment=OBSIDIAN_VAULT_ROOT=/path/to/your/vault
#   Environment=OBSIDIAN_INDEX_LOCATION=/home/you/.openclaw/obsidian-index.db
nano ~/.config/systemd/user/obsidian-indexer.service

# Enable and start
systemctl --user daemon-reload
systemctl --user enable --now obsidian-indexer

# Verify it's running
systemctl --user status obsidian-indexer
journalctl --user -u obsidian-indexer -f
```

**macOS (launchd):** create `~/Library/LaunchAgents/com.openclaw.obsidian-indexer.plist` with `ProgramArguments` set to `/path/to/node /path/to/carapace-obsidian/dist/service/index.js`, the applicable variables below under `EnvironmentVariables`, `RunAtLoad` and `KeepAlive` set to true, and `StandardOutPath`/`StandardErrorPath` pointing at a log file (e.g. `~/Library/Logs/openclaw-obsidian-indexer.log`). Then:

```bash
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.openclaw.obsidian-indexer.plist

# Verify it's running
launchctl print gui/$(id -u)/com.openclaw.obsidian-indexer
tail -f ~/Library/Logs/openclaw-obsidian-indexer.log
```

Environment variables:

| Variable | Description | Default |
|----------|-------------|---------|
| `OBSIDIAN_VAULT_ROOT` | Absolute path to the Obsidian vault directory | *(required)* |
| `OBSIDIAN_EXCLUDE` | Comma-separated, case-insensitive vault-relative folders to omit from the index, e.g. `Private,Notes/Archive` | *(empty)* |
| `OBSIDIAN_INDEX_LOCATION` | Path for the SQLite FTS5 database (must be outside the vault) | `~/.openclaw/obsidian-index.db` |

On startup, the indexer removes any previously indexed notes from excluded
folders. The exclusion applies to indexed results. Direct vault tools use
their configured vault root. New index files have owner-only permissions.

### 4. Register in OpenClaw

Add the plugin to your `openclaw.json`:

```json
{
  "plugins": {
    "load": {
      "paths": ["/path/to/carapace-obsidian"]
    },
    "entries": {
      "obsidian-vault": {
        "enabled": true,
        "config": {
          "vaultRoot": "/path/to/your/vault",
          "indexLocation": "~/.openclaw/obsidian-index.db",
          "allowWrites": false,
          "allowPermanentDelete": false
        }
      }
    }
  }
}
```

Then restart the gateway:

```bash
# Linux (systemd --user)
systemctl --user restart openclaw-gateway

# macOS (launchd)
launchctl kickstart -k gui/$(id -u)/ai.openclaw.gateway
```

With this configuration, the plugin registers six tools in the gateway.

### Deploying a local build to OpenClaw

Install your local build as a packed, managed plugin instead of pointing
`plugins.load.paths` at this checkout (which drags the dev `node_modules`
into OpenClaw's update snapshots):

```bash
npm run deploy              # build → pack to out/obsidian-vault.tgz → print install command
npm run deploy -- --install # same, then run the install command
```

The install command is `openclaw plugins install npm-pack:<repo>/out/obsidian-vault.tgz --force`.
OpenClaw installs the pack into its managed plugin root along with the
package's production `dependencies`. What goes in the pack is controlled by
`"files"` in `package.json`; the deploy script lists the packed files and
refuses to deploy if `src/`, `tests/` or `node_modules/` end up in it.

The OpenClaw plugin reads the index with Node’s built-in `node:sqlite`. The
separate indexer (`dist/service/index.js`) still uses `better-sqlite3` to write
the index. Install the indexer from the checkout with a normal `npm install`
so npm can prepare its native binding, then run it as described in step 3.

When consuming raw query rows in code, use property access or `Object.hasOwn()`.
Rows returned by `node:sqlite` have a null prototype.

---

## CLI Usage

Every tool is available as a standalone CLI:

```bash
npm run build
./dist/bin/obsidian-vault.js --help
```

```bash
# Search (config via env vars)
export OBSIDIAN_VAULT_VAULT_ROOT="/path/to/vault"
export OBSIDIAN_VAULT_INDEX_LOCATION="~/.openclaw/obsidian-index.db"

./dist/bin/obsidian-vault.js vault-search "washing machine"
./dist/bin/obsidian-vault.js vault-read "Projects/My Note.md"
./dist/bin/obsidian-vault.js vault-recent
./dist/bin/obsidian-vault.js vault-tags

# Optional note editing
export OBSIDIAN_VAULT_ALLOW_WRITES=true
./dist/bin/obsidian-vault.js vault-write "Notes/New.md" "# Hello"
./dist/bin/obsidian-vault.js vault-append "Journal/2024-01-15.md" "- Added a note"

# Optional permanent deletion (irreversible)
OBSIDIAN_VAULT_ALLOW_PERMANENT_DELETE=true ./dist/bin/obsidian-vault.js vault-delete "Drafts/OldNote.md"
```

---

## Development

```bash
npm install
npm run build
npm test
```

### Project structure

```
src/
  lib/            Shared library — parser, security, schema, types
  plugin/         OpenClaw plugin — VaultReader, handlers, entry (definePlugin)
  service/        Indexer service — VaultIndexer, structured logging
tests/            Unit + integration tests
obsidian-indexer.service   systemd unit template
```

### Key design decisions

- **WAL mode** — one writer (indexer) + multiple readers (plugin, CLI) without conflicts
- **FTS5 with prefix matching** — queries like `wash` automatically become `wash*` to match `washer`, `washing`, etc.
- **LIKE fallback** — if FTS5 returns 0 results or throws a syntax error, falls back to `WHERE content LIKE '%query%'`
- **Schema versioning** — uses `PRAGMA user_version` so the plugin can detect incompatible index schemas
- **Security** — path traversal prevention ensures notes can only be read within the vault root

---

## License

MIT

## Packaging

Build and pack from a checkout with `npm run deploy`. Install the resulting
local archive using the command shown above. CI builds and tests pull requests
and pushes to `main`.
