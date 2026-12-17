# Agent instructions

- Never push directly to `main`, and never use admin/ruleset bypass. All changes go through a pull request.
- Wait for all required checks to pass before merging a PR.
- Do not create or move tags by hand. Releases go through a version-bump PR: bump `package.json` in a PR, merge it, then run the Release workflow to draft the release.
- Do not add personal access tokens to workflows; use the built-in `GITHUB_TOKEN`.
