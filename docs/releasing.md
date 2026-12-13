# Releasing carapace-obsidian

## Before the first automated release

Jeff publishes the first package and registers the [ClawHub trusted publisher](https://github.com/openclaw/clawhub/blob/main/docs/publishing.md#trusted-publishing-for-packages)
for `JeffSteinbok/carapace-obsidian` and **`publish.yml`** as described in
[issue #20](https://github.com/JeffSteinbok/carapace-obsidian/issues/20).
Use a fresh version for the next release. Only the ClawHub job requests an
OIDC token. No registry secrets are required. Nothing publishes to npm.

## Publish a reviewed version

1. Merge the version change in `package.json` and `package-lock.json` to
   `main`. Pushes and PR merges run CI only.
2. In Actions, run **Release** on `main`. After CI passes, it drafts
   `v<version>` at the selected commit. Check the target, version and
   generated notes. Publish the draft on GitHub when ready.
3. Follow **Publish package**. The tag must match the package version and
   the commit must be reachable from `main`. On Node 24, `npm ci` builds via
   `prepare`, then `npm pack --ignore-scripts` packs once. Check the SHA-256
   in the pack summary and the `carapace-obsidian-<version>.tgz` release asset.
4. Stable releases automatically dispatch **Publish package** from the tag
   for ClawHub's trusted publishing identity. Follow **Check ClawHub publication**
   in the dispatcher summary to the separate run. Prereleases require the
   manual dispatch below and use the `alpha`, `beta` or `rc` channel.
5. Look for **Verified public**. The job checks the downloaded release asset
   against GitHub's SHA-256 and the digest passed by the dispatcher. It checks
   ClawHub's version and SHA-256 and compares the public download byte for byte
   with the asset. A successful dispatch alone only confirms GitHub started a run.

## Recovery

If packaging or attachment failed, check the release assets first. When the
tarball is absent, retry the failed jobs. The upload refuses to overwrite an
existing asset. Stop on any commit or digest mismatch and investigate before
continuing. Never move the tag.

If the asset is present, compare its digest with the pack summary. Check the
previous ClawHub run and any submission ID. The job submits once and polls
publicly for about 30 minutes, even after an ambiguous submission error.
A 404 can mean a pending scan. Wait for it to finish and resolve any blocked
or failed scan before retrying.

To run only ClawHub, select **Publish package** at the published tag and
enter the same tag as `release-tag`. Supply the original commit and pack
SHA-256 in `release-sha` and `release-digest` for additional verification.
Alternatively, set `tag` to the published tag in a checkout and run

```sh
gh workflow run publish.yml --ref "$tag" -f release-tag="$tag"
```

This reuses the attached tarball without a new version, build or upload.
Runs for the same tag serialize. If the public artifact already matches,
the job succeeds without submitting again.
