# Changelog

## Unreleased

## 0.37.0

- Update bundled Impeccable to skill 4.13.22 and native engine 0.1.57. `critique` uses plain-language severity groups (`Fix first`, `Worth fixing`, `Polish`) and never rates a page Good while a P0 or P1 stands; crop-verified `measure align` and `measure optical` remain in `critique`. The engine sorts static CSS `@layer` cascades. Design maps Windows on ARM to the pinned `windows-x64` engine, strips inherited `IMPECCABLE_CLI_VERSION` so `--version` reports the bundled skill, and filters the standalone-engine takeover notice from stderr. Design keeps reports local and continues to refuse account commands (`taste`, `world`, `login`/`logout`, `loop`) before the engine starts.

## 0.36.2

- Download and verify the pinned Impeccable engine once before parallel tests start. This keeps download time outside CLI timeouts and prevents duplicate downloads when the cache is empty.
- Cancel superseded pull request checks while keeping each push to `main` independent. CI continues to verify all five engine pins and runs native tests on four platforms. Hosted Apple Silicon tests are paused because GitHub frequently cannot assign a runner.

## 0.36.1

- Update bundled Impeccable to skill 4.13.20 and native engine 0.1.55 (skipping prereleases 4.13.17 through 4.13.19). Integrated changes include default alignment checks on web projects in `polish`, `impeccable shot` settling lazy images without mutating `loading` attributes, `detect --element` single-element measurements and `--gitlab` Code Quality output, `DOMContentLoaded` wait on URL scans, skipping non-dialog inert subtrees buried under opaque overlays, content-fingerprinted `DESIGN.md` sidecar freshness via `impeccable design-sidecar stamp`, zero-side-effect no-op design hooks in non-UI repositories, Turkish and Azerbaijani casing guidance in `harden`, HTML sketch cards when image generation is unavailable in `new-work-world`, and Steer pill Send-button polish in live mode. Design keeps its on-demand Node.js SHA-256 engine cache (so upstream's Windows `certutil.exe` launcher change is superseded by Node `crypto`), excludes Pi and DeepSeek Harness from hook docs alongside Hermes Agent, keeps `UPDATE_REQUIRED_FOR_WORLD_BUILDER` suppressed via `IMPECCABLE_NO_UPDATE_CHECK=1`, and refuses hidden rehearsal and account commands (`try`, `--local`, `--staging`, `plan-refresh`, `agent-lines`, `agent-lines-refresh`, `journeys`) before the engine starts.

## 0.36.0

### Installation changes

Existing Marketplace installations use their usual native update after the new catalog version appears. For a direct installation made with a previous installer, perform a **one-time clean reinstall**. Older installers, earlier receipts, and downgrades are unsupported. Stop if ownership is unclear, the host still lists a competing source, or only part of an installation remains. Inspect both paths in any diagnostic before proceeding.

1. Identify the active version and source. Save your changes outside the plugin load path. Keep unrelated entries, settings and hook trust.
2. Remove only this plugin's registration for the relevant host.
   - **Codex** — Inspect `codex plugin list --json`. Use `codex plugin remove <exact-id>` with the listed ID. Remove just the matching local source from `~/.agents/plugins/marketplace.json`. Leave host caches alone. The local folder is `~/.codex/plugins/geldmacher-design`.
   - **Grok Build** — Disable the local import in Customize. The local folder is `~/.cursor/plugins/local/geldmacher-design`.
   - **OpenCode** — Unregister only `~/.config/opencode/geldmacher-design/skills` in `opencode.json` and remove only commands you verified belong to this plugin. Keep JSONC and other commands intact. The local folder is `~/.config/opencode/geldmacher-design`.
3. Move that plugin folder and its sibling `.geldmacher-design.release` outside the load path. Inspect any missing or unexpected files before continuing. Confirm the old source is inactive.
4. Install once from the Marketplace or use a trusted checkout of this release with Node.js 22 or newer. Start a fresh session and confirm a single active source, version and skill.

When switching from the Marketplace to direct releases, first remove this plugin's registration in Codex or OpenCode, or disable its Marketplace copy in Grok Build Customize. Merely disabling a Codex entry leaves it registered.

For direct installation, use a new directory. Replace `codex` with `cursor` for Grok Build or `opencode` for OpenCode. Review the destination, version and `archive_sha256` from the preview and set `archive_sha256` to that exact value. Add `--confirm-local-source` on apply only after checking Customize on Grok Build or Plugins Directory when the Codex CLI is unavailable.

```sh
npm run install:release -- --host codex --download-dir ./release
npm run install:release -- --host codex --release-dir ./release --dry-run
npm run install:release -- --host codex --release-dir ./release --archive-sha256 "$archive_sha256"
```

Use `design-install-release` for subsequent direct updates. This release requires schema 3 provenance and both release checks.

## 0.35.1

- Finish partial writes to the Impeccable engine and its download lock. Keep concurrent hooks from starting another download while the lock is being written. After a stalled write, retry without manual cache cleanup.
- Link packaged quick starts and installation instructions to the guides for the installed version. Ship the logo only in the Grok Build and Codex packages that declare it.

## 0.35.0

- Replace the five vendored cross-platform Impeccable binaries (`~129.4 MiB`) in `skills/impeccable/scripts/bin/` with a pinned, SHA-256-verified on-demand download and OS/XDG local cache mechanism, shrinking the repository and all four built plugin packages from `~132–133 MiB` to under `4 MiB`. On first engine invocation for a pinned version, Design downloads only the active host's OS/architecture binary over HTTPS from the pinned GitHub release URL in `impeccable.pin.json` (with a dedicated 60s download timeout separate from engine execution timeouts), verifies exact byte size and SHA-256 before atomic installation into the local cache (configurable via `GELDMACHER_DESIGN_ENGINE_CACHE_DIR`), and fails closed on mismatch or unsupported platforms with actionable diagnostics. When optional project hooks run against an empty cache, they allow the edit immediately and trigger a single-flight background download without blocking or restarting on every edit. Unpinned downloads, self-updates, and `IMPECCABLE_BIN` overrides remain disabled.

## 0.34.0

- Update bundled Impeccable to skill 4.13.16 and native engine 0.1.51. The skill release pins engine 0.1.51; prerelease `skill-v4.13.17` (beta), prereleases `4.13.9` through `4.13.15`, and newer `engine-v0.1.52` are not substituted. Detector updates include purple-gradient hex parity in `ai-color-palette`, positive letter-spacing checks on Arabic script, footer-heading exclusion in `flat-type-hierarchy`, browser UA heading font sizes, static HTML CSS Nesting resolution, and nearest `.impeccable/config.json` resolution per scanned file, alongside cleaner `context` output (without `SUBAGENT_AUTHORIZATION`), scoped and padded-band `measure align` fixes, plan-review status clarity, Vue component live preview, and `projectRoot`-confined manual edits. Every bundled engine run sets `IMPECCABLE_PRO=off` alongside `IMPECCABLE_NO_TELEMETRY=1`, `IMPECCABLE_NO_TASTE=1`, `IMPECCABLE_NO_SWITCH_SYNC=1`, and `IMPECCABLE_NO_SIGN_IN_OFFER=1`, keeping execution strictly on the verified in-package open engine. Loop 0.3.0, `/Applications` discovery, interactive Studio rounds inside `impeccable mcp`, Pro dispatch, account-served `DESIGN.md` refresh, `hooks trust`, and the upstream `IMPECCABLE_BIN` launcher recursion guard are not exposed. Design keeps its Grok Build pre-write denial hook (host key `cursor`) and its Codex Node adapter.
- Keep diagnostics from modifying standalone engine installations or probing other binaries on `PATH`. For named designs, use local references and preserve existing project files.

## 0.33.0

- Shorten the shared Design instructions and add `diagnose --compact --json` for routine checks. Full diagnostics remain available.
- Reuse the app assessment across ordinary edits. When work moves to a different file or route, load the matching surface brief and discard the previous one.
- Add `check-captures --json` for web finish reviews. Missing or damaged PNGs require a fresh capture and another check before visual approval. Ordinary edits stay unblocked.
- Add regression tests and a blind comparison protocol for five UI tasks. The bundled Impeccable and Motion versions are unchanged.

## 0.32.1

- Document and test the release boundary between GitHub Release publication and automatic `geldmacher/marketplace` catalog synchronization via `.github/workflows/notify-marketplace.yml`, and verify that workflow's presence in plugin validation.

## 0.32.0

- GitHub release ZIP installs on 0.31.2 or older cannot apply this update through their already installed `design-install-release` copy. Engine 0.1.42 makes the unpacked archive about 128.5 MiB, above the previous 128 MiB expanded-archive limit. This update raises that limit to 160 MiB for new installs. For this version jump, use the Geldmacher Marketplace, or install from a fresh checkout. Marketplace installs are unaffected.
- Update bundled Impeccable to skill 4.13.8 and native engine 0.1.42. The skill release pins that engine and Loop 0.2.8. engine-v0.1.43 is an engine-only release and is not substituted. The upstream launcher now errors when `IMPECCABLE_BIN` is set to a missing or non-executable file. Design still runs only the verified in-package binary and still removes `IMPECCABLE_BIN` before the engine starts. The in-page detector reports repeated low-contrast, nested-card, and design-system findings per element. `foundations` is no longer a bundled command. Design keeps its Grok Build pre-write denial hook (host key `cursor`) and its Codex Node adapter. The OpenAI plugin's local-versus-web hook opt-in and automatic trust of global Codex user-scope hooks are not part of this package. Every bundled engine run still sets `IMPECCABLE_NO_TELEMETRY=1`, `IMPECCABLE_NO_TASTE=1`, `IMPECCABLE_NO_SWITCH_SYNC=1`, and `IMPECCABLE_NO_SIGN_IN_OFFER=1`.

## 0.31.2

### Upgrading from older installs

The Marketplace is the default source on Grok Build, Codex, and OpenCode. Older local copies and release installs are not removed automatically.

- Grok Build: Check Customize and keep only the Marketplace copy active. Remove any copy under `~/.cursor/plugins/local/geldmacher-design`. If only `.geldmacher-design.release` is left there, delete that folder before you use the release installer, because otherwise the installer stops with "interrupted state".
- Codex: Run `codex plugin list`. If `geldmacher-design` also shows up as a personal entry, remove that entry. Optionally delete the old `~/.codex/plugins/geldmacher-design` folder.
- OpenCode: Run `opencode plugin update 'github:geldmacher/marketplace#main::path:opencode/geldmacher-design'`, then `opencode plugin list`. In `opencode.json` or `opencode.jsonc`, `skills` should not list `~/.config/opencode/geldmacher-design/skills`. Remove a leftover `~/.config/opencode/commands/install-new-release-from-repo.md` if it is present. The OpenCode release command for this plugin is `commands/design-install-release.md`.
- Start a fresh session and check the source and version.

The same evidence folder can remain beside the Codex and OpenCode packages: `~/.codex/plugins/.geldmacher-design.release` and `~/.config/opencode/.geldmacher-design.release`. Delete it in that case before you retry the release installer.

## 0.31.1

- Accept the published Design release provenance with both validated release commands when verifying GitHub release ZIPs.

## 0.31.0

- Bind GitHub release installs to the previewed archive and require a Grok Build source check before applying. Preview rejects unsupported provenance without running the downloaded installer.
- Restore the verified GitHub release install, update, and rollback skill alongside the preferred Geldmacher Marketplace.

## 0.30.0

### Changed

- Use the central Geldmacher Marketplace for installation and updates. Standardize the verified release ZIP instructions and keep developer deployments separate.

### Removed

- Remove the standalone marketplace and the previous release installer entry points.

## 0.29.5

- Update bundled Impeccable to skill 4.13.2 and native engine 0.1.36. The skill release records the engine 0.1.36 checksums, and the upstream launcher fetches that engine once and checks the published checksum before it runs. Design still runs only the verified in-package binary. Sign-in failures from the engine are one plain line, and a non-interactive install stops instead of asking for a harness again. That engine pins Loop 0.2.3. Design still refuses `install`, `login`, and `loop` before the engine starts. Design keeps its Cursor pre-write denial hook. Every bundled engine run still sets `IMPECCABLE_NO_TELEMETRY=1`, `IMPECCABLE_NO_TASTE=1`, `IMPECCABLE_NO_SWITCH_SYNC=1`, and `IMPECCABLE_NO_SIGN_IN_OFFER=1`.

## [0.29.4] - 2026-12-03

- Update bundled Impeccable to skill 4.13.1 and native engine 0.1.35. Live Apply hands the picked variant to the chat agent and never starts an agent CLI. With no chat session the page says to start live mode from chat, and the staged edit stays. `detect --json` prints `[]` only when a scan ran. Findings inside an open shadow root are reported. Static cramped-padding treats a width inset by auto margins as inset, and tight-leading reads a unitless line-height on the element that declares it. The Windows launcher resolves Node from PATH, and still runs only the verified in-package engine. Design keeps its Cursor pre-write denial hook. Every bundled engine run still sets `IMPECCABLE_NO_TELEMETRY=1`, `IMPECCABLE_NO_TASTE=1`, `IMPECCABLE_NO_SWITCH_SYNC=1`, and `IMPECCABLE_NO_SIGN_IN_OFFER=1`. Account commands stay refused before the engine starts.

## [0.29.3] - 2026-12-02

- Update bundled Impeccable to skill 4.13.0 and native engine 0.1.34. Audit and critique write report details to a file so page text never reaches the shell, and a saved address drops its query and fragment. A critique lists every finding and shows what changed since the last run on the same page. `foundations` also checks public npm dependencies and, when the repository names a public site, HTTPS, security headers, email DNS, and security.txt, at most once a day. Those requests stay on that command; `detect` does not make them. `detect --cdp` accepts an Android Chrome DevTools endpoint. Engine 0.1.34 asks the account service whether to offer sign-in. Design sets `IMPECCABLE_NO_SIGN_IN_OFFER=1` and keeps the init and critique text free of a sign-in line. Design keeps its Cursor pre-write denial hook. Every bundled engine run still sets `IMPECCABLE_NO_TELEMETRY=1`, `IMPECCABLE_NO_TASTE=1`, and `IMPECCABLE_NO_SWITCH_SYNC=1`. Account commands stay refused before the engine starts.

## 0.29.2

- Recognize the Grok Build desktop app, formerly Cursor. On macOS the release installer accepts `Grok Build.app` or `Cursor.app` in `/Applications` or the user Applications folder, and otherwise the `cursor` command. Reload hints and installation guidance use the Grok Build name. The `cursor` host key, `.cursor-plugin/`, `~/.cursor/plugins/local/`, `${CURSOR_PLUGIN_ROOT}`, and `preToolUse` are unchanged. The `grok` terminal UI is not a desktop install target.
- The agent-assisted install and update prompts name Grok Build Desktop and request an explicit supported target from the `grok` terminal UI.

## 0.29.1

- Update bundled Impeccable to skill 4.12.1 and native engine 0.1.33. An upload names the repository by its own name and does not send the folder it sits in. Each upload rechecks its own switch before the request, a prototype uses the prototypes switch, and signing out clears the switches under the lock that off waits on. Turning a kind off still waits for an upload of that kind already in flight. A telemetry opt-out still beats an on switch. Design keeps its Cursor pre-write denial hook. Every bundled engine run still sets `IMPECCABLE_NO_TELEMETRY=1`, `IMPECCABLE_NO_TASTE=1`, and `IMPECCABLE_NO_SWITCH_SYNC=1`. `uploads` and the other account commands stay refused before the engine starts.

## 0.29.0 - 2026-11-30

- Update bundled Impeccable to skill 4.12.0 and native engine 0.1.32. Each upload kind stays off until the person turns that kind on, and turning a kind off waits for an upload already in flight. A telemetry opt-out still beats an on switch. Design keeps its Cursor pre-write denial hook. Every bundled engine run still sets `IMPECCABLE_NO_TELEMETRY=1`, `IMPECCABLE_NO_TASTE=1`, and `IMPECCABLE_NO_SWITCH_SYNC=1`. `uploads` and the other account commands stay refused before the engine starts. `loop connect` would point other agents at a local `impeccable mcp` process; Design does not run that wiring and does not add an Impeccable MCP server.

- Update the bundled free Motion guidance to ai-kit commit `293de53a125d2f1626a5a315fe33d99b0b5349a6` (skill version 1.0.0). The free best-practice guides now come from upstream `skills/animate/`, and the index keeps that file's animate skill header. The insert panel, CSS spring generator, transition editor, MotionScore audit, saved transitions, and the new upgrade skill stay outside the free integration.

## 0.28.0

- Update bundled Impeccable to skill 4.11.1 and native engine 0.1.31. Init no longer opens with a sign-in nudge, and a saved critique no longer tells the person to run `impeccable login`. Engine 0.1.31 keeps those install and signed-out save offers behind `OFFER_SIGN_IN`, which this build leaves off. Design keeps its Cursor pre-write denial hook. Every bundled engine run still sets `IMPECCABLE_NO_TELEMETRY=1`, `IMPECCABLE_NO_TASTE=1`, and `IMPECCABLE_NO_SWITCH_SYNC=1`. Account commands, including `login`, stay refused before the engine starts.

- Update the bundled free Motion guidance to ai-kit commit `1e424943582cbbdb6e3f410687e39f96451447bb` (skill version 1.0.0). Local guidance adds the CSS-or-Motion choice guide, revised hardware-acceleration and reduced-motion rules, and React guidance for `AnimatePresence`, layout, and height animation. The insert panel, Performance Doctor report card, and MotionScore reviewer stay outside the free integration.

## 0.27.0

- Update bundled Impeccable to skill 4.11.0 and native engine 0.1.30. A critique, audit, or scan says whether the copy was saved to Impeccable, and a saved critique names the page it viewed. Live stops polling after three quiet timeouts and keeps a queued steer. Design keeps its Cursor pre-write denial hook. Every bundled engine run sets `IMPECCABLE_NO_TELEMETRY=1`, `IMPECCABLE_NO_TASTE=1`, and `IMPECCABLE_NO_SWITCH_SYNC=1`, so reports, screenshots, folder names, and per-kind account taste stay on this machine. `taste`, taste notes, critique screenshots, MCP sign-in, catalog worlds, walkthrough uploads, and Loop stay refused.

## 0.26.0

- Update bundled Impeccable to skill 4.10.0 and native engine 0.1.27. A long DESIGN.md reaches the agent as a short map. `design-compact` proposes that map and writes it only after agreement. Drift findings name what the code contradicts in DESIGN.md. `animate` captures the motion it built and reviews that evidence. A world build finishes on the site, walks the direction over the captures, and records DESIGN.md from what shipped. The Live bar stays still under the pointer, and the missing PRODUCT.md notice is shown once. Design keeps its Cursor pre-write denial hook. Every bundled engine run sets `IMPECCABLE_NO_TELEMETRY=1`, `IMPECCABLE_NO_TASTE=1`, and `IMPECCABLE_NO_SWITCH_SYNC=1`. Account status, switch sync, the account MCP server, catalog worlds, walkthrough uploads, and Loop stay refused.

## 0.25.0

- Update bundled Impeccable to skill 4.9.1 and native engine 0.1.24. Live can start from an empty folder or a plain HTML page, pick a bare element, and accept a same-line wrap without deleting the rest of the line. `foundations` checks launch items from local files. Design keeps its Cursor pre-write denial hook. Every bundled engine run sets `IMPECCABLE_NO_TELEMETRY=1` and `IMPECCABLE_NO_TASTE=1`. `world`, `walkthrough`, `loop`, and account taste refresh are refused before the engine starts, so a catalog DESIGN.md is not downloaded, a screen recording is not prepared for upload, coding agents are not connected to Loop, and account taste is not read.

## 0.24.0

- Update bundled Impeccable to skill 4.9.0 and native engine 0.1.23. Direction rounds ask about the product, and a named product sets the craft bar rather than the look. Audit checks rendered right-to-left layout and saves its report beside critique under one reports setting. The Codex Stop hook also scans UI files a shell wrote during the session. Design keeps its Cursor pre-write denial hook. Every bundled engine run sets `IMPECCABLE_NO_TELEMETRY=1`, and login and upload account commands are refused before the engine starts, so DESIGN.md, critique reports, health counts, and setup status are not sent.

## 0.23.0

- Update bundled Impeccable to 4.8.2 and native engine 0.1.21. Accepting a live variant on a page without hot reload keeps that variant styled, and live captures keep the page fonts. `generate-image` honors `OPENAI_BASE_URL`. Design keeps its Cursor pre-write denial hook.

## 0.22.0

- Update bundled Impeccable to 4.8.1 and native engine 0.1.19. Stop findings stay listed for the agent to fix or skip, and the agent asks only when it cannot decide. Live mode can remove an element, and Vue and Svelte previews keep their compiled markup. Detector scans include `.mjs` and `.cjs`, read contrast from the visible ground, and take a `background` shorthand color from its final layer. Design keeps its Cursor pre-write denial hook. It does not install the Hermes Agent plugin, follow `CLAUDE_CONFIG_DIR`, or let `context` rewrite host manifests.

## 0.21.1

- Describe shared OpenCode configuration and command ownership without naming other plugins.

## 0.21.0 - 2026-11-03

- Update bundled Impeccable to 4.8.0 and native engine 0.1.18. `detect --github` annotates the line that caused a finding, and `--list-rules` can be narrowed with `--scope` or `--no-advisory`. A crisp shadow pushed 4px or more is an advisory. Live-mode values survive closing the panel and reloading the page, Content-Security-Policy meta patches no longer corrupt the file, and phones do not raise the keyboard when live mode loads. Straggler, radius, contrast, gradient text, and side-stripe checks are more accurate. `harden` covers Arabic-script joining, digits, and calendars. Audit contrast and touch targets match WCAG AA. A direction hand stays the size the weighing earned. Design keeps its Cursor pre-write denial hook; the bundled skill does not follow upstream's post-edit Cursor hook or download an engine.

## 0.20.0 - 2026-11-02

- Install and deploy no longer copy the previous plugin directory or shared OpenCode files to disk. A failed shared-config write in the same run is restored from memory. Rollback means installing an older GitHub release.

## 0.19.0 - 2026-10-21

- Add an OpenCode 2.1.2 package beside Cursor and Codex, with skill discovery through the global `skills` list, `/name` and `@name` commands, local deploy, and provenance schema 2. Shared OpenCode config is merge-only: a timestamped backup is written before every changing update, and uninstall removes only Design's own entries.

## 0.18.0 - 2026-10-20

- Update bundled Impeccable to 4.7.0 and native engine 0.1.16 (includes 4.6.0). Native critiques review the interface itself, and critique and audit can scan desktop apps (Electron, NW.js, CEF, WebView2) through a local debugging port. Direction contracts record a seed reference instead of the raw roll key, and decision cards name their kind. Detector findings skip non-visible content, read contrast from the painted surface, and add advisory checks for a lonely last word and a stub heading line; typeset guidance recommends `text-wrap: balance` for headings and `pretty` for body copy. In a monorepo, `context` only offers workspaces that render a UI. Refine commands outside a full build are no longer capped at two rounds, and discarding a live variant restores the original element.

## 0.17.0 - 2026-10-13

- Update bundled Impeccable to 4.5.2 and native engine 0.1.14. Operate and Read surfaces are code-led, code-led decision cards use HTML skeleton sketches, and comp prompts are shorter. The layout-transition detector rule is retired.

## 0.16.1

- Put the quick start and four recommended workflows before installation, with matching Cursor and Codex package READMEs.
- Add focused request templates, expected results, next steps, and guidance for choosing relevant checks while preserving project setup and optional-check approval boundaries.

## 0.16.0

- Update bundled Impeccable to 4.5.0 and native engine 0.1.11, with pinned binaries for all five platforms and refreshed product-mode and comp-planning guidance.
- Add the Generate entry point for one to eight live variants, with shared Cursor/Codex smoke scenarios for server and tab reuse, human Accept/Discard, resumption and helper cleanup.
- Preserve project text in portable live JSON while adapting only engine-owned instruction fields; handle split and multiline output and report unsupported roles or incomplete records visibly.
- Extend change reviews with applicable touch, scroll-conflict and interrupted-gesture checks, and distinguish layout, synthesized-input and physical-device evidence.
- Explain plan/asset checkpoints and first-viewport approval boundaries; verify current schema-3 review packets, native capture evidence, pending/stale gate refusals and browserless/idle exits through isolated CLI and endpoint trials.

## 0.15.0

- Guide `setup` through a read-only status, confirmed product context when `PRODUCT.md` is missing, then either a scan of an existing interface or one question about locking a visual direction. The optional check offer stays a separate confirmation.
- Add `checks` to preview and apply optional automatic UI checks. That preview does not create `PRODUCT.md` or `DESIGN.md`, and declining it leaves checks off. `hooks on` and `hooks off` still change configuration immediately.

## 0.14.2

- Load setup, status, diagnose, and detect instructions only for those operations, so ordinary interface work does not carry the project-lifecycle procedure.
- Treat one confirmation after the questionnaire preview as approval of a new Markdown path that was already named.
- Reuse a readiness result within a task while the app, configuration, and integration stay unchanged.
- Record that the vendored Impeccable tree changes only through an Impeccable update.

## 0.14.1

- Document Motion usage through Design with practical examples, free capability boundaries and local fallback behavior.
- Explain Cursor and Codex connection setup, a read-only MCP check and application dependency requirements; correct the portable package and routing documentation.

## 0.14.0

- Add bundled Motion animation guidance for CSS, JavaScript, React, Vue and supported UI libraries, with direct Motion invocation and Design routing that preserves Impeccable art direction and the existing project stack.
- Include the anonymous Motion documentation MCP in Cursor and Codex packages, with free resource reading and local fallback guidance; keep the portable package free of MCP configuration and exclude paid capabilities, automatic installation and migrations.
- Add pinned Motion source provenance, reproducible imports and source-only update/sync workflows with drift detection and rollback.
- Preserve all registered modules during Impeccable updates and offline sync, fix Windows overlay-link resolution, and expand integration verification and host-smoke guidance.

## 0.13.1

- Focus installation and update guidance on published releases, with manual ZIP steps, copyable agent prompts, and the existing release installation skill.

## 0.13.0

- Choose Design and Impeccable commands from natural-language requests, including setup, status, diagnosis and stakeholder questionnaires, while preserving explicit commands, task scope and write approvals.
- Check project readiness before explicit or automatically selected interface work, including change reviews and detector scans. Report missing context or incomplete diagnostics and continue feasible work without activating hooks or migrating context.
- Share readiness across status, diagnose and setup preview, with optional app targets, inherited monorepo context, local configuration overrides and confirmed setup readback. Preserve partial diagnostic evidence when rule validation is unavailable.
- Keep command selection current through candidate updates and offline sync, with package checks for Cursor, Codex and portable targets and documented host smoke scenarios.
- Simplify the README and packaged introduction, expand installation and recovery instructions, and document command selection, readiness and maintenance with practical usage examples.

## 0.12.0

- Enable automatic Design selection for matching website and web-app UI tasks in Cursor and Codex, while keeping Impeccable routed or explicitly invoked and maintainer operations explicit.
- Clarify all seven skill descriptions and preserve ordinary interface critiques without routing them to branch reviews.
- Generate native host guidance that supports automatic selection, with isolated host metadata and CRLF-safe skill projection.
- Extend package checks and host smoke scenarios to cover selection boundaries, loaded skill sources, and unintended side effects.

## 0.11.0

- Select product versions automatically from published history and public-contract changes, with an explicit initial-development policy for 0.x.
- Build real-source installer fixtures without pre-existing release tags so any product version can be verified.

- Use `design diagnose` for read-only integration diagnostics; `design doctor` routes to Impeccable project-context diagnosis. Direct Design CLI callers must use `diagnose`. Diagnosis accepts host selection and `--json`, rejects unsupported arguments, and returns status and findings without the previous `repairable` and `apply` fields.
- Unify hook activation for Design setup and Impeccable commands, including existing local overrides, complete previews, configuration validation, atomic file replacement, and effective-state read-back.
- Simplify routing to a generated leading-command index, share host-neutral Design instructions, and streamline package assets and module metadata across all three targets.
- Require native engine provenance for maintenance pins and verify native candidate preparation, application, and rollback with current engine fixtures.
- Run the complete test suite once through the isolated verifier and avoid duplicate deployment checks; retain source, results, platform, and cleanup evidence.
- Add a generated command reference, consolidate host smoke instructions, and describe the current supported operations consistently.

## 0.10.1

- Fix Windows launcher paths and argument handling, CRLF normalization in context output and package generation, and platform-aware engine executable checks.

## 0.10.0

- Update bundled Impeccable to 4.3.1 with native engine 0.1.5, pinned binaries for five platforms, and shared host-aware launchers.
- Refine context loading, workflow routing, design guidance, and portable role handling while preserving explicit invocation and host-specific authority.
- Add isolated engine and journey verification to the release gate.
- Refresh the Design logo assets, plugin presentation, and installation and usage documentation.

## 0.9.0

- Add source-only `$update-impeccable` and `/update-impeccable` entry points to select, verify, and apply the latest stable Impeccable skill release in one explicit invocation, preserve local work, and report repository validation separately from host installation.

- Add source-only `$install-new-release-from-repo`, `/install-new-release-from-repo`, and `npm run install:release` entry points for installing or previewing the latest stable Design release for one selected host, preserving the open checkout and reusing verified local deployment.

## 0.8.0

- Select and prepare the appropriate semantic version automatically during an explicit maintainer release, reusing exact prepared or partial releases without redundant bumps.
- Release validated local commits ahead of the freshly fetched remote through the same atomic main/tag push, preserving commit ancestry and exact retry binding.
- Keep bundled Impeccable pinned at 4.1.2 and reproduce the guidance changes through checked sync transformations.
- Make DESIGN.md format guidance self-contained, document reader limits and sidecar ownership, and validate token examples through the parser and detector.
- Connect change reviews to six internal criteria domains and relevant incomplete states while preserving read-only scope and bounded detector use.
- Assess usability and memory burden by task context instead of fixed option counts; remove methodological source lists from plugin instructions and repository documentation while preserving licenses and technical provenance.

## 0.7.1

- Bumped the bundled Impeccable pin from skill-v4.1.1 to skill-v4.1.2 (Fixes #1).
- Updated the Codex Stop adapter to accept upstream `{ decision: "block", reason }` so the design gate still works after skill-v4.1.2.

## 0.7.0

- Added source-only `$release-plugin`, `/release-plugin`, and `npm run release:plugin` Maintainer interfaces for one explicit validated GitHub Release lifecycle.
- Added deterministic, commit-materialized Cursor and Codex release archives with checksums, provenance, exact retry binding, atomic Git refs, and GitHub metadata and byte read-back.
- Added GitHub Marketplace source manifests and installation guidance that separates source selection, downloads, installation, cache refresh, host reload, Hook Trust, new tasks, updates, and rollback.

## 0.6.0 - 2026-08-14

- Added explicit `/design questionnaire [topic]` and `$design questionnaire [topic]` first-party stakeholder questionnaire flows, plus the equivalent leading intent in the loaded portable `design` skill.
- Added canonical-context reuse, no-reask discovery, recipient-aware language, bounded atomic questions, and complete Markdown previews before any write.
- Required an exact post-preview `.md` destination, separate overwrite confirmation for existing files, and exactly one output file without sending, importing answers, or changing Design context or configuration.
- Preserved exactly two packaged skills and two modules with no added script, hook, agent, or MCP contribution.
- Documented the independently authored adaptation and its pinned `to-questionnaire` inspiration without vendoring, runtime imports, or an upstream sync relationship.

## 0.5.0 - 2026-08-14

- Added explicit `/design detect -- <target...>` and `$design detect -- <target...>` read-only scans over the bundled Impeccable detector.
- Added a versioned Design JSON envelope with exact provenance, primary/advisory counts, normalized findings, honest blocked states, and stable exit codes.
- Added canonical project containment, required local targets, symlink-escape rejection, and no URL, stdin, package-installation, runtime-download, or automatic-fix path.
- Centralized bundled Impeccable path resolution, host environment, update suppression, and subprocess failures while preserving separate Cursor and Codex hook protocols.
- Routed change-scoped review detector evidence through the same Design-owned scan surface and kept direct Impeccable behavior upstream-owned.

## 0.4.0 - 2026-08-13

- Added `/design review` and `$design review` as a first-party, change-scoped interface review backed by bundled Impeccable context and detector evidence.
- Added deterministic quick/full mode contracts, task-local findings, explicit severity and change classifications, bounded rendering, and approved follow-up routing through Design to Impeccable.
- Added a self-contained JSON Git scope resolver for working, staged, branch, pull-request, ref, and exact range targets without switching the active checkout.
- Added real-repository fixtures for branch-plus-dirty work, untracked files, exclusions, ranges, renames, PR fetches, shallow history, detached HEAD, empty scopes, and in-progress Git operations.
- Preserved exactly two packaged skills, direct Impeccable invocation, opt-in host hooks, and the reproducibly pinned Impeccable upstream.

## 0.3.0 - 2026-08-11

- Added a deterministic Agent Plugins v1.0.0 package alongside the native Cursor and Codex packages.
- Added the canonical root manifest, vendored schema provenance, and Agent Skills frontmatter validation without adding runtime dependencies.
- Added an explicit portable provider with bare skill names, unavailable hook state, and bundled degraded-role fallbacks.
- Kept Cursor pre-write hooks, Codex PostToolUse/Stop hooks, native invocations, and role contracts separate and unchanged.
- Made every generated package self-contained by moving runtime Impeccable provenance into the packaged module.
- Added isolated lifecycle, provider, hook, path-containment, and deterministic package simulations for all three targets.
- Projected every portable Impeccable role path and live/context directive to its bundled degraded contract while preserving native package bytes.
- Restricted destructive target cleanup to the canonical repository output or a process-owned temporary build workspace with symlink checks.
- Made Codex deployment rollback remove partial activation, restore source and Marketplace state, reactivate the prior version when present, verify cache identity, and aggregate incomplete rollback errors.
- Isolated runtime and deployment simulations behind fixture-only home, Codex, XDG, and update-cache paths with escape sentinels.
- Clarified that Agent Plugins declares skill identities while discovery presentation and invocation syntax remain client-specific.
- Added one validated Impeccable pin manifest, an honest read-only upstream checker, reviewable prepare/apply candidates with drift detection and rollback, and a least-privilege issue-only weekly monitor while keeping runtime and release checks offline.

## 0.2.0 - 2026-08-03

- Added a Codex plugin package and repository-local Marketplace entry while preserving the Cursor package.
- Added explicit `$design` and `$impeccable` activation metadata for Codex.
- Made routing, project-state diagnostics, CLI invocation, and Impeccable provider output host-aware.
- Added an opt-in Codex PostToolUse and Stop adapter with fail-open diagnostics and no project hook installation.
- Preserved the four canonical roles for Cursor-native agents and documented the Codex generic-subagent contract without a model override.
- Converted vendored Impeccable host neutralization into reproducible sync transformations with updated hashes and patch evidence.
- Expanded validation and contract tests for both manifests, hosts, hooks, invocation prefixes, and role resolution.

## 0.1.0 - 2026-08-03

- Initial Cursor plugin with `/design` and direct `/impeccable` entry points.
- Impeccable 4.0.4 as a reproducibly pinned upstream core.
- Project-scoped, opt-in Cursor hook that fails open on infrastructure errors.
- Curated module registry, capability index, diagnostics, validator, and contract tests.
