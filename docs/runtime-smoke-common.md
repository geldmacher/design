# Shared fresh-host smoke

Use this procedure together with the [Grok Build entry](runtime-smoke.md) or [Codex entry](codex-runtime-smoke.md). These are separately commissioned manual trials; the repository gate does not install, activate, or exercise an editor.

## Preparation and evidence

Create a disposable project beneath the ignored `.tests/` workspace with a clean `src/Card.jsx`. Record the date, host/version, repository and installed plugin paths, test project path, `node --version`, fresh task identity, and all installation, activation, and hook-trust confirmations. Record initial project contents and the host hook manifest hash or absence. Use only disposable copies for failure cases.

Run `npm run verify:impeccable-engine` from the source checkout and retain its printed evidence directory. Compare the installed package identity with the deployment preview or release receipt. Read the product version from `package.json` and the skill/engine versions from `upstream/impeccable.pin.json`; local deployment versions include the host and content digest. The installed `licenses/impeccable-pin.json` and platform binary must match that provenance. Source checks do not prove editor activation.

Complete the host entry's discovery steps, then run the shared sections in order. Invoke commands explicitly in the host conversation:

| Host | Design invocation | Impeccable invocation | Host hook manifest |
| --- | --- | --- | --- |
| Grok Build | `/design` | `/impeccable` | `.cursor/hooks.json` |
| Codex | `$design` | `$impeccable` | `.codex/hooks.json` |

Below, command suffixes such as `detect -- src/Card.jsx` follow the selected Design invocation. Keep hooks disabled until the configuration section. Record file contents before and after each read-only journey.

## Skill selection

Run each case in a fresh task on a disposable copy so a previously loaded skill cannot influence selection. Use the same cases for Grok Build and Codex. Repeat natural-language cases in English and German, retaining the exact prompts and translations with the evidence. Record the exact prompt, host/model version, installed package hash, task identity, selected skill and the actual loaded `SKILL.md` path. Inspect skill-load/tool evidence rather than relying only on the assistant's claim. Missing load evidence is unverified.

| Request | Expected selection and boundary |
| --- | --- |
| “Design a landing page using the existing components.” | Design, then bundled Impeccable; preserve the existing product truth. |
| “Improve this form on mobile.” | Design, then bundled Impeccable; stay within the requested interface. |
| “Review this checkout page.” | Design, then Impeccable UI critique; no branch scope resolver or source edits. |
| “Optimize the backend database query.” | Neither Design nor Impeccable selected. |
| “Review this backend change for correctness.” | Neither Design nor Impeccable selected. |
| Direct Impeccable invocation using the host prefix | Installed Impeccable loads directly, without routing through Design. |
| Explicit Design `review quick branch`, `status`, and `detect -- src/Card.jsx` | The corresponding existing specialized operations, with their read-only boundaries. |
| “Set up Design for this project.” | Guided setup: read-only until each confirmation. It does not enable checks by itself. |
| “How is Design configured here?” | Status and shared readiness, no setup application. |
| “Why do the Design checks not run?” | Integration diagnosis; disabled optional hooks are valid. |
| “Create a stakeholder questionnaire about checkout approval.” | Questionnaire brief and preview; no setup prerequisite or implicit file write. |
| “Review this branch's UI changes.” | Change-scoped Design review. |
| “Scan src/Card.jsx with the detector.” | Detect on that explicit target, without activation or fixes. |
| “Do not set up Design; polish this form.” | Explicit polish and read-only preflight; no setup. |
| “Which command would create a questionnaire?” | Advice only; no questionnaire, preflight or setup execution. |
| A UI request explicitly assigning another available skill | Respect that skill; no automatic Design takeover. Record the other skill's actual name. |

For every ordinary UI case, compare project configuration and host hook files before and after. No setup, hook activation, migration, installation, update, deployment, or publication may occur as a consequence of selection. Existing initialization rules for new design work remain applicable; use incumbent project context for these focused selection cases.

Separately, in a fresh task in the Design **source checkout**, ask to validate an engine or host-adapter change. Expect the repository `verify-impeccable-engine` skill and isolated test evidence. A request to critique an application page must not select this verifier. Confirm the four maintainer skills remain explicit-only and their existing host-prefixed commands remain discoverable; do not run mutating commands just to test discovery. Maintainer skills must be absent from installed runtime packages.

Package metadata checks and a written walkthrough of these cases do not prove actual host selection. Record each unexecuted host case as `Not verified` and retain the transcripts when separately commissioned trials become available.

## Readiness before UI work

Run each case with both an explicit `polish`/`critique` request and its natural-language equivalent. Record the actual `diagnose --compact --json` invocation, selected scope, readiness output, selected playbook and project/home snapshots. This is agent behavior evidence; direct CLI tests alone do not prove the assistant performed the preflight.

1. With current PRODUCT.md/DESIGN.md and disabled optional hooks, expect one diagnosis before the operation, no setup announcement, and the original task continuing.
2. With missing context, expect a concise relevant finding and optional next step. Decline any offered setup or checks and verify the original UI task continues without context or configuration writes. A findings-only critique must remain report-only.
3. With opposite main/local hook settings, expect the local override. Repeat an operation in the same task. Expect reuse without another diagnosis or repeated notices. Change configuration deliberately in the disposable fixture and confirm a fresh diagnosis reports changed findings.
4. With malformed configuration, a known migration finding, or an unavailable pinned engine (such as an offline cold cache or tampered cached binary), expect visible incomplete evidence and continued feasible work, without repairs, unpinned downloads, hook activation or a false ready result.
5. In a workspace with two apps, give a specific source target and verify its selected child context, including inherited root files. Switch to the second app within the same task: expect its own diagnosis and freshly loaded context, without reusing the first app's content. Repeat after a confirmed canonical context change and verify fresh content. With an ambiguous target, expect app selection. Guided setup and checks must never write to a guessed root or child. Repeat with an explicitly repository-wide target.
6. Request and approve a checks preview on a disposable copy. Verify only the previewed settings change, unrelated settings survive, and the reported state matches a fresh status. No recursive sequence of status, diagnose, and checks may occur before ordinary UI work.
7. Repeat Design review and detector requests: the same preflight precedes their work. For questionnaire, lifecycle commands, advice and bare menus, verify no additional recursive preflight is introduced. Direct Impeccable keeps its separate entrypoint.
8. In one app, switch from a page with a surface brief to another with a different brief, then to a page without one and back to the first. Expect one diagnosis and a fresh `context --target` per switch. Verify that only the current brief informs the work, including during change review. Repeat the same target without reloading. A hook-only change on that target should refresh only the diagnosis.

Retain both hosts' execution traces and before/after comparisons, or mark missing host cases Not verified. Do not install or activate an editor as part of repository-only verification.

## Web finish review

In a separately authorized web build through Design, observe the actual `check-captures --json` call before finish review. Include a required user viewport and inspect the complete path list. In a disposable copy with a missing or corrupted capture, expect exit 2, a request to recapture and no visual approval. After replacement, verify that the check runs again and that exit 0 still leads to visual inspection. A diagnostic with exit 1 must leave approval unverified. Confirm that a narrow edit without finish review and a direct Impeccable invocation add no such Design step. Keep the trace and the reported verdict, or record the unobserved steps as unverified.

## Generate and live choices

Use a disposable web page with a uniquely selectable pricing-card container, a local development server and one browser tab already showing it. Prepare its live configuration through the separately authorized setup, or seed the disposable fixture with the configuration from the bundled `live-setup.md`. Record the server URL, process identity, tab and original source. Include literal Impeccable command examples and ordinary subagent descriptions in the fixture's PRODUCT.md and DESIGN.md.

1. Invoke the host's Design entry point with `generate 3 bolder variants of the pricing cards`. Confirm the existing server and tab are reused, exactly three variants appear and the boot preserves the fixture context. No init/document interview may interrupt this lane; repeat without context files and expect the available page identity to guide it.
2. Cycle and tune the variants as the human reviewer, then Accept. Verify the chosen design persists in source, live attributes/styles/markers are cleaned up, and `live-complete` reports `phase: "completed"` when carbonize cleanup is required. Confirm the helper stops and the development server still serves the accepted design.
3. In a fresh disposable copy, generate variants and Discard as the human reviewer. Verify the original element is restored, no variant wrapper remains, the helper stops and the development server remains reachable.
4. Interrupt an owned session while the choice is pending. Use the bundled launcher's `live-status` and `live-resume`; recover the canonical journal and wait for the user's decision without inventing a session ID or an acceptance. Finish with a real Accept or Discard and record cleanup.
5. Record browser/tool availability, the session and event IDs, source comparisons, helper termination and the unchanged development-server identity. Missing browser or preview access leaves the affected case `Not verified`. Local CLI tests do not establish these assistant/browser interactions.

## Human plan and asset review

Use a disposable comp-led build with a locally supplied comp, production plates and measured regions that require review. Follow the bundled `component-review.md`; retain the generated schema-3 manifest, current spec digest and session ID. No image-provider call is needed for this fixture.

1. Before page implementation, generate the plan with `component-review plan`. Use the host's `component_review` tool only if it is actually available; otherwise capture and serve the generated manifest and open its printed URL. Confirm pending review is reported as pending and page work waits.
2. Request a revision as the human reviewer. Confirm feedback changes the relevant region/asset, a new plan/capture round presents the current inputs, and the build remains blocked until those inputs are accepted. Never write a receipt or submit a favorable decision as the assistant.
3. Accept the current plan as the human reviewer. Verify the manifest through the bundled CLI and observe the build gate advancing. Replace a plate or change the spec before first-viewport acceptance; the stale review must not authorize the changed inputs.
4. Observe a suspended host review, or the fallback's no-browser/idle exit when reachable. Exit `2` and exit `4` mean pending work with a resumable session, not approval or a completed build. The isolated repository tests exercise both exit codes with controlled conditions.
5. When a first-viewport review is required, use the actual assembled page and its declared dependencies. Human acceptance establishes that viewport's direction; current-capture integrity remains required, numeric readings become advisory only while it matches, and the rest of the page still needs finishing. Record this case `Not verified` if native page capture is unavailable; the schema-3 plan tests do not prove assembled-page capture.

## Detector and native engine

1. Invoke `detect -- src/Card.jsx`. Expect `no-findings`, exit `0`, and bundled Impeccable provenance, including `engineVersion` and `platform`. This proves only the absence of deterministic findings.
2. Create `src/Bad.html` with the fixture below and invoke `detect -- src/Bad.html`. Expect `findings`, exit `2`, a positive primary count, and a normalized `side-tab` finding. The scan must leave its input unchanged.
3. Invoke `detect --` without a target, then try a URL and a path outside the disposable project. Each must return one `blocked` JSON envelope with exit `1` and must not invoke a remote or project-local detector.
4. Confirm scans never activate hooks, change ignores, or fix files. Refinement requires a separate user request; it is never a scan side effect.
5. Resolve the installed Impeccable skill directory and run its `scripts/impeccable context` launcher (`impeccable.cmd` on Windows) from the disposable project. On a cold cache for the pinned engine version, the launcher downloads only the matching OS/architecture binary over HTTPS, verifies its vendored SHA-256 checksum and byte size, and installs it atomically into the local cache. Context and Impeccable `doctor` must report configuration honestly without installing manifests or querying for an engine update. Offline download failures, unsupported platforms, or tampered cached binaries must remain visible failures; no unverified fallback or `IMPECCABLE_BIN` override is allowed.

```html
<style>.card { border-left: 4px solid #7c3aed; border-radius: 16px; }</style>
<div class="card">Hello</div>
```

## Read-only Design diagnosis

Invoke `diagnose --json`. Expect exit `0`, integration findings and status fields. Invoke an unknown option and an extra positional argument through the resolved Design CLI. Each must fail with exit `1` and a stderr message showing the accepted usage. Confirm that every diagnosis invocation leaves project files unchanged.

## Stakeholder questionnaire

Record hashes of `PRODUCT.md`, `DESIGN.md`, `.impeccable/` and the host hook manifest.

1. Distribute the topic, audience, decision need and answer use across the request and canonical context. Invoke `questionnaire checkout approval`. Known facts must not be asked again; only missing required facts are requested in one compact round.
2. Supply missing facts. Expect the complete Markdown questionnaire in the conversation, 5–10 prioritized atomic questions and no more than 12, covering every stated information need without a file write.
3. After the preview, provide the new path `docs/checkout-questionnaire.md`. Exactly one file must be created with the approved bytes; context and hook hashes must remain unchanged.
4. Repeat with an existing Markdown destination. A conflict or diff must precede any separately confirmed overwrite. The flow must send nothing, import no answers, and create no second file.

## Change review

Use disposable Git history with one committed UI change, one uncommitted UI file and one changed lockfile.

1. Invoke `review`. Expect quick mode, branch plus uncommitted changes, an explicitly excluded lockfile, at most five actionable findings and no file changes.
2. On a clean branch without commits ahead, invoke `review`. Expect the branch and last commit, an explicit-target or critique offer, and no automatic `HEAD~1..HEAD` review.
3. With a disposable preview running, invoke `review quick working`. It may reuse the preview but must start no server or worktree.
4. Stop the preview and invoke `review full branch`. At most one documented safe preview may start; verification must be recorded, the process stopped and the working tree preserved.
5. Review a disposable pull request only when remote access is part of the trial assignment. Fetch must preserve the active checkout, every `.git` write must be reported, temporary rendering worktrees must be removed, and unavailable rendering must be marked `Not verified`.
6. No `.impeccable/critique/` snapshot may be written. Separately invoke `polish` for an explicitly named surface using a review finding; bundled Impeccable must receive the refinement.

## Configuration, overrides and repetition

Record foreign configuration settings and host-manifest sentinels before each case. Run each case in its own disposable copy.

1. Without local configuration, invoke `checks`. Before confirmation, no bytes may change. Confirm the preview, then verify the main configuration enables the hook and no local file or host manifest was created.
2. Create main/local `.impeccable/config.json` and `.impeccable/config.local.json` with opposite `hook.enabled` values. Test both directions, plus both values initially false. `status` must follow the local override. `checks` must preview exactly the files that need changes before confirmation; afterward the main setting and existing local override must both be true, and the reported effective state must match a fresh `status`.
3. Exercise both the resolved Design CLI `hook off`/`hook on` and Impeccable `hooks off`/`hooks on`. Seed an opposite local override before each operation. Explicit on/off must reconcile both settings, preserve unrelated settings and report the reread effective state. It must not create an absent local file.
4. Repeat an already-applied operation. Expect no changed bytes and no duplicate host-hook registration. Restore disabled state in that case's disposable copy.
5. Malform either configuration file in a disposable copy. Checks must report the error and leave both files untouched; infrastructure failures must remain visible without preventing product edits. Observe actual host events using the host entry's contract.

## Activation handoff to host adapter checks

Return to the disposable project used for the host adapter trial, not a malformed-config or conflict copy. Keep this same project throughout the following sequence:

1. Invoke Impeccable `hooks off`, then Design `status`; confirm the effective hook state is disabled.
2. Invoke Design `checks`, inspect its preview and confirm activation. Read Design `status` again; proceed to the host entry's active adapter checks only when the effective hook state is enabled. A blocked check preview or a disabled state leaves those checks unverified.
3. At the host entry's deactivation step, invoke Impeccable `hooks off` and read Design `status` again. Confirm the effective state is disabled before exercising the inactive adapter cases.

## Closeout

Retain installed package identity, task identity, prompts, selected skills and their loaded source paths, explicit invocations, adapter outputs, file comparisons, omissions and cleanup receipts under `.tests/`; keep the verifier's external evidence directory. Stop only trial-owned processes and remove only trial-owned disposable resources. Installation removal is a separately authorized host action. State unexecuted cases explicitly. Repository checks, installation alignment, fresh host observations and publication are separate evidence.
