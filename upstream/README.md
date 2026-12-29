# Impeccable upstream maintenance

Repository validation (`npm run validate`), target builds (`npm run build:targets`), and `npm run sync:impeccable` are offline. `upstream/impeccable.pin.json` is the validated source of truth for the approved release, all current provenance projections, and the five pinned native engine assets. Runtime self-update checks are disabled; on first engine invocation for a pinned version, the launcher downloads only the active platform's pinned binary over HTTPS and verifies its exact byte size and SHA-256 checksum before atomic installation into the local cache.

To evaluate the approved pin offline, a maintainer separately obtains its exact tag checkout and `universal.zip`, then runs:

```bash
npm run sync:impeccable -- --source /absolute/path/to/tag-checkout --archive /absolute/path/to/universal.zip
```

That command reads the pin, verifies the annotated tag object, commit, archive SHA-256, and byte identity between the archive and tag checkout, performs all transformations in a temporary staging directory, and writes nothing. A known empty generated hook cache in the release archive is verified byte-for-byte and excluded; any other extra vendored-scope entry still fails closed. After reviewing the result, add `--apply`; use `--replace` only for an intentional replacement of an existing vendored copy.

Any missing patch anchor, new upstream layout, different tag/commit, or archive checksum aborts the sync. The command never contacts the network itself.

For explicit release detection and the reviewable candidate flow, see [Impeccable maintenance](../docs/impeccable-maintenance.md). Preparing a candidate writes only ignored staging content. The source-only `$update-impeccable` or `/update-impeccable` invocation authorizes the agent to prepare, review, and apply one candidate and run repository gates without another confirmation. Manual application remains a separate maintainer decision. Committing, pushing, opening a pull request, deploying, publishing, and running hosted automation remain separately authorized actions.

## Closed transformation list

1. Convert Impeccable's frontmatter to Agent Skills fields with SPDX licensing, Node compatibility, and string-valued `metadata.version`.
2. Replace generated project-local skill paths with `<IMPECCABLE_SKILL_ROOT>` and inject a host contract that resolves the actually loaded skill directory before command execution.
3. Add explicit provider routing: Cursor emits `/impeccable`, Codex emits `$impeccable`, the canonical Agent Plugins package emits bare `impeccable`, and unknown hosts fail diagnostically.
4. Preserve Cursor-native roles and add the Codex role contract: read the canonical prompt, start a fresh generic subagent without conversation fork or model override, or use the bundled degraded role in the standard package.
5. Keep native hook configuration management but bypass all project-local hook manifest installation; the plugin owns `hooks/cursor-hooks.json` for Cursor and `hooks/hooks.json` for Codex, while the Agent Plugins target reports hooks as unavailable.
6. Disable the runtime upstream update poll and redirect update/installer guidance to the plugin maintainer flow.
7. Disable project-local pinned shortcut generation.
8. Teach Impeccable context, doctor, pin, and staleness scripts to recognize native plugin hooks and the standard target's deliberate absence of hooks.
9. Define the supported DESIGN.md authoring format, reader limits, token references, and sidecar responsibilities directly in the document guidance.
10. Keep usability criteria self-contained and assess memory burden through task evidence instead of fixed option-count thresholds.
11. Keep init and a saved critique from asking for an Impeccable sign-in. Report metadata stays in a file, and the saved copy stays on this machine.

The complete generated patch and every before/after file hash are release artifacts, not narrative claims.

## Native engine provenance and on-demand cache

Skill 4.13.22 uses pinned engine 0.1.57. The schema-2 pin binds the independent engine release tag object, commit, release ID, and all five verified release assets (`darwin-arm64`, `darwin-x64`, `linux-arm64`, `linux-x64`, `windows-x64`). Windows on ARM (`win32`/`arm64`) resolves to the pinned `windows-x64` asset (upstream #2348); no separate `windows-arm64` binary ships in this engine release. The five binaries are not committed under `skills/impeccable/scripts/bin/` or bundled into plugin packages; instead, the launcher fetches only the active host's matching asset on demand into the OS/XDG local cache after verifying exact byte length and SHA-256 against the vendored pin. Their license remains the bundled upstream Apache-2.0 license; exact artifact origins, sizes, and hashes stay in the pin and `skills/impeccable/scripts/engine-checksums.txt`.

The `native-engine-launcher` transformation replaces the two upstream launchers with the documented first-party overlays. The old Node runtime transformations have been removed. The shared Node integration owns provider identity, pinned binary download and cache verification, plugin-only administration, and output contracts. Packaging projects the changed reviewer/plate instructions into inline portable roles and removes the three upstream fixture-reference sentences from loaded live guidance; the technical examples remain documented in the source references. All packages copy the exact pin to `licenses/impeccable-pin.json` and omit `skills/impeccable/scripts/bin/`.

Use the [maintenance workflow](../docs/impeccable-maintenance.md) and [engine verifier](../.agents/skills/verify-impeccable-engine/SKILL.md). An engine asset or command that cannot be verified blocks preparation. A failed post-apply gate leaves an applied candidate visible for correction.
