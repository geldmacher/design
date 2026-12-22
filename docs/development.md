# Developing Design

Use this guide when changing the plugin itself or installing a development copy from source. To use a stable release in your website or web-app project, start with [installation](installation.md).

## Make a source change

Repository agents share the concise development contract in [AGENTS.md](../AGENTS.md). It guides repository work and is not a plugin runtime component in any target.

```bash
npm ci
npm run release-check
git diff --check
```

Run these commands from the repository root. `npm ci` installs the pinned development dependencies; `release-check` validates the source, documentation links, generated packages, and tests. `git diff --check` catches whitespace errors.

### Editing documentation

Keep the [main README](../README.md) focused on the benefit, installation, and a first request. Put explanations and examples in the [usage guide](usage.md), and add new guides to the [documentation index](README.md).

Two documentation surfaces are generated:

- For `docs/commands.md`, edit the first-party explanations in `scripts/build-command-reference.mjs`, then run `npm run build:commands`. The command inventory comes from pinned Impeccable; update it only through the maintenance workflow.
- For Grok Build, Codex, and OpenCode package READMEs, edit `packageReadme(host)` in `scripts/build-plugin-targets.mjs`, then run `npm run build:targets`.

The release packages include `docs/installation.md`. Keep its local links valid inside the package as well as in this repository.

### Upstream updates and releases

Impeccable is reproducibly pinned; see [upstream provenance](../upstream/README.md) and the [maintainer workflow](impeccable-maintenance.md). Runtime verification is documented separately for [Grok Build](runtime-smoke.md) and [Codex](codex-runtime-smoke.md). Repository checks and isolated target simulations do not prove real client discovery, hook trust, Marketplace behavior, or publication.

In this source checkout, invoke `$update-impeccable` in Codex or `/update-impeccable` in Grok Build to update the bundled skill to the latest stable Impeccable release. One invocation authorizes checking, preparing, reviewing, and applying a verified candidate without another confirmation, followed by the repository gates. This source-only maintainer skill preserves unrelated local changes and stops on conflicting update paths or failed verification. It does not install the plugin into a host, commit, push, or publish. See [Impeccable maintenance](impeccable-maintenance.md) for the complete flow and failure states.

For `$release-plugin` or `/release-plugin`, follow the [Release Plugin skill](../.agents/skills/release-plugin/SKILL.md), the authority for version selection, preparation, publication, and retry boundaries. [GitHub Release validation](release-validation.md) describes the script and its evidence.

## Pinned native Impeccable engine

Impeccable 4.13.16 uses pinned engine 0.1.51. Plugin packages carry the schema-2 provenance pin (`licenses/impeccable-pin.json`) for macOS ARM64/x64, Linux ARM64/x64, and Windows x64 instead of bundling all five binaries. Node.js 22+ remains required by the Design integration. On first execution for a pinned version, the launcher downloads only the active host's matching platform binary over HTTPS from the pinned GitHub release, verifies its exact byte size and SHA-256 checksum against the vendored pin before atomic installation into the OS/XDG local cache (overridable via `GELDMACHER_DESIGN_ENGINE_CACHE_DIR`), and executes only that verified binary. Optional project hooks encountering an empty cache allow edits immediately and trigger a single-flight background download without blocking or restarting on every edit. Unpinned downloads, self-updates, and external `IMPECCABLE_BIN` overrides remain disabled.

Maintainers run `npm run verify:impeccable-engine` for isolated engine, detector, hook and package checks. `npm run release-check` uses the same verifier with `--all`, discovering every test file and running it once; `npm test` and the focused verifier remain independently available. The [verifier](../.agents/skills/verify-impeccable-engine/SKILL.md) reports the native platform exercised and preserves evidence outside the repository. Fresh editor smoke is a separate acceptance step.

## Package targets

One source checkout produces four deterministic packages:

| Target | Package | Portable or native behavior |
| --- | --- | --- |
| Agent Plugins v1 | `.build/plugins/agent-plugin/geldmacher-design` | Standard `plugin.json` plus the `design` and `impeccable` skills; no MCP, registered/native hook integration, or native agents |
| Grok Build | `.build/plugins/cursor/geldmacher-design` | `/design`, `/impeccable`, pre-write hook, and native agents |
| Codex | `.build/plugins/codex/geldmacher-design` | `$design`, `$impeccable`, PostToolUse/Stop hook, and inherited generic subagents |
| OpenCode 2.1.2 | `.build/plugins/opencode/geldmacher-design` | `/design` and `@design`, explicit `/impeccable` and `/motion`, no hook adapter |

Run `npm run build:targets` to materialize all four. First-party Design text is shared; an explicitly marked host section and selected frontmatter fields are projected for the portable target. Missing or duplicate markers fail the build. Native packages include only `assets/logo.svg`; other branding stays in source. The Agent Plugins package follows v1.0.0 and declares the skill identities `design` and `impeccable`. Discovery, presentation, and invocation syntax remain client-specific because the standard does not define distribution, permissions, hooks, native agents, commands, or client UX. See [the Agent Plugins target guide](agent-plugin-target.md).

## Local maintainer deployment

Keep a Git checkout as the canonical source and deploy generated host copies from it. Do not clone directly into `~/.cursor/plugins/local` or `~/.codex/plugins`; those directories contain managed deployment copies and are atomically replaced.

### Requirements and clone

Install Git, Node.js 22 or newer, and npm. The selected host must also be installed: Grok Build for a Grok Build deployment (`Grok Build.app` or `Cursor.app` on macOS, or the `cursor` command), or the Codex CLI with plugin support for a Codex deployment.

```bash
mkdir -p ~/src/geldmacher-plugins
git clone https://github.com/geldmacher/design.git ~/src/geldmacher-plugins/design
cd ~/src/geldmacher-plugins/design
npm ci
```

If you already have a checkout, use it instead and run `npm ci` from its repository root.

### Preview and install

Choose one host or deploy all of them:

| Target | Preview without changing host state | Install or update |
| --- | --- | --- |
| Grok Build only | `npm run deploy:local -- --dry-run --cursor-only` | `npm run deploy:local -- --cursor-only` |
| Codex only | `npm run deploy:local -- --dry-run --codex-only` | `npm run deploy:local -- --codex-only` |
| OpenCode only | `npm run deploy:local -- --dry-run --opencode-only` | `npm run deploy:local -- --opencode-only` |
| Grok Build, Codex, and OpenCode | `npm run deploy:local -- --dry-run` | `npm run deploy:local` |

OpenCode configuration and commands are shared. Merge only this plugin's entries and preserve all unrelated settings, skill paths, and commands. If a write of `opencode.json` or one of Design's command files fails in the same run, deploy rewrites the original text from memory and does not copy it to disk. `npm run deploy:uninstall` removes only Design's skills entries, its own command files, and its OpenCode package.

`deploy:build` materializes the packages. The normal deploy uses `deploy:prepare` for its targeted checks; append `--full` to select the shared build followed by one complete `release-check`, without repeating the targeted suites. Inspect the current installed state with `npm run deploy:status`; add `--cursor-only` or `--codex-only` to limit that check to one host.

The deploy command builds and validates the packages, but deploys only the native bundles under `.build/plugins/{cursor,codex,opencode}/geldmacher-design`. It stages each selected bundle beside its destination, validates that copy, then removes the previous directory and moves the new one into place:

- Grok Build: `~/.cursor/plugins/local/geldmacher-design`
- Codex source: `~/.codex/plugins/geldmacher-design`
- OpenCode source: `~/.config/opencode/geldmacher-design`

Every installed copy contains a `.local-deploy.json` receipt with its content-derived local version, Git revision, dirty status, source path, and deployment time. Dirty checkouts are allowed and explicitly recorded. For Codex, the command also creates or updates only this plugin's entry in the `personal` Marketplace and refreshes the verified Codex cache with `codex plugin add geldmacher-design@personal --json`. Do not delete Codex caches manually.

After installation or an update, reload Grok Build before testing its plugin surface, start a new Codex task before testing Codex discovery, and start a new OpenCode session before testing OpenCode discovery. Review changed hooks manually before granting trust. The deploy command does not restart a host or grant hook trust. OpenCode has no Design hook adapter. See the [Grok Build plugin documentation](https://docs.grok.com/build/agents-window/plugins) and OpenAI's [local plugin documentation](https://developers.openai.com/plugins/build/plugins).

### Update from the origin repository

First protect any local work, then fast-forward the checkout and redeploy:

```bash
cd ~/src/geldmacher-plugins/design
git status --short
git fetch origin
git pull --ff-only
npm ci
npm run deploy:local -- --dry-run
npm run deploy:local
npm run deploy:status
```

Inspect a dirty status before pulling; commit or stash intentional local changes rather than discarding them. `git pull --ff-only` refuses a divergent history instead of creating an implicit merge. `npm ci` synchronizes dependencies with the updated lockfile. The last commands above update every selected host; use `--cursor-only`, `--codex-only`, or `--opencode-only` when only one host is installed. An unchanged bundle is a verified no-op. Changed content receives a new host-specific local version. Deploy removes the previous directory only after the new directory is staged and validated. A failure before that replacement leaves the previous install in place. A failure after it stops and reports what changed. Recover by installing the current GitHub release.
