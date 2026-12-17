<p align="center">
  <img src="https://raw.githubusercontent.com/JeffSteinbok/carapace-obsidian/main/assets/app-logo-245.png" width="180" alt="Carapace Obsidian logo">
</p>

# Carapace Obsidian

[![ClawHub](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fclawhub.ai%2Fapi%2Fv1%2Fpackages%2F%2540jeffsteinbok%252Fcarapace-obsidian&query=%24.package.latestVersion&label=ClawHub&color=blue&style=flat)](https://clawhub.ai/jeffsteinbok/plugins/carapace-obsidian) [![CI](https://github.com/JeffSteinbok/carapace-obsidian/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/JeffSteinbok/carapace-obsidian/actions/workflows/ci.yml)

Search and explore your Obsidian vault in OpenClaw with `carapace-obsidian`, built on the [Carapace plugin SDK](https://github.com/JeffSteinbok/carapace-plugin-sdk).

## Contents

- [Key features](#key-features)
- [Installation](#installation)
  - [ClawHub (recommended)](#clawhub-recommended)
  - [Local clone](#local-clone)
- [Configuration](#configuration)
  - [Start the indexer](#start-the-indexer)
  - [Configure and restart OpenClaw](#configure-and-restart-openclaw)
- [Tools](#tools)
- [Development](https://github.com/JeffSteinbok/carapace-obsidian/blob/main/DEVELOPMENT.md)
- [License](#license)

## Key features

- Search note text by word or prefix and browse recent notes.
- Read notes and frontmatter, follow backlinks, and find related notes by shared tags and links.
- Six read tools are enabled by default. Set `allowWrites` to create, overwrite, or append to notes. Permanent deletion bypasses the trash and requires a separate opt-in with `allowPermanentDelete`.

## Installation

Use Node.js 24 or later, or Node.js 22.16.0 or later on the 22.x line.
Choose one installation method, then complete [Configuration](#configuration).

### ClawHub (recommended)

```bash
openclaw plugins install carapace-obsidian
```

### Local clone

```bash
git clone https://github.com/JeffSteinbok/carapace-obsidian.git
cd carapace-obsidian
npm ci
npm run build
cd ..
openclaw plugins install ./carapace-obsidian --link --force
```

Keep the checkout in place because OpenClaw links to it.

## Configuration

Make your vault available as a local folder on the machine running OpenClaw.

> **Tip for OneDrive users**
>
> Create a separate Microsoft account for OpenClaw. From your main OneDrive, share only the vault folder with that account. Sign in with the separate account on the OpenClaw machine and sync the folder locally. This keeps the rest of your OneDrive private.

### Start the indexer

The indexer watches the vault and updates the local search database. Keep it running for either installation method. Use the installed plugin directory for ClawHub or the checkout for a local clone wherever you see `/path/to/carapace-obsidian` below.

To run it in the foreground, open a separate terminal and set your vault path.

```bash
cd /path/to/carapace-obsidian
export OBSIDIAN_VAULT_ROOT="/path/to/your/vault"
node dist/service/index.js
```

For automatic startup, follow the [service setup guide](https://github.com/JeffSteinbok/carapace-obsidian/blob/main/DEVELOPMENT.md#running-the-indexer-as-a-service) for Linux or macOS.

| Variable | Description | Default |
|----------|-------------|---------|
| `OBSIDIAN_VAULT_ROOT` | Absolute path to the Obsidian vault directory | *(required)* |
| `OBSIDIAN_EXCLUDE` | Comma-separated, case-insensitive vault-relative folders to omit from the index, e.g. `Private,Notes/Archive` | *(empty)* |
| `OBSIDIAN_INDEX_LOCATION` | Path for the SQLite FTS5 database (must be outside the vault) | `~/.openclaw/obsidian-index.db` |

On startup, the indexer removes any previously indexed notes from excluded
folders. The exclusion applies to indexed results. Direct vault tools use
their configured vault root. New index files have owner-only permissions.

### Configure and restart OpenClaw

Merge the following entry into `openclaw.json`. Use the same vault and database paths as the indexer.

```json
{
  "plugins": {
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

Restart the gateway with the command for your platform.

```bash
# Linux (systemd --user)
systemctl --user restart openclaw-gateway

# macOS (launchd)
launchctl kickstart -k gui/$(id -u)/ai.openclaw.gateway
```

With this configuration, the plugin registers six tools in the gateway.

## Tools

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

## License

MIT
