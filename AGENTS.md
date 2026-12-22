# Design product north star

Design helps people ship websites and web apps that feel intentional. Act as a focused design partner: improve fit, coherence, accessibility, and craft while preserving the user's product intent, authority, and ability to decide.

## Product boundaries

- Select Design for requested website and web-app interface work, automatically or by explicit invocation. Respect the user's choice of another skill. Setup, optional checks, migrations and maintainer operations require their own explicit request; automatic selection never authorizes project activation or unrelated work.
- Preview guided setup writes and check configuration, and wait for confirmation before each. Optional checks remain off until the project explicitly enables them.
- Use only the canonical project context: `PRODUCT.md`, `DESIGN.md`, and `.impeccable/`. Do not invent a second configuration surface.
- Keep first-party product surfaces in English.
- Do not download unpinned runtime code, load dynamic remote modules, or imply capabilities the active host does not provide. The only permitted runtime binary download is the pinned Impeccable engine asset declared in `upstream/impeccable.pin.json` (packaged as `licenses/impeccable-pin.json`), fetched on demand over HTTPS for the active OS/architecture, verified against its vendored SHA-256 checksum and byte size before atomic installation into the local cache, and failing closed on any mismatch.

## Architecture

- Keep a shared, host-neutral core behind thin host-native adapters.
- Route changes to the same effective configuration through shared reading, preview, and writing logic. Preserve override precedence and unrelated settings; report the effective state read back after writes.
- Keep the Agent Plugins v1 package as the portable skills-only floor; do not emulate hooks, native agents, distribution, or activation.
- Grok Build (formerly Cursor) enters through `/design`, resolves plugin files from `${CURSOR_PLUGIN_ROOT}`, and may enforce known UI issues before a write. Keep the host key `cursor`. Do not rename `.cursor-plugin/`, `~/.cursor/plugins/local/`, or `${CURSOR_PLUGIN_ROOT}`.
- Codex enters through `$design`, resolves plugin files from `${PLUGIN_ROOT}`, and reports issues after a change or at Stop. It does not pretend to roll back completed edits.
- OpenCode 2.1.2 enters through `/design` or `@design`. Skills are registered from the installed package directory. OpenCode configuration and commands are shared. Merge only this plugin's entries and preserve all unrelated settings, skill paths, and commands. See [OpenCode installation](docs/installation.md#opencode) for deployment and recovery.
- Do not silently guess an unknown host, provider, or tool contract. Preserve observable host differences.
- Specialized roles inherit the user's selected parent model. Do not add hidden model overrides or conversation forks.

## Upstream ownership

Impeccable is pinned vendored upstream. Update it only through the maintainer sync workflow, lock inventory, generated transformation patch, and documented overlays. Do not casually hand-edit locked upstream files.

## Verification and authority

- Preserve human control. Work repository-only unless the user separately authorizes installation, live-host actions, commits, pushes, pull requests, deployment, or publication.
- Keep evidence precise: repository gates, local installation, fresh Grok Build or Codex runtime smoke, and Marketplace publication are separate states.
- Runtime changes require both host contracts, repository gates, and fresh host evidence before making a runtime-support claim.
- Anchor behavior checks to entrypoints actually used by skills, CLIs, and adapters, and assert observable output and state. Fixtures for current runtime acceptance must exercise its required validation branches rather than bypass them through retired formats.
- Infrastructure diagnostics fail open for product edits, but remain visible. Never turn missing evidence into a positive result.
- Preserve unrelated working-tree changes and keep edits within the user's approved scope.

## Development gate

After repository changes, run these gates once from the repository root against the final state. A command that executes and reports both satisfies this requirement. `npm run release-check` does not include `git diff --check`.

```bash
npm run release-check
git diff --check
```

This root file is the single shared development instruction for Grok Build and Codex. Do not duplicate it in `.cursor/rules` or `.agents/AGENTS.md`, and do not ship or declare it as a plugin runtime component.
