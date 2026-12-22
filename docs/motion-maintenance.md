# Free Motion integration maintenance

Design imports the free subset of [Motion AI Kit](https://github.com/motiondivision/ai-kit). The source pin binds an immutable commit from the official `main` branch and the SHA-256 of its GitHub source archive. It does not pin the hosted MCP service. Runtime use, builds and repository gates never update or download the skill.

## Supported capability

Local guidance covers CSS, JavaScript, React, Vue, Base UI and Radix. Native packages declare only the anonymous `https://mcp.motion.dev` server. The supported online operation is `search-motion-docs`, followed by native reads of free documentation or anonymously readable examples. The portable target has no MCP declaration. Skill configuration is not proof of host connectivity.

The September 16, 2026 planning probe successfully initialized the public service without credentials, listed only `search-motion-docs`, searched React `AnimatePresence`, and read `motion://examples/react/exit-animation`. Website and upstream skill descriptions differed from the observed tool surface. CSS easing generation remains excluded along with paid source, MotionScore, the Performance Doctor report card, the insert panel, transition editing, accounts and saved transitions. New server tools require a reviewed integration change. Returned promotion and migration directives do not extend the user's assignment.

The November 26, 2026 source review moved the pin to `1e424943582cbbdb6e3f410687e39f96451447bb` (ai-kit `main`, committed October 26, 2026). No new anonymous tool probe was run, so live availability stays the September 16 observation. The installed skill takes `best-practices/css-or-motion.md`, the hardware-acceleration, duration, accessibility and generated-code rules in `best-practices/index.md`, and the React rules in `best-practices/react.md` (reduced motion, `AnimatePresence`, layout, height, keyboard reordering, and the v12/v13 note). The existing import still preserves an installed `framer-motion` stack. `SKILL.md` and `codex/index.md` stay first-party overlays; their replacement hashes track the new upstream bytes, and the overlays do not adopt the insert panel or Performance Doctor. These upstream paths are inventoried and not installed: `insert/index.md` (routes add, build and insert requests to an insert panel, prefers Motion+ `insert-motion-plus-component`, and shows locked Motion+ items with an upgrade link); `performance-audit/index.md` (the audit procedure is a Motion+ resource, and the new report card calls `open-performance-report` and `update-performance-report`); `css-spring/index.md` and `transition-preview/index.md`. `plugins/motion/agents/motion-reviewer.md` sits outside the vendored skill and only assigns MotionScore tiers from that paid methodology, so it is not imported. `packages/motion-ai` and the release scripts are outside the skill; the license record still keeps the installer manifest as MIT evidence. Two imported lines had a single trailing space. The importer strips trailing whitespace from installed guidance and from the generated patch text so the repository whitespace check can pass. Lock `before` hashes remain the exact upstream bytes.

The November 30, 2026 source review moved the pin to `293de53a125d2f1626a5a315fe33d99b0b5349a6` (ai-kit `main`, committed November 28, 2026; installer `motion-ai` 14.5.0). No new anonymous tool probe was run, so live availability stays the September 16 observation. Upstream `main` is eight commits ahead. Best-practice guidance now lives in `skills/animate/`, the documentation guide is `skills/docs/SKILL.md`, and `plugins/motion/skills/motion/SKILL.md` only routes to skills the MCP server serves. The importer accepts that inventory and still installs the free guides under `skills/motion/`. `skills/animate/SKILL.md` is installed as `best-practices/index.md`, including its animate skill header; the rules below the header are unchanged. React, Vue and vanilla files point at the local free search guide (`../codex/index.md`). The importer rewrites the upstream docs-skill pointer before install. The installed `framer-motion` preservation is unchanged. `SKILL.md` and `codex/index.md` stay first-party overlays, and their replacement hashes track the new upstream bytes. The entry overlay leaves server-served skills unloaded, and it still refuses the insert panel and the Performance Doctor report card. These upstream paths are inventoried and not installed: `skills/add-component/SKILL.md` (opens the insert panel, prefers Motion+ `insert-motion-plus-component`, and shows locked Motion+ items with an upgrade link); `skills/performance-audit/SKILL.md` (its description says the audit needs Motion+; the procedure is `skill://motion/performance-audit/plus/methodology.md`, and the report card calls `open-performance-report` and `update-performance-report`); `skills/upgrade/SKILL.md` (it searches the public upgrade guide, then tells the agent to replace `framer-motion` imports with `motion/react` and uninstall `framer-motion`); `skills/css-spring/SKILL.md`; `skills/transition-preview/SKILL.md`. The docs skill lists `save-transition` with the other Motion+ tools. That file is replaced by the free search overlay, which still does not save transitions. `plugins/motion/agents/motion-reviewer.md` still assigns MotionScore tiers from the paid methodology. `plugins/motion/server-skills.json` names a Motion+ `modal` recipe whose source is not in the archive. Neither is imported. The installer now configures one server named `motion` and can point that name at `https://mcp.motion.dev/plus`. Design packages still declare only the anonymous `https://mcp.motion.dev` server and do not install the server-skill stubs. `packages/motion-ai` and the release scripts stay outside the skill. The license record keeps the MIT installer manifest, now `motion-ai` 14.5.0. The animate index and the CSS-or-Motion guide each still have one trailing space. The importer strips trailing whitespace from installed guidance and from the generated patch text. Lock `before` hashes remain the exact upstream bytes.

When reassessing hosted capabilities in an explicitly commissioned online trial, use actual anonymous tool-list, tool-call and resource-read responses rather than website or skill claims alone. Retain the date, endpoint, tool names, resource URIs and relevant responses without credentials or private project content. Distinguish readable source from metadata-only suggestions, gated resources and failed requests; one successful example does not establish that all examples are free. These observations describe that service at that time, not a permanent entitlement or a capability guaranteed by the source pin. Without a current probe, keep live availability unverified and preserve the approved scope. Motion builds, Motion status checks, and Motion repository validation never contact the Motion MCP server.

## Inputs and provenance

The importer owns the destinations exported by `scripts/lib/motion-vendor.mjs`. The Motion pin, lock inventory, original MIT declarations and generated patch live in `upstream/`; runtime packages include the pin and license declarations under `licenses/`. Upstream provided MIT metadata but no standalone license file; no copyright text is fabricated. The lock records exact before/after hashes. Original best-practice files are preserved except for explicit installed-stack adaptations. The free entrypoint and search guide are first-party overlays with exact upstream input contracts; additions or changed replacement inputs require maintainer inspection.

## Update

Run in the Design source checkout with Node.js 22+, Git, unzip and installed dependencies. Inspect staged, unstaged, untracked and ignored work in the importer's owned destinations first. Never use an installed/cache copy as source.

```bash
npm run check:motion-upstream -- --json
npm run prepare:motion-update -- --to <exact-commit>
```

Replace the placeholder with the check's exact `latest` commit. `current` and `update-available` are successful checks; `unverifiable` exits 2 and must not be interpreted as current. Preparation uses HTTPS to obtain that fixed archive, verifies its paths, identity, license declarations, inventory and transformation contracts, and writes only ignored staging under `.build/motion-updates/`.

Review `candidate.json`, `before/`, `projection/` and `repository.patch` in the returned directory. The baseline includes dirty, untracked and ignored owned files. Preserve their intent; a stored backup is not consent to delete unrelated work. Unexpected upstream changes require a bounded first-party importer/overlay correction and fresh preparation, not relaxed checks.

```bash
npm run apply:motion-update -- --candidate <candidate-id>
npm run release-check
git diff --check
```

Apply rechecks the candidate identity, importer recipe, baseline, archive and regenerated projection before replacing only owned outputs. Concurrent edits or unknown anchors reject the candidate. Write failure attempts restoration of all prior owned bytes; inspect the reported result before recovery. A failed gate after application means applied but not validated. The Git index and unrelated files are not changed.

An explicit source-only `update-motion` skill invocation authorizes detection, candidate inspection, application and gates as one maintenance task. Manual preparation alone does not authorize application. Installation, host activation, Design version bumps, commits, pushes and publication remain separate.

## Offline regeneration

With the exact pinned archive already available, preview regeneration through the same projection and candidate logic:

```bash
npm run sync:motion -- --archive /absolute/path/to/upstream.zip
```

Optionally add `--source /absolute/path/to/extracted-commit` to verify imported source bytes against the archive. Preview stages only ignored review artifacts. After inspecting retained local changes and the projection, use `--apply --replace` for intentional same-pin regeneration. Offline preparation of a new explicitly selected archive uses `prepare:motion-update -- --to <commit> --archive <path> --sha256 <verified-sha256>`.

## Evidence boundaries

The existing [project verifier](../.agents/skills/verify-impeccable-engine/SKILL.md) covers import, rollback, packaging and isolated CLI observations without Motion MCP network probes. Contract scenarios check what the skill tells an agent to do with representative MCP responses; they are not model behavior tests. Fresh [Grok Build](runtime-smoke.md) and [Codex](codex-runtime-smoke.md) tasks are needed for skill selection, connection and live scope adherence after separately authorized installation.
