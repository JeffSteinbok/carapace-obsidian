# Development

Use Node.js 24. Run `npm install`, `npm run build` and `npm test` before submitting a change.
The build generates the OpenClaw manifest and CLI. Inspect the package contents
with `npm pack --ignore-scripts --dry-run` after building.

## Releasing

Merge a reviewed version change to `main`. Run **Release** on `main` and review
the draft before publishing it. **Publish package** attaches the tarball and
starts a separate ClawHub run for stable releases. Check that run for
**Verified public**. To retry ClawHub, dispatch **Publish package** from the
same release tag with that tag as `release-tag`.

See the [release guide](docs/releasing.md) for setup, verification and recovery.
