import { readFileSync, writeFileSync } from "node:fs";

const path = new URL("../openclaw.plugin.json", import.meta.url);
const manifest = JSON.parse(readFileSync(path, "utf8"));

// SDK CI checks entry after a standalone build. Clean up in prepare because
// Publish runs npm ci followed by npm pack --ignore-scripts. OpenClaw loads
// the packaged adapter from package.json's openclaw.extensions.
delete manifest.entry;
delete manifest.openclaw;
delete manifest.source;

writeFileSync(path, JSON.stringify(manifest, null, 2) + "\n");
