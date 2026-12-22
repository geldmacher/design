---
name: deploy-local-plugin
description: Build, inspect, preview, or deploy this Design source checkout to selected local Grok Build (formerly Cursor), Codex, and OpenCode installations. Use only on explicit deploy-local-plugin invocation; installing a published release is a separate operation.
disable-model-invocation: true
---

# Deploy Local Plugin

Operate only on the current repository. Never search for or deploy sibling plugins, and never invent an `--all` mode.

1. Confirm the current repository contains `package.json`, `.cursor-plugin/plugin.json`, and `scripts/local-plugin-deploy.mjs`.
2. Treat an invocation without a requested action as a standard deployment. Map the user's request exactly:
   - status or inspect: `npm run deploy:status`
   - dry run or preview: `npm run deploy:local -- --dry-run`
   - deploy or update: `npm run deploy:local`
   - full deploy or full validation: `npm run deploy:local -- --full`
   - OpenCode uninstall: `npm run deploy:uninstall`
   Resolve host scope independently: no host request means Grok Build, Codex, and OpenCode; append `--cursor-only`, `--codex-only`, or `--opencode-only` for one host. The host flags work with status, dry-run, standard, and full paths.
3. Run from the repository root. Do not manually copy plugin files, edit the personal Marketplace, remove Codex caches, trust hooks, restart Grok Build, restart Codex, or restart OpenCode. OpenCode configuration and commands are shared. Merge only this plugin's entries and preserve all unrelated settings, skill paths, and commands. Keep originals in memory and create no backups. If a shared-config write fails in the same run, deploy rewrites the original text from memory and does not copy it to disk. Uninstall removes only Design's skills entry, its own command files, and its OpenCode package.
4. Report the selected hosts, product and local versions, content hashes, destination paths, dirty provenance, applicable Codex cache verification, and whether hook trust needs manual review.
5. After a real deployment, tell the user to reload Grok Build (formerly Cursor), start a new Codex task, and/or start a new OpenCode session for the hosts that changed. Do not claim live activation until those host-specific checks happen.

Stop on any manifest identity, path-boundary, symlink, validation, swap, Marketplace, or Codex cache error. A failure before the plugin directory is replaced leaves that directory in place. A failure after replacement stops and reports; recover by installing the current GitHub release. Preserve the deploy command's verified/provisional distinction.
