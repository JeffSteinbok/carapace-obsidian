# Repository instructions

- Use a feature branch and a pull request for every change. Never push directly to `main`, including force pushes.
- Never bypass branch protection or rulesets, or ask anyone to bypass them. Never use an admin merge or `--admin`.
- Wait for all required checks to pass before merging. Never enable auto-merge to skip the wait.
- Never commit secrets or tokens.

## Versions and releases

Change the version in `package.json` only through a normal pull request. After it merges, the manually triggered Release workflow on `main` runs CI and drafts a release using that version. Publishing the release triggers the Publish package workflow.

## Local checks

Use Node.js 24 and run `npm install`, `npm run build`, then `npm test`.
