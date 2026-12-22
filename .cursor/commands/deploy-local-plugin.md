# Deploy local plugin

Operate only on the current plugin repository. Select the exact requested path:

- status: `npm run deploy:status`
- dry run: `npm run deploy:local -- --dry-run`
- standard deploy: `npm run deploy:local`
- full deploy: `npm run deploy:local -- --full`

Run Grok Build, Codex, and OpenCode by default. Append `--cursor-only`, `--codex-only`, or `--opencode-only` for one host; the host flags work with status, dry-run, standard, and full paths. `--cursor-only` selects Grok Build.

Do not add an `--all` mode, manually copy bundles, edit the personal Marketplace, delete Codex caches, trust hooks, or restart a host. Report the selected hosts, installed local versions, receipts, applicable Codex cache verification, dirty provenance, and changed hooks. After a real deployment, require the user to reload Grok Build (formerly Cursor), start a new Codex task, and/or start a new OpenCode session for the hosts that changed before claiming live activation. A failure after replacement stops and reports; recover by installing the current GitHub release.
