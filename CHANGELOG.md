# Changelog

## Unreleased

### 2026-12-13

- Fixed a security issue that allowed JavaScript frontmatter to run when reading or indexing notes. JavaScript blocks now remain in the note body as plain text. YAML frontmatter continues to work.
