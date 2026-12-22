# Release checklist

Before packaging and publication, require both `npm run release-check` and `git diff --check`. Stop on either failure.

## Repository gate

- [ ] Node 22 or newer is active.
- [ ] `npm ci` completes from `package-lock.json`.
- [ ] `npm run release-check` passes. Its engine tests start with an empty cache and download the pinned engine for this platform, so they need HTTPS access to `github.com`. To run them offline, set `GELDMACHER_DESIGN_ENGINE_CACHE_DIR` to a cache that already holds the verified engine.
- [ ] `git diff --check` passes.
- [ ] Manifest and package versions match the intended release.
- [ ] `manifests/agent-plugin.json` validates against the locked Agent Plugins v1.0.0 schema.
- [ ] The Agent Plugins package contains exactly the two portable skills and no native manifest, Marketplace, hook, root agent, extension namespace, or placeholder MCP configuration.
- [ ] All three target inventories are deterministic and contain no symlink, path escape, development root, or source-only `upstream/` dependency.
- [ ] Grok Build (`cursor`), Codex, and OpenCode targets contain the compact package README and `docs/installation.md`; none contains `.agents/skills/release-plugin`, `.cursor/commands/release-plugin.md`, `.cursor-plugin/marketplace.json`, the release harness, tests, or prepared release state.
- [ ] Two builds from the same materialized commit produce byte-identical target trees and archives with exactly one `geldmacher-design/` root and the matching host manifest.
- [ ] OpenCode configuration and commands are shared. Merge only this plugin's entries and preserve all unrelated settings, skill paths, and commands. A failed shared-config write in the same run is rewritten from memory. Deploy and uninstall do not copy `opencode.json`, `commands/`, or the previous plugin directory to disk. `npm run deploy:uninstall` removes only Design's own entries.
- [ ] The builder accepts only repository `.build/plugins` or a newly owned `geldmacher-design-build-*/targets` workspace and rejects repository roots, protected ancestors, the temp root, foreign temp directories, and symlink segments before cleanup.
- [ ] Portable Markdown and runtime resources contain no native role aliases or `SUBAGENT_AUTHORIZATION`; context and live manual apply point to bundled degraded roles.
- [ ] Built-target simulations cover status, diagnose, setup preview, generic hook refusal, portable context/live events, native fail-open adapters, and Impeccable provider selection without writing to real host state.
- [ ] Review-scope fixtures cover branch-plus-dirty work, staged and untracked files, exact two-dot and three-dot ranges, renames, exclusions, detached HEAD, shallow history, PR fetches, empty scope, and in-progress Git operations without checkout mutation.
- [ ] All three target packages include the review reference and resolver while retaining exactly the `design` and `impeccable` skills.
- [ ] All three target packages include the host-neutral questionnaire reference while retaining exactly two skills, two modules, no added agent, hook, script, or MCP contribution, and byte-identical native projections.
- [ ] Questionnaire fixtures cover leading Grok Build, Codex, and loaded-skill intents; non-leading false positives; canonical context; no-reask; one audience; bounded complete previews; post-preview path approval; existing-file protection; and no answer import or context mutation.
- [ ] All three target packages expose the explicit local `design detect -- <target...>` scan through the same bundled runtime facade and versioned JSON envelope.
- [ ] Detector fixtures cover no-findings, primary, advisory-only, config and inline waivers, missing targets, URLs, missing/outside/symlinked paths, runtime failure, timeout, invalid JSON, and exit-code mismatch without project writes.
- [ ] Runtime subprocesses override home, Codex, local-plugin, XDG, and Impeccable update-cache paths with fixtures, and outside-project sentinels remain unchanged.
- [ ] Codex deployment fixtures mutate registry and versioned caches. A failure before plugin replacement leaves the previous directory in place. A failure after replacement stops and reports, leaves the new directory in place, and does not restore the previous Codex registration. Recovery is installing the current GitHub release.
- [ ] `upstream/impeccable.lock.json` inventories every vendored skill/agent file and all hashes match.
- [ ] `upstream/impeccable.pin.json` validates and matches the lock, module, notices, generated capability index, and packaged target provenance.
- [ ] Impeccable maintenance fixture tests cover honest release states, archive/tag equivalence, native candidate readiness, schema-1 rejection, drift and rollback, and marked issue reconciliation without network or tracked-file mutation.
- [ ] The generated transformation patch contains only the closed allowlist.
- [ ] Root MIT and separate Impeccable Apache-2.0 license/NOTICE remain present.
- [ ] Root `AGENTS.md` remains the single shared development instruction, is excluded from package content, and is not declared by either plugin manifest or a module.
- [ ] No repository, homepage, minimum host version, MCP entry, app entry, or release claim has been added without real evidence.
- [ ] Release fixtures cover version and manifest drift, changelog cutting, Unicode/tab/newline paths, recognizable secrets, symlinks, nested repositories, exact inventories, commit and retry binding, lightweight tags, mixed remote state, atomic push, GitHub publish and download failures, exact current releases, and byte conflicts without using a live remote.
- [ ] Workflow contract tests verify `.github/workflows/notify-marketplace.yml` and confirm `scripts/plugin-github-release.mjs` stays separate from marketplace dispatch.

The optional upstream check is not part of `npm run release-check`. If explicitly run, record `current`, `update-available`, or `unverifiable` exactly as returned. Candidate application and a hosted workflow dispatch require separate authorization; repository simulation is not evidence that either occurred.

## Grok Build live gate

Follow the [Grok Build entry and shared journeys](runtime-smoke.md) in a fresh Grok Build window after reload. Record the date, Grok Build version, project path, and observations in the unversioned `.tests/` workspace. A window whose app folder is still `Cursor.app` is the same editor.

- [ ] Plugin discovery is visible.
- [ ] `/design` and `/impeccable` are visible in a fresh conversation.
- [ ] Plugin-relative scripts work from a foreign project cwd.
- [ ] All five Impeccable agents resolve, including the motion reviewer.
- [ ] The shared configuration matrix passes: full preview, both opposite local overrides, explicit on/off, reread state, repetition and preserved foreign settings.
- [ ] A clean UI write is allowed and the known detector fixture is denied.
- [ ] No duplicate `.cursor/hooks.json` entry is created.
- [ ] `/design review` defaults to task-local quick mode, preserves the checkout, and hands separately approved refinement to Impeccable through `/design`.
- [ ] `/design questionnaire` previews the complete document before writing, creates exactly one file only after a post-preview path, leaves context and hooks unchanged, and never silently overwrites an existing file.
- [ ] `/design detect -- <target>` works while the hook is disabled, uses bundled provenance, distinguishes exits `0/2/1`, and changes no file.

Until this section has fresh evidence, report these points as unverified, not failed and not passed.

## Agent Plugins client gate

The portable target deliberately stops at the repository package and isolated simulations. A future real-client gate must start from a fresh supported Agent Plugins client, import only `.build/plugins/agent-plugin/geldmacher-design`, record the client/version and package digest, and verify both bare skills. It must also confirm that the loaded `design` skill recognizes a leading `questionnaire` intent while hooks and native subagents are reported as unavailable rather than emulated.

Until that separately authorized gate exists, report real Agent Plugins client discovery, permissions, and activation as unverified. Do not infer them from schema validation or from Grok Build or Codex behavior.

## Codex live gate

Follow the [Codex entry and shared journeys](codex-runtime-smoke.md) after a read-only helper preview and separately authorized local deployment. Record the date, Codex version, project path, plugin path, trust decisions, and observations in `.tests/`.

- [ ] `geldmacher-design@personal` is visible, installed, and enabled at the previewed content-addressed local version.
- [ ] In a fresh task, web UI requests can select Design automatically; `$design status` and direct `$impeccable` remain available. Complete the shared positive and negative skill-selection cases.
- [ ] The detector is silent before project activation.
- [ ] The shared configuration matrix passes: full preview, both opposite local overrides, explicit on/off, reread state, repetition and preserved foreign settings.
- [ ] `Edit`, `Write`, and `apply_patch` produce valid PostToolUse behavior.
- [ ] A bad UI edit remains written but produces correction context.
- [ ] Stop reports deferred findings once and then deduplicates them.
- [ ] A representative canonical role runs in a fresh generic subagent with inherited model and no conversation fork.
- [ ] No `.codex/hooks.json` or `.agents/skills/impeccable` path is created in the target project.
- [ ] `$design review` defaults to task-local quick mode, preserves the checkout, and hands separately approved refinement to Impeccable through `$design`.
- [ ] `$design questionnaire` previews the complete document before writing, creates exactly one file only after a post-preview path, leaves context and hooks unchanged, and never silently overwrites an existing file.
- [ ] `$design detect -- <target>` works while the hook is disabled, uses bundled provenance, distinguishes exits `0/2/1`, and changes no file.

Until this section has fresh evidence, report these points as unverified, not failed and not passed.

## Publication gate

Release authorization and its boundaries are defined by the [Release Plugin skill](../.agents/skills/release-plugin/SKILL.md), including semantic-version selection and preparation. Follow [GitHub Release validation](release-validation.md) for script mechanics and retained retry evidence. Repository checks alone do not authorize publication, installation, or host activation.

- [ ] Repository variable `MARKETPLACE_APP_CLIENT_ID` and secret `MARKETPLACE_APP_PRIVATE_KEY` are configured for `.github/workflows/notify-marketplace.yml` (repository checks do not verify hosted secrets).
- [ ] Report GitHub Release publication (URL and read-back verification) separately from asynchronous Actions-driven marketplace catalog synchronization.
- [ ] Never dispatch `sync-marketplace.yml` from the agent or release script, never poll Actions runs in a loop with `cursor[bot]`, and never bump the version or republish to work around a catalog-sync failure.
- [ ] If `notify-marketplace.yml` or downstream `sync-marketplace.yml` fails, report the run URL and conclusion as a catalog-sync blocker; after fixing the cause, a human with `actions:write` runs `sync-marketplace.yml` (**Actions -> Synchronize Marketplace -> Run workflow**) on `geldmacher/marketplace` `main`.
