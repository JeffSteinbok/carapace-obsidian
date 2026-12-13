# Development

Use Node.js 24. Run `npm ci`, `npm run build` and `npm test` before submitting a change.
The build generates the OpenClaw manifest and CLI. Inspect the package contents
with `npm pack --ignore-scripts --dry-run` after building.

CI builds and tests pull requests and pushes to `main`.

## Architecture

```
┌────────────────────┐        ┌───────────────────┐       ┌────────────────┐
│  Obsidian Vault    │        │  Indexer Service  │       │  Plugin        │
│  (markdown files)  │──────> │  (chokidar watch) │──────>│  (VaultReader) │
│                    │ watch  │  SQLite FTS5 DB   │ read  │  6–9 tools     │
└────────────────────┘        └───────────────────┘       └────────────────┘
```

- **Indexer service** — long-running service that watches the vault directory, parses markdown (frontmatter, tags, wikilinks), and maintains a SQLite FTS5 index in WAL mode.
- **Plugin** — OpenClaw plugin that queries the index for reads and writes directly to the vault for mutations. Reads open the DB with `readonly: true` so they never conflict with the indexer. Writes go to the filesystem and the indexer picks up changes automatically.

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

## Running the indexer as a service

Use your installed plugin directory or local checkout for `/path/to/carapace-obsidian`. Set the Node.js executable and vault paths for your machine.

### Linux (systemd)

```bash
cd /path/to/carapace-obsidian
mkdir -p ~/.config/systemd/user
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

### macOS (launchd)

Create `~/Library/LaunchAgents/com.openclaw.obsidian-indexer.plist` with `ProgramArguments` set to `/path/to/node /path/to/carapace-obsidian/dist/service/index.js`, the [indexer variables](README.md#start-the-indexer) under `EnvironmentVariables`, `RunAtLoad` and `KeepAlive` set to true, and `StandardOutPath`/`StandardErrorPath` pointing at a log file (e.g. `~/Library/Logs/openclaw-obsidian-indexer.log`). Load the service and check its logs.

```bash
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.openclaw.obsidian-indexer.plist

# Verify it's running
launchctl print gui/$(id -u)/com.openclaw.obsidian-indexer
tail -f ~/Library/Logs/openclaw-obsidian-indexer.log
```

## Deploying a local build to OpenClaw

To test a managed installation, pack the local build. This keeps the checkout’s
development dependencies out of OpenClaw’s update snapshots.

```bash
npm run deploy              # build → pack to out/obsidian-vault.tgz → print install command
npm run deploy -- --install # same, then run the install command
```

The install command is `openclaw plugins install npm-pack:<repo>/out/obsidian-vault.tgz --force`.
OpenClaw installs the pack into its managed plugin root along with the
package's production `dependencies`. What goes in the pack is controlled by
`"files"` in `package.json`. The deploy script lists the packed files and
refuses to deploy if `src/`, `tests/` or `node_modules/` end up in it.

The OpenClaw plugin reads the index with Node’s built-in `node:sqlite`. The
separate indexer (`dist/service/index.js`) still uses `better-sqlite3` to write
the index. Run `npm ci` in the checkout to prepare its native binding
before [starting the indexer](README.md#start-the-indexer).

When consuming raw query rows in code, use property access or `Object.hasOwn()`.
Rows returned by `node:sqlite` have a null prototype.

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

## Releasing

Merge a reviewed version change to `main`. Run **Release** on `main` and review
the draft before publishing it. **Publish package** attaches the tarball and
starts a separate ClawHub run for stable releases. Check that run for
**Verified public**. To retry ClawHub, dispatch **Publish package** from the
same release tag with that tag as `release-tag`.

See the [release guide](docs/releasing.md) for setup, verification and recovery.
