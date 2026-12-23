import { verifyCandidateRuntime } from "./impeccable-candidate-runtime.mjs";
import { prepareEngine } from "./impeccable-engine-import.mjs";
import { engineFile, enginePlatforms, resolveEngine } from "../../src/impeccable-engine.mjs";
import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { renderCapabilityIndex } from "../build-capability-index.mjs";
import { loadModules } from "../../src/registry.mjs";
import { renderCommandReference } from "../build-command-reference.mjs";
import { canonicalJson, compareVersions, parseSkillTag, pluginRoot, readPin, sha256Bytes, sha256File, validatePin } from "./impeccable-maintenance.mjs";

export const transformations = Object.freeze([
  "native-engine-launcher",
  "plugin-project-maintenance",
  "agent-skills-frontmatter",
  "scoped-skill-discovery",
  "portable-dual-host-script-paths",
  "dual-host-provider-routing",
  "codex-generic-subagent-contract",
  "agent-plugin-provider-routing",
  "replace-project-hook-installation-with-plugin-hook",
  "disable-runtime-self-update",
  "redirect-standalone-installer",
  "recognize-plugin-hook",
  "inline-design-document-format",
  "evidence-based-usability-guidance",
  "local-report-without-sign-in",
  "local-world-selection",
]);

export const agentNames = Object.freeze([
  "impeccable-asset-producer.md",
  "impeccable-documenter.md",
  "impeccable-finish-reviewer.md",
  "impeccable-manual-edit-applier.md",
  "impeccable-motion-reviewer.md",
]);

export const releaseArchiveExclusions = Object.freeze({
  ".cursor/skills/impeccable/scripts/.impeccable/hook.cache.json": sha256Bytes('{"version":1,"sessions":{}}'),
});

function inside(base, candidate) {
  const item = relative(resolve(base), resolve(candidate));
  return item === "" || (item !== ".." && !item.startsWith(`..${sep}`) && !item.startsWith(sep));
}

function lstatExists(path) {
  try {
    return lstatSync(path);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

export function walkRegularFiles(root) {
  const files = [];
  for (const entry of readdirSync(root, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const absolute = join(root, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Symlinks are not allowed in Impeccable input: ${absolute}`);
    if (entry.isDirectory()) files.push(...walkRegularFiles(absolute));
    else if (entry.isFile()) files.push(absolute);
    else throw new Error(`Non-regular Impeccable input is not allowed: ${absolute}`);
  }
  return files;
}

export function hashPath(path) {
  const stat = lstatExists(path);
  if (!stat) return null;
  if (stat.isSymbolicLink()) throw new Error(`Refusing to hash symlink: ${path}`);
  if (stat.isFile()) return sha256File(path);
  if (!stat.isDirectory()) throw new Error(`Refusing to hash non-regular path: ${path}`);
  const digest = [];
  for (const file of walkRegularFiles(path)) {
    digest.push(`${relative(path, file).split(sep).join("/")}\0${sha256File(file)}`);
  }
  return sha256Bytes(`${digest.join("\n")}\n`);
}

function git(source, args) {
  return String(commandOutput(execFileSync, "git", ["-C", source, ...args])).trim();
}

function assertEqual(actual, expected, label) {
  if (actual !== expected) throw new Error(`${label} mismatch: expected ${expected}, received ${actual}`);
}

function mustReplace(text, search, replacement, label) {
  if (!text.includes(search)) throw new Error(`Upstream structure drift: missing patch anchor ${label}`);
  return text.replace(search, replacement);
}

function replaceSection(text, start, end, replacement, label) {
  const startIndex = text.indexOf(start);
  const endIndex = text.indexOf(end, startIndex + start.length);
  if (startIndex < 0 || endIndex < 0) throw new Error(`Upstream structure drift: missing section ${label}`);
  return `${text.slice(0, startIndex)}${replacement}${text.slice(endIndex)}`;
}

function portableMarkdown(text) {
  return text
    .replace(/node \.cursor\/skills\/impeccable\/([A-Za-z0-9_./-]+\.(?:mjs|js|json))/g, 'node "<IMPECCABLE_SKILL_ROOT>/$1"')
    .replace(/\.cursor\/skills\/impeccable/g, "<IMPECCABLE_SKILL_ROOT>");
}

export function transformSkillFile(relativePath, original, version) {
  let text = original;
  const operations = [];
  if (["scripts/impeccable", "scripts/impeccable.cmd"].includes(relativePath)) {
    return { text: readFileSync(join(pluginRoot, "overlays/skills/impeccable", relativePath), "utf8"), operations: ["native-engine-launcher"] };
  }
  if (relativePath === "reference/document.md") {
    text = mustReplace(
      text,
      "DESIGN.md follows the [official DESIGN.md format spec](https://raw.githubusercontent.com/google-labs-code/design.md/main/docs/spec.md):",
      "Use the DESIGN.md format defined below:",
      "self-contained DESIGN.md format",
    );
    const readerLimits = [
      "### Supported values and reader limits",
      "",
      "Frontmatter is optional. When present, open and close it with `---` on its own line, before the document body. Use two-space indentation, scalar values, and nested mappings. Quote CSS strings, token references, and strings containing punctuation. The bundled readers are limited YAML readers: do not author arrays, anchors, aliases, tags, multiline scalars, or duplicate keys. They are not validators for arbitrary YAML and may ignore unsupported content. Keep one canonical section of each kind; merge existing repeated sections only with the user's approval.",
      "",
      "| Field | Authoring contract |",
      "|---|---|",
      "| `name`, `description` | Project title and optional short description, as strings. A seed may contain only these fields. |",
      "| `colors` | Named primitive CSS color strings; keep the project's authoritative color space. |",
      "| `typography` | Named role mappings. `fontFamily`, `fontSize`, `letterSpacing`, `fontFeature`, and `fontVariation` are strings; `fontWeight` is numeric; `lineHeight` is a number or CSS string. Include only established properties. |",
      "| `rounded`, `spacing` | Named CSS length strings; spacing may also contain unitless numeric counts or ratios. |",
      "| `components` | Named variant mappings with the properties listed below. Values are CSS strings or references to existing primitive tokens; `typography` may reference a complete typography role. |",
      "",
      "Preserve valid project CSS expressions such as `clamp(2.5rem, 7vw, 4.5rem)`, `normal`, and multi-value padding. The parser retains these values; each consumer uses only the fields it supports. The detector understands colors, fonts, radii, and font-size evidence, not the complete document. A fully fluid type scale does not establish a discrete font-size allowlist. The panel shows colors, typography, radii, and sidecar component snippets; it is not a complete CSS or token-reference renderer. Neither consumer certifies external format compatibility.",
      "",
      "Every `{path.to.token}` must resolve to an existing field in the same frontmatter. Author primitive values directly, without aliases or reference cycles. Preserve unknown existing sections and fields when refreshing a document, but do not claim the bundled readers interpret them. Do not invent values merely to populate the schema.",
      "",
    ].join("\n");
    const replacements = [
      ["keep exact header names for tooling, and preserve unknown sections while putting new guidance in canonical sections.", "keep exact header names so the bundled readers can identify each section, and preserve unknown sections while putting new guidance in canonical sections. This is the plugin's supported authoring format; other tools may accept a different subset."],
      ["Keep the YAML frontmatter tight so every entry matches a token the project actually uses:", "The YAML frontmatter is the machine-readable layer consumed by the bundled parser, design-system panel, and detector. Keep it tight; every entry should correspond to a token the project actually uses."],
      ['  primary: "#b8422e"', '  primary: "#b8422e"\n  primary-deep: "#8b3020"'],
      ["Frontmatter rules:", `${readerLimits}Frontmatter rules:`],
      ["Components may reference primitives with `{path.to.token}` (such as `{colors.primary}` or `{rounded.md}`); primitives may not reference each other.", "Components may reference primitives or a complete typography role with `{path.to.token}` (such as `{colors.primary}`, `{rounded.md}`, or `{typography.body}`); primitives contain literal values."],
      ["instead of renaming to Material defaults", "instead of renaming established tokens to generic role defaults"],
      ["Only `colors`, `typography`, `rounded`, `spacing`, and `components` (no top-level `motion:`, `breakpoints:`, or `shadows:`; those belong in the sidecar's `extensions`).", "Only `colors`, `typography`, `rounded`, `spacing`, and `components`. Motion, breakpoints, and shadows belong in the documented sidecar `extensions`, not new top-level token groups. Preserve unfamiliar existing content without promising that the plugin consumes it."],
      ["Group by role (Primary, Secondary, Tertiary, Neutral); omit Secondary and Tertiary if only one accent exists.", "Describe the actual semantic roles, such as primary, secondary, tertiary, or neutral, and omit roles the product does not use."],
      ["Map observed sizes and weights to display, headline, title, body, and label roles with families and scale ratio.", "Describe observed sizes and weights by their actual roles, such as display, headline, title, body, or label, preserving established names."],
      ["**The [Rule Name] Rule.** [Memorable visual doctrine, aiming for 1 to 3 per section.]", "**The [Rule Name] Rule.** [Include a named rule only when it captures an established, reusable constraint; do not invent rules to fill a quota.]"],
      ["The sidecar extends frontmatter with what Stitch's schema cannot hold:", "The sidecar extends frontmatter with extensions outside the frontmatter token groups:"],
      [".ds-btn-primary { background: #191c1d; color: #fff; padding: 16px 48px; border: none; transition: background 0.2s; } .ds-btn-primary:hover { background: oklch(60% 0.25 350); }", ".ds-btn-primary { background: #b8422e; color: #faf7f2; padding: 16px 48px; font-family: Georgia, serif; border: none; border-radius: 4px; } .ds-btn-primary:hover { background: #8b3020; } .ds-btn-primary:focus-visible { outline: 2px solid #b8422e; outline-offset: 3px; }"],
      ["Write minimal frontmatter (`name` and `description` only; skip `.impeccable/design.json`)", "Write minimal frontmatter (`name` and `description` only). Skip the `.impeccable/design.json` sidecar in seed mode"],
    ];
    for (const [before, after] of replacements) text = mustReplace(text, before, after, `document guidance: ${before}`);
    operations.push("inline-design-document-format");
  }
  if (relativePath === "reference/critique.md" || relativePath === "reference/critique-rubric.md") {
    const replacements = relativePath === "reference/critique.md" ? [
      ["**Nielsen heuristics:**", "**Usability criteria**:"],
      ["report checklist failures and decision points with more than four visible options.", "report evidence of avoidable remembering, unclear grouping, or difficult comparison in the user's task."],
    ] : [
      ["Presenting 10+ choices at once with no hierarchy.", "Presenting poorly distinguished choices with no hierarchy or meaningful grouping, making the relevant action hard to find."],
      ["Score each of Nielsen's 10 Usability Heuristics on a 0–4 scale.", "Score each of the ten usability criteria below on a 0–4 scale."],
      ["#### Nielsen's 10 Heuristics", "#### Ten Usability Criteria"],
      ["Is information presented in digestible groups (≤4 items per group)?", "Are related items grouped meaningfully for this task and audience?"],
      ["Are decisions simplified (≤4 visible options at any decision point)?", "Are options distinguishable and easy to compare without hiding useful choices?"],
      ["**Scoring**: Count the failed items. 0–1 failures = low cognitive load (good). 2–3 = moderate (address soon). 4+ = high cognitive load (critical fix needed).", "**Assessment**: For each relevant item, record the task, observed burden, and available evidence. Determine severity from the consequence and recoverability of that burden, not the number of checklist failures. These checks guide judgment; they do not measure mental capacity."],
    ];
    for (const [before, after] of replacements) text = mustReplace(text, before, after, `critique guidance: ${before}`);
    if (relativePath === "reference/critique-rubric.md") {
      text = replaceSection(text, "#### The Working Memory Rule", "#### Common Cognitive Load Violations", [
        "#### Remembering and comparing",
        "",
        "Distinguish information a person must remember from choices that remain visible and recognizable. Judge the task's complexity, familiarity, interruptions, comparison needs, and the user's experience. There is no universal maximum number of visible menu items, sibling links, or actions.",
        "",
        "Keep needed context visible or easy to retrieve. Group by meaning, label choices distinctly, preserve useful comparison views, and disclose advanced detail when it helps the current task. Do not bury frequent actions or force extra navigation just to reduce a count.",
        "",
        "Two calibration cases:",
        "- An index with twelve clearly labeled, grouped links is not a finding merely because twelve links are visible. Inspect whether users can find the needed destination.",
        "- A flow with only two choices can still impose substantial burden if users must remember amounts, restrictions, or earlier answers from another screen. Identify that missing context and its consequence.",
        "",
        "Treat likely confusion as a hypothesis until the interface, task evidence, or observed behavior supports it. Do not predict abandonment or mistakes from option count alone.",
        "",
        "---",
        "",
        "",
      ].join("\n"), "task-based memory assessment");
    }
    operations.push("evidence-based-usability-guidance");
    if (relativePath === "reference/critique.md") {
      text = mustReplace(
        text,
        "Echo any `Saved to Impeccable: <link>`, `Not saved to Impeccable: <reason>`, or the Pro history line (including detect's `savedTo`) word for word",
        "Echo any `Saved to Impeccable: <link>` or `Not saved to Impeccable: <reason>` word for word",
        "critique save stays on this machine",
      );
      operations.push("local-report-without-sign-in");
    }
  }
  if (compareVersions(version, "4.2.2") >= 0 && ["reference/hooks.md", "reference/doctor.md"].includes(relativePath)) {
    const replacements = relativePath === "reference/hooks.md" ? [
  [
    "Developer overrides and install consent (`hook.consent`) live in gitignored `.impeccable/config.local.json`. Legacy env overrides (`IMPECCABLE_HOOK_DISABLED`, `IMPECCABLE_HOOK_QUIET`, `IMPECCABLE_HOOK_LOG`) still win when set.",
    "`.impeccable/config.local.json` overrides shared values. Hook administration never writes host manifests or records standalone installation consent. `hook.enabled` must be explicitly true; malformed configuration produces a visible diagnostic and skips enforcement. The plugin does not honor `IMPECCABLE_HOOK_DISABLED`."
  ],
  [
    "On Claude Code, Codex, Hermes Agent (`pre_verify`), Pi (`agent_before_settle`), and DeepSeek Harness (`agent/turn-stopping`), the Stop pass runs automatically; Grok Build and GitHub Copilot run the full detector per edit because their stop events do not return model context.",
    "Geldmacher Design provides Grok Build (formerly Cursor) pre-write and Codex post-write/Stop adapters registered by the plugin. Grok Build (formerly Cursor) uses `preToolUse` to block bad proposed writes before they land and stays silent when it allows a clean write. Codex runs the Stop deep pass over touched UI files. Project-local Impeccable installations and hook manifests are conflicts to diagnose. Agent Plugins v1 has no native hook integration."
  ],
  [
    "| `status` | Print hook state, shared/local config paths, ignores, env overrides, and actual manifest wiring per harness. |",
    "| `status` | Print plugin hook configuration and project-install conflicts. It does not report harness manifest wiring. |"
  ],
  [
    "| `on` | Set `hook.enabled: true`, record local consent as accepted, and install or repair manifests for installed skills. |",
    "| `on` | Enable the already registered plugin adapter in canonical configuration; leave host manifests unchanged. |"
  ],
  [
    "| `reset` | Remove project config, dedup cache, Grok Build pending queue, and hook entries from every manifest `on` manages (never touches team-shared `.claude/settings.json`). |",
    "| `reset` | Remove hook settings, detector ignores, dedup cache and pending queue within `.impeccable/`; preserve other settings and every host manifest. |"
  ],
  [
    "3. On `on`, report what was installed or repaired. If no skill folders were found or settings were skipped, surface that without claiming the hook will run; otherwise note that the harness must reload settings and satisfy trust requirements. On Hermes Agent, `on` cannot install or enable the plugin: if `impeccable context` printed `MANUAL_DETECTOR_REQUIRED`, tell the user to run `npx impeccable install` and `hermes plugins enable impeccable-design-hook`. On Pi: `npx impeccable install`, then `/reload`.",
    "3. On `on`, report that only `.impeccable/` changed and the registered Grok Build (formerly Cursor) or Codex adapter is enabled. Do not claim a host manifest was installed, and do not send the user to a standalone installer or another agent host."
  ],
  [
    "- **Unsure**: leave it standing with a one-line reason; ask only when you cannot decide.",
    "- **Unsure**: leave it standing with a one-line reason. Ask the user only when you genuinely cannot decide."
  ],
  [
    "- **Trust disclosure**: when asked, state plainly that the hook runs the engine unsandboxed with the agent's environment and network access (including in the Copilot cloud agent once `.github/hooks/impeccable.json` is committed), and that the launcher verifies downloaded binaries against `.cursor/skills/impeccable/scripts/engine-checksums.txt` before first run; **never** call it sandboxed.",
    "- When a user asks how far to trust the hook, say it runs the pinned, SHA-256-verified Impeccable engine from the local cache with the agent's environment. On first run for a pinned version, the launcher downloads only the matching platform binary from the pinned GitHub release and verifies its SHA-256 checksum before installing it. Do not call it sandboxed."
  ],
  [
    "- Post-edit hooks emit reminders and never block writes (only legacy Grok Build `preToolUse` gates block until migrated).",
    "- On **Grok Build (formerly Cursor)**, `preToolUse` checks proposed Write/Edit/Shell write content and denies only when the real detector finds an issue. The denial message is visible to the agent as the tool error, so the agent can reconsider before the bad write lands. Claude Code, Codex, and GitHub Copilot do not block the edit; they emit a post-edit reminder instead. Disabling stops both blocking and reminders."
  ],
  [
    "- Malformed `.impeccable/config.json` or `config.local.json` files are ignored gracefully and flagged by `impeccable hooks status`.",
    "- Malformed shared or local configuration produces a visible diagnostic and skips enforcement. Repair requires a deliberate edit; valid defaults never hide the failure."
  ],
  [
    "- For project-wide disable requests, lead with `/impeccable hooks off` (`IMPECCABLE_HOOK_DISABLED=1` overrides a single shell).",
    "- Use `/impeccable hooks off` to disable plugin hooks for this project. The plugin uses canonical configuration and does not honor the standalone IMPECCABLE_HOOK_DISABLED override."
  ]
] : [
  [
    "Report and repair drift between this project's Impeccable artifacts (PRODUCT.md, DESIGN.md, `.impeccable/design.json`, `.impeccable/config.json`, surface briefs, and the design hook) and what the installed version reads.",
    "Report drift in this project's canonical Impeccable context and propose bounded repairs. The plugin doctor is read-only; project migrations require explicit user authorization before editing."
  ],
  [
    "Keep three kinds of drift separate: **tool version** (`UPDATE_AVAILABLE` at boot; fixed by `npx impeccable update` or the plugin manager, not doctor), **schema drift** (old fields, missing expected fields, retired paths; mostly auto-repaired here), and **truth drift** (code outgrew the docs; hand a specific gap to `document` for DESIGN.md or `init` for PRODUCT.md).",
    "Keep three kinds of drift separate: **tool version** (the plugin bundles a pinned skill and engine; runtime update checks and self-update are disabled; updating the bundle is a separate Design maintainer task), **schema drift** (report fields and files from older versions, then describe proposed changes; do not migrate project context automatically), and **truth drift** (the code moved on and the document no longer describes it; hand a specific gap to `document` for DESIGN.md or `init` for PRODUCT.md)."
  ],
  [
    "- **`auto`**: run `.cursor/skills/impeccable/scripts/impeccable doctor --fix` once without asking permission, then report what moved in one line.",
    "- **`auto`** labels a proposed mechanical migration, not authorization. Explain the affected files and exact change, then obtain explicit user authorization before editing. Plugin doctor does not accept `--fix`."
  ],
  [
    "`impeccable context` runs a weekly cheap subset at boot. Silence it via `\"stalenessCheck\": false` in `.impeccable/config.json` or `IMPECCABLE_NO_STALENESS_CHECK=1` (`doctor` still runs on demand). The launcher uses its bundled or once-downloaded binary with no Node runtime needed.",
    "`impeccable context` reports the cheap subset at session start. Its notice cache is isolated per invocation and removed afterward; report findings once per task. Set `\"stalenessCheck\": false` in `.impeccable/config.json` or `IMPECCABLE_NO_STALENESS_CHECK=1` to disable that check. Explicit doctor remains available. The plugin launcher requires Node.js 22 or newer and runs only the pinned, SHA-256-verified platform engine binary cached locally on demand."
  ]
];
    for (const [before, after] of replacements) text = mustReplace(text, before, after, `plugin maintenance contract: ${before}`);
    if (relativePath === "reference/hooks.md") {
      text = replaceSection(text, "**Supported harnesses and manifests:**", "## Routing", [
        "Design does not consult CLAUDE_CONFIG_DIR and does not write a user-scope Claude Code settings file. Hook activation changes canonical `.impeccable/` configuration for the registered Grok Build (formerly Cursor) and Codex adapters.",
        "",
        "Status reports the plugin adapter's canonical configuration and any project-install conflicts. It does not read harness manifests, Claude account settings, or another agent's plugin directory, and it does not repair them.",
        "",
        "Design does not record standalone hook consent. `impeccable context` does not write or repair host manifests, even when a previous install left `hook.consent` set to `accepted`. A missing Design adapter still produces `MANUAL_DETECTOR_REQUIRED`. Explicitly disabled hooks stay disabled.",
        "",
        "",
      ].join("\n"), "supported harness manifests");
    }
    text = text.replaceAll("npx impeccable detect", ".cursor/skills/impeccable/scripts/impeccable detect").replaceAll("npx impeccable ignores", ".cursor/skills/impeccable/scripts/impeccable ignores");
    operations.push("plugin-project-maintenance");
  }
  if (relativePath === "reference/init.md") {
    if (/npx impeccable login|sign-in when it's missing|ACCOUNT: not signed in/.test(text)) {
      throw new Error("Upstream structure drift: init sign-in nudge returned");
    }
    operations.push("local-report-without-sign-in");
  }
  if (relativePath === "reference/new-work.md") {
    text = mustReplace(text, "a catalog `world:` (from `impeccable world <id>`)", "a catalog `world:`", "seeded world source");
    text = mustReplace(text,
      "- **World named in the request:** unless DESIGN.md names it, first run `.cursor/skills/impeccable/scripts/impeccable world <id>` (stop on failure; never rerun `context`; while shaping, only read `--print`). If it writes nothing, ask, then replace DESIGN.md and `.impeccable/design.json` with `--print`'s `design_md` and `sidecar`. Then step 2 and `concept-seed --scope surface`.",
      "- **World named in the request:** Use a matching local `world:` in DESIGN.md as above. Otherwise use the user's description or supplied references. If only the name is available, explain that catalog downloads are unavailable and ask for a local reference or the defining traits. Preserve DESIGN.md and `.impeccable/design.json` during selection. Continue with steps 2 and 3.",
      "named world selection");
    operations.push("local-world-selection");
  }
  if (relativePath === "reference/generate.md") {
    text = mustReplace(text,
      "**Grok Build** (`browser_navigate`) and **Claude Code** (`navigate`, reusing any matching `tabId` from `tabs_context`): open the URL, then run `live-generate` with `--dev-url <url> --wait-for-browser 60000` (these harnesses ignore `--open`).",
      "**Browser tools available in this session**, including Grok Build (formerly Cursor) or Codex when provided: use the active host's available browser tool to reuse the existing tab or open the URL, then run the start command with `--dev-url <url> --wait-for-browser 60000`. The boot injects the overlay and the page reloads into it while the command waits. Use that browser tool to open the page; do not also request `--open`.",
      "generate browser tools");
    text = mustReplace(text, "**No browser tool** (Codex, others):", "**No browser tool available in this session**:", "generate system browser fallback");
    operations.push("dual-host-provider-routing");
  }
  if (relativePath === "scripts/command-metadata.json") {
    text = mustReplace(
      text,
      "Follows the Google Stitch DESIGN.md format so the file is tool-compatible.",
      "Follows the DESIGN.md format defined in the document playbook.",
      "document metadata drops Stitch",
    );
    operations.push("inline-design-document-format");
  }
  if (relativePath.endsWith(".md")) {
    if (relativePath === "SKILL.md") {
      text = mustReplace(
        text,
        `version: ${version}\nlicense: Apache 2.0`,
        `license: Apache-2.0\ncompatibility: Requires Node.js 22 or newer.\nmetadata:\n  version: "${version}"`,
        "Agent Skills frontmatter",
      );
      operations.push("agent-skills-frontmatter");
      text = mustReplace(text, "description: \"Use when the user wants to design, redesign, shape, critique, audit, polish, simplify, harden, animate, or otherwise improve a frontend interface: websites, landing pages, dashboards, product UI, components, forms, settings, onboarding, empty states, and native iOS or Android screens. Handles UX review, hierarchy, layout, typography, color, motion, UX copy, accessibility, responsive behavior, edge cases, and capturing or documenting design systems (DESIGN.md, tokens). Also for making bland UI bolder, loud UI quieter, or ambitious visual effects. Not for backend-only or non-UI tasks.\"", "description: Execute the bundled web-interface design workflow when Design routes a task here or the user explicitly requests Impeccable. Supports new interfaces, redesigns, UX critiques, and focused refinements.", "scoped Impeccable discovery");
      operations.push("scoped-skill-discovery");
      text = mustReplace(text,
        "That base directory resolves every `.cursor/skills/impeccable/scripts/impeccable <verb>` command in this skill and its references, and `.cursor/skills/impeccable/scripts` is the fallback only when the runtime reports no base directory.",
        "That base directory resolves every `.cursor/skills/impeccable/scripts/impeccable <verb>` command in this skill and its references, and `.cursor/skills/impeccable/scripts` is the fallback only when the runtime reports no base directory. The plugin launcher requires Node.js 22 or newer and runs only the pinned, SHA-256-verified platform engine binary cached locally on demand. Download, checksum, and platform failures are diagnosed; unpinned downloads, self-updates, and external binary overrides are disabled.",
        "native engine launcher contract");
      text = mustReplace(
        text,
        "This skill gives you the tools and permission to make design",
        [
          "## Geldmacher Design host contract",
          "",
          "This bundled skill targets Grok Build (formerly Cursor), Codex, and Agent Plugins v1 clients. Grok Build invokes it as `/impeccable`; Codex invokes it as `$impeccable`; a generic standard client loads the bare `impeccable` skill name. The host key remains `cursor`. Before running any command, replace `<IMPECCABLE_SKILL_ROOT>` with the absolute directory containing this `SKILL.md`; never execute an unresolved placeholder. Runtime scripts derive the host from `IMPECCABLE_HOST`, then the native plugin-root variables, or the canonical Agent Plugins root manifest.",
          "",
          "Grok Build resolves the five bundled files under `../../agents/` as native agents. On Codex, read the matching canonical role prompt and spawn a fresh generic subagent with no forked conversation history and no model override: [asset producer](../../agents/impeccable-asset-producer.md), [documenter](../../agents/impeccable-documenter.md), [finish reviewer](../../agents/impeccable-finish-reviewer.md), [manual edit applier](../../agents/impeccable-manual-edit-applier.md), or [motion reviewer](../../agents/impeccable-motion-reviewer.md). Pass only the role input contract and task evidence. Agent Plugins v1 does not standardize native agents; use the corresponding `reference/degraded/` fallback there. If any other host exposes no subagent capability, use the same fallback and disclose the degradation.",
          "",
          "This skill gives you the tools and permission to make design",
        ].join("\n"),
        "SKILL dual-host contract",
      );
      operations.push("dual-host-provider-routing", "codex-generic-subagent-contract", "agent-plugin-provider-routing");
      text = mustReplace(
        text,
        "Utilities: `.cursor/skills/impeccable/scripts/impeccable pin <pin|unpin> <command>` creates or removes a standalone shortcut (relay stderr on error). For `hooks` or `doctor` (including questions about stale artifacts), load `reference/<name>.md`. Never repair `CONTEXT_STALE` drift as a side effect of design work (items marked `auto` fix on write).",
        "Utilities: Standalone shortcut installation is disabled in Geldmacher Design. Use the host-native Design or Impeccable skill invocation; update the vendored skill only through the plugin maintainer sync. For `hooks` or `doctor` (including questions about stale artifacts), load `reference/<name>.md`. Never repair `CONTEXT_STALE` drift as a side effect of design work. Auto-labeled migrations are proposals only and require explicit user authorization before editing.\n\n**Hooks:** `/impeccable hooks <on|off|status|ignore-rule|ignore-file|ignore-value|reset>` manages the design detector hook for this project. Load reference/hooks.md when the user invokes it. The registered Grok Build and Codex adapters own enforcement; this command changes only `.impeccable/` config.",
        "SKILL Pin / Unpin",
      );
      operations.push("redirect-standalone-installer");
    }
    if (relativePath === "reference/hooks.md") {
      text = mustReplace(
        text,
        "# /impeccable hooks\n",
        "# /impeccable hooks\n\n> Geldmacher Design integration: Grok Build (host key `cursor`) and Codex use plugin-registered host adapters. This command changes only `.impeccable/` config and never installs or edits a project-local hook manifest.\n",
        "hooks integration banner",
      );
      operations.push("replace-project-hook-installation-with-plugin-hook");
    }
    const updateRedirected = text.replaceAll("npx impeccable update", "the Design diagnose command");
    if (updateRedirected !== text) operations.push("disable-runtime-self-update");
    text = updateRedirected;
    const portable = portableMarkdown(text);
    if (portable !== text) operations.push("portable-dual-host-script-paths");
    text = portable;
  }

  return { text, operations };
}

export function transformAgentFile(original) {
  const text = portableMarkdown(original);
  return { text, operations: text === original ? [] : ["portable-dual-host-script-paths"] };
}

function normalizePatch(raw) {
  return raw
    .replaceAll("a/original-agents/", "a/agents/")
    .replaceAll("b/transformed-agents/", "b/agents/")
    .replaceAll("a/original-agents", "a/agents")
    .replaceAll("b/transformed-agents", "b/agents")
    .replaceAll("a/original/", "a/skills/impeccable/")
    .replaceAll("b/transformed/", "b/skills/impeccable/")
    .replaceAll("a/original", "a/skills/impeccable")
    .replaceAll("b/transformed", "b/skills/impeccable");
}

function diffDirectories(workspace) {
  const outputs = [
    spawnSync("git", ["diff", "--no-index", "--", "original", "transformed"], { cwd: workspace, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }),
    spawnSync("git", ["diff", "--no-index", "--", "original-agents", "transformed-agents"], { cwd: workspace, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 }),
  ];
  for (const output of outputs) {
    if (![0, 1].includes(output.status) || output.error) throw output.error || new Error(output.stderr || "Unable to generate transformation patch.");
  }
  return normalizePatch(outputs.map((output) => output.stdout || "").join(""));
}

export function buildVendorProjection({ source, gitSource = source, requireHead = true, pin: pinInput, workspace }) {
  const pin = validatePin(pinInput);
  const sourceRoot = resolve(source);
  const gitRoot = resolve(gitSource);
  assertEqual(git(gitRoot, ["rev-parse", pin.tag]), pin.tagObject, "tag object");
  assertEqual(git(gitRoot, ["rev-parse", `${pin.tag}^{commit}`]), pin.commit, "commit");
  if (requireHead) assertEqual(git(gitRoot, ["rev-parse", "HEAD"]), pin.commit, "checked-out commit");
  const tagType = git(gitRoot, ["cat-file", "-t", pin.tag]);
  if (tagType !== "tag" && tagType !== "commit") throw new Error(`Unsupported Git tag object type for ${pin.tag}: ${tagType}`);
  if (tagType === "commit") assertEqual(pin.tagObject, pin.commit, "lightweight tag object");
  if (tagType === "tag" && pin.tagObject === pin.commit) throw new Error(`Annotated tag ${pin.tag} must not share its commit SHA.`);

  const sourceSkill = join(sourceRoot, ".cursor", "skills", "impeccable");
  const sourceAgents = join(sourceRoot, ".cursor", "agents");
  if (!existsSync(sourceSkill) || !existsSync(sourceAgents)) throw new Error("Pinned Cursor build is missing the expected skill or agents directory.");
  for (const name of agentNames) if (!existsSync(join(sourceAgents, name))) throw new Error(`Pinned Cursor build is missing agent ${name}.`);

  const originalDir = join(workspace, "original");
  const transformedDir = join(workspace, "transformed");
  const originalAgentsDir = join(workspace, "original-agents");
  const transformedAgentsDir = join(workspace, "transformed-agents");
  cpSync(sourceSkill, originalDir, { recursive: true });
  cpSync(sourceSkill, transformedDir, { recursive: true });
  mkdirSync(originalAgentsDir, { recursive: true });
  mkdirSync(transformedAgentsDir, { recursive: true });
  for (const name of agentNames) {
    cpSync(join(sourceAgents, name), join(originalAgentsDir, name));
    cpSync(join(sourceAgents, name), join(transformedAgentsDir, name));
  }

  const changed = [];
  for (const file of walkRegularFiles(transformedDir)) {
    const relativePath = relative(transformedDir, file).split(sep).join("/");
    const originalPath = join(originalDir, relativePath);
    const before = readFileSync(originalPath, "utf8");
    const result = transformSkillFile(relativePath, before, pin.version);
    if (result.text !== before) {
      writeFileSync(file, result.text);
      changed.push({ path: `skills/impeccable/${relativePath}`, sourceSha256: sha256File(originalPath), vendoredSha256: sha256File(file), transformations: result.operations });
    }
  }
  for (const file of walkRegularFiles(transformedAgentsDir)) {
    const relativePath = relative(transformedAgentsDir, file).split(sep).join("/");
    const originalPath = join(originalAgentsDir, relativePath);
    const before = readFileSync(originalPath, "utf8");
    const result = transformAgentFile(before);
    if (result.text !== before) {
      writeFileSync(file, result.text);
      changed.push({ path: `agents/${relativePath}`, sourceSha256: sha256File(originalPath), vendoredSha256: sha256File(file), transformations: result.operations });
    }
  }

  const patchText = diffDirectories(workspace);
  const inventory = [];
  for (const file of walkRegularFiles(originalDir)) {
    const relativePath = relative(originalDir, file).split(sep).join("/");
    const target = join(transformedDir, relativePath);
    const transformation = changed.find((item) => item.path === `skills/impeccable/${relativePath}`);
    inventory.push({ source: `.cursor/skills/impeccable/${relativePath}`, destination: `skills/impeccable/${relativePath}`, sourceSha256: sha256File(file), vendoredSha256: sha256File(target), transformations: transformation?.transformations || [] });
  }
  for (const file of walkRegularFiles(originalAgentsDir)) {
    const relativePath = relative(originalAgentsDir, file).split(sep).join("/");
    const target = join(transformedAgentsDir, relativePath);
    const transformation = changed.find((item) => item.path === `agents/${relativePath}`);
    inventory.push({ source: `.cursor/agents/${relativePath}`, destination: `agents/${relativePath}`, sourceSha256: sha256File(file), vendoredSha256: sha256File(target), transformations: transformation?.transformations || [] });
  }
  const lock = {
    schemaVersion: 1,
    upstream: {
      name: pin.name,
      repository: pin.repository,
      tag: pin.tag,
      tagObject: pin.tagObject,
      commit: pin.commit,
      archive: { url: pin.archive.url, sha256: pin.archive.sha256 },
      license: { source: "LICENSE", destination: "upstream/LICENSE", sha256: sha256File(join(sourceRoot, "LICENSE")) },
    },
    import: {
      sourceDirectory: ".cursor/skills/impeccable",
      agentsDirectory: ".cursor/agents",
      transformations: [...transformations],
      patch: "upstream/patches/impeccable-plugin.patch",
      patchSha256: sha256Bytes(patchText),
      files: inventory.sort((a, b) => a.destination.localeCompare(b.destination)),
    },
  };
  return { originalDir, originalAgentsDir, transformedDir, transformedAgentsDir, patchText, lock, inventory: lock.import.files, changed, licensePath: join(sourceRoot, "LICENSE") };
}

function commandOutput(exec, file, args, options = {}) {
  try {
    const encoding = Object.hasOwn(options, "encoding") ? options.encoding : "utf8";
    return exec(file, args, { encoding, maxBuffer: options.maxBuffer ?? 32 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    if (error.code === "ENOENT") throw new Error(`${file} is required but was not found.`);
    throw new Error(`${file} ${args.join(" ")} failed: ${String(error.stderr || error.message).trim()}`);
  }
}

export function validateArchiveEntryName(name) {
  if (!name || name.includes("\\") || name.startsWith("/") || /^[A-Za-z]:/.test(name)) throw new Error(`Unsafe archive entry: ${name}`);
  const parts = name.split("/").filter(Boolean);
  if (parts.some((part) => part === "." || part === "..")) throw new Error(`Unsafe archive entry: ${name}`);
  return parts.join("/") + (name.endsWith("/") ? "/" : "");
}

export function verifyArchiveMatchesSource({ archive, source, exec = execFileSync }) {
  const listing = String(commandOutput(exec, "unzip", ["-Z1", archive]));
  const entries = listing.split(/\r?\n/).filter(Boolean).map(validateArchiveEntryName);
  if (new Set(entries).size !== entries.length) throw new Error("Archive contains duplicate normalized entries.");
  const modes = String(commandOutput(exec, "unzip", ["-Z", "-l", archive]));
  const relevantModes = new Map();
  for (const line of modes.split(/\r?\n/)) {
    const match = line.match(/^([dl-])[rwx-]{9}\s+.*?\s+(\.cursor\/(?:skills\/impeccable\/|agents\/)[^\s]+)$/);
    if (match) relevantModes.set(validateArchiveEntryName(match[2]), match[1]);
  }
  const sourceSkill = join(source, ".cursor", "skills", "impeccable");
  const expected = walkRegularFiles(sourceSkill).map((file) => `.cursor/skills/impeccable/${relative(sourceSkill, file).split(sep).join("/")}`);
  expected.push(...agentNames.map((name) => `.cursor/agents/${name}`));
  const archiveScope = entries.filter((entry) => !entry.endsWith("/") && (entry.startsWith(".cursor/skills/impeccable/") || agentNames.some((name) => entry === `.cursor/agents/${name}`)));
  const excluded = archiveScope.filter((entry) => Object.hasOwn(releaseArchiveExclusions, entry));
  const importableScope = archiveScope.filter((entry) => !Object.hasOwn(releaseArchiveExclusions, entry));
  if (JSON.stringify([...importableScope].sort()) !== JSON.stringify([...expected].sort())) throw new Error("Release archive vendored scope differs from the exact tag checkout.");
  for (const entry of excluded) {
    if (relevantModes.get(entry) !== "-") throw new Error(`Release archive exclusion is not a regular file: ${entry}`);
    const bytes = commandOutput(exec, "unzip", ["-p", archive, entry], { encoding: null, maxBuffer: 1024 * 1024 });
    if (sha256Bytes(bytes) !== releaseArchiveExclusions[entry]) throw new Error(`Release archive exclusion is not the known empty generated state: ${entry}`);
  }
  for (const entry of expected) {
    if (relevantModes.get(entry) !== "-") throw new Error(`Release archive entry is not a regular file: ${entry}`);
    const sourcePath = entry.startsWith(".cursor/skills/impeccable/")
      ? join(sourceSkill, entry.slice(".cursor/skills/impeccable/".length))
      : join(source, entry);
    const bytes = commandOutput(exec, "unzip", ["-p", archive, entry], { encoding: null, maxBuffer: 64 * 1024 * 1024 });
    if (sha256Bytes(bytes) !== sha256File(sourcePath)) throw new Error(`Release archive differs from tag checkout: ${entry}`);
  }
  return { files: expected.length, excluded: [...excluded].sort() };
}

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function renderNotice(pin) {
  return [
    "Geldmacher Design includes a modified, vendored Cursor build of Impeccable.",
    "",
    `Impeccable source: ${pin.repository}`,
    `Pinned tag: ${pin.tag}`,
    `Pinned commit: ${pin.commit}`,
    "License: Apache License 2.0 (see upstream/LICENSE)",
    "",
    "Modifications are limited to the closed technical transformation list in",
    "upstream/README.md. Exact hashes and the generated patch are recorded in",
    "upstream/impeccable.lock.json and upstream/patches/impeccable-plugin.patch.",
    "",
  ].join("\n");
}

function updateThirdPartyNotice(root, pin) {
  return readFileSync(join(root, "THIRD_PARTY_NOTICES.md"), "utf8")
    .replace(/- Source: https:\/\/github\.com\/pbakaus\/impeccable/, `- Source: ${pin.repository}`)
    .replace(/- Pinned release: `skill-v[^`]+`/, `- Pinned release: \`${pin.tag}\``);
}

function projectedModule(root, pin) {
  const module = JSON.parse(readFileSync(join(root, "modules", "impeccable.json"), "utf8"));
  module.version = pin.version;
  module.source.url = pin.repository;
  module.source.tag = pin.tag;
  module.source.commit = pin.commit;
  module.source.archiveSha256 = pin.archive.sha256;
  return module;
}

function projectedCapabilityIndex(root, impeccableModule) {
  return renderCapabilityIndex(loadModules(root).map(module =>
    module.id === "impeccable" ? impeccableModule : module));
}

function projectionOutputs(root, projection, pin, vendor) {
  const overlay = join(root, "overlays", "skills", "impeccable");
  const skill = join(projection, "skills", "impeccable");
  const agents = join(projection, "agents");
  cpSync(vendor.transformedDir, skill, { recursive: true });
  cpSync(vendor.transformedAgentsDir, agents, { recursive: true });
  if (existsSync(overlay)) cpSync(overlay, skill, { recursive: true });
  mkdirSync(join(projection, "upstream", "patches"), { recursive: true });
  mkdirSync(join(projection, "modules"), { recursive: true });
  mkdirSync(join(projection, "skills", "design", "references"), { recursive: true });
  cpSync(vendor.licensePath, join(projection, "upstream", "LICENSE"));
  writeJson(join(projection, "upstream", "impeccable.lock.json"), vendor.lock);
  writeFileSync(join(projection, "upstream", "patches", "impeccable-plugin.patch"), vendor.patchText);
  writeJson(join(projection, "upstream", "impeccable.pin.json"), pin);
  writeFileSync(join(projection, "upstream", "NOTICE"), renderNotice(pin));
  writeFileSync(join(projection, "THIRD_PARTY_NOTICES.md"), updateThirdPartyNotice(root, pin));
  const module = projectedModule(root, pin);
  writeJson(join(projection, "modules", "impeccable.json"), module);
  writeFileSync(join(projection, "skills", "design", "references", "capabilities.md"), projectedCapabilityIndex(root, module));
  mkdirSync(join(projection, "docs"), { recursive: true });
  writeFileSync(join(projection, "docs", "commands.md"), renderCommandReference({ skillRoot: skill, version: pin.version }));
}

export const candidateDestinations = Object.freeze([
  "THIRD_PARTY_NOTICES.md",
  "docs/commands.md",
  ...agentNames.map((name) => `agents/${name}`),
  "modules/impeccable.json",
  "skills/design/references/capabilities.md",
  "skills/impeccable",
  "upstream/LICENSE",
  "upstream/NOTICE",
  "upstream/impeccable.lock.json",
  "upstream/impeccable.pin.json",
  "upstream/patches/impeccable-plugin.patch",
]);

function copyPath(source, destination) {
  const stat = lstatSync(source);
  if (stat.isSymbolicLink()) throw new Error(`Refusing to copy symlink: ${source}`);
  mkdirSync(dirname(destination), { recursive: true });
  if (stat.isDirectory()) cpSync(source, destination, { recursive: true });
  else if (stat.isFile()) {
    writeFileSync(destination, readFileSync(source), { mode: stat.mode & 0o777 });
    chmodSync(destination, stat.mode & 0o777);
  } else throw new Error(`Refusing to copy non-regular path: ${source}`);
}

function repositoryPatch(root, projection, workspace) {
  const before = join(workspace, "before");
  const after = join(workspace, "after");
  for (const destination of candidateDestinations) {
    const current = join(root, destination);
    const projected = join(projection, destination);
    if (existsSync(current)) copyPath(current, join(before, destination));
    copyPath(projected, join(after, destination));
  }
  const diff = spawnSync("git", ["diff", "--no-index", "--binary", "--", "before", "after"], { cwd: workspace, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  if (![0, 1].includes(diff.status) || diff.error) throw diff.error || new Error(diff.stderr || "Unable to generate candidate repository patch.");
  return String(diff.stdout || "")
    .replaceAll("a/before/", "a/")
    .replaceAll("b/after/", "b/")
    .replaceAll("a/before", "a")
    .replaceAll("b/after", "b");
}

export function createCandidateFromInputs({ root = pluginRoot, source, gitSource = source, requireHead = true, archive, pin: pinInput, engineDirectory, createdAt = new Date().toISOString(), exec = execFileSync }) {
  const pin = validatePin(pinInput);
  const approved = readPin(root);
  if (compareVersions(pin.version, approved.version) <= 0) throw new Error(`Candidate ${pin.tag} must be newer than approved pin ${approved.tag}.`);
  if (sha256File(archive) !== pin.archive.sha256) throw new Error("Release archive SHA-256 differs from candidate provenance.");
  verifyArchiveMatchesSource({ archive, source, exec });

  const candidatesRoot = join(root, ".build", "impeccable-candidates");
  mkdirSync(candidatesRoot, { recursive: true });
  const workspace = mkdtempSync(join(candidatesRoot, ".prepare-"));
  try {
    const vendorWorkspace = join(workspace, "vendor");
    mkdirSync(vendorWorkspace);
    const vendor = buildVendorProjection({ source, gitSource, requireHead, pin, workspace: vendorWorkspace });
    const projection = join(workspace, "projection");
    projectionOutputs(root, projection, pin, vendor);
    if (!engineDirectory) throw new Error("Engine inputs are required for a native candidate.");
    for (const platform of enginePlatforms) {
      const [os, arch] = platform.split("-");
      resolveEngine(projection, { platform: os === "windows" ? "win32" : os, arch, cacheRoot: engineDirectory, allowDownload: false });
    }
    vendor.lock.import.files.sort((a, b) => a.destination.localeCompare(b.destination));
    writeJson(join(projection, "upstream/impeccable.lock.json"), vendor.lock);
    const declaredVersion = readFileSync(join(projection, "skills/impeccable/scripts/VERSION"), "utf8").trim();
    assertEqual(declaredVersion, pin.engine.version, "Skill engine VERSION");
    verifyEngineChecksums(join(projection, "skills/impeccable"), pin.engine);
    verifyCandidateRuntime(root, projection, candidateDestinations, { engineCacheDir: engineDirectory });
    const baseline = Object.fromEntries(candidateDestinations.map((destination) => [destination, hashPath(join(root, destination))]));
    const outputs = Object.fromEntries(candidateDestinations.map((destination) => [destination, {
      type: statSync(join(projection, destination)).isDirectory() ? "directory" : "file",
      sha256: hashPath(join(projection, destination)),
    }]));
    const repositoryPatchText = repositoryPatch(root, projection, workspace);
    const identity = {
      schema: 1,
      basePinSha256: sha256File(join(root, "upstream", "impeccable.pin.json")),
      baseline,
      upstream: { version: pin.version, tag: pin.tag, tagObject: pin.tagObject, commit: pin.commit, archiveSha256: pin.archive.sha256 },
      inventorySha256: sha256Bytes(canonicalJson(vendor.inventory)),
      transformationPatchSha256: vendor.lock.import.patchSha256,
      repositoryPatchSha256: sha256Bytes(repositoryPatchText),
      outputs,
    };
    const candidateId = `iu-${sha256Bytes(canonicalJson(identity)).slice(0, 16)}`;
    const manifest = { schema: 1, kind: "impeccable-update-candidate", candidateId, createdAt, identity };
    writeJson(join(workspace, "candidate.json"), manifest);
    writeFileSync(join(workspace, "repository.patch"), repositoryPatchText);
    const destination = join(candidatesRoot, candidateId);
    if (existsSync(destination)) {
      const existing = JSON.parse(readFileSync(join(destination, "candidate.json"), "utf8"));
      if (existing.candidateId !== candidateId || canonicalJson(existing.identity) !== canonicalJson(identity)) throw new Error(`Candidate id collision at ${candidateId}.`);
      rmSync(workspace, { recursive: true, force: true });
      return { candidateId, path: destination, reused: true, files: vendor.inventory.length };
    }
    renameSync(workspace, destination);
    return { candidateId, path: destination, reused: false, files: vendor.inventory.length };
  } catch (error) {
    if (existsSync(workspace)) rmSync(workspace, { recursive: true, force: true });
    throw error;
  }
}

function validateCandidate(root, candidateId) {
  if (!/^iu-[0-9a-f]{16}$/.test(candidateId)) throw new Error("Candidate id must match iu-<16 lowercase hex>.");
  const candidatesRoot = join(root, ".build", "impeccable-candidates");
  const directory = resolve(candidatesRoot, candidateId);
  if (!inside(candidatesRoot, directory) || dirname(directory) !== resolve(candidatesRoot)) throw new Error("Candidate path escapes the candidate root.");
  const stat = lstatSync(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("Candidate must be a physical directory.");
  const manifest = JSON.parse(readFileSync(join(directory, "candidate.json"), "utf8"));
  if (manifest.schema !== 1 || manifest.kind !== "impeccable-update-candidate" || manifest.candidateId !== candidateId) throw new Error("Candidate manifest identity is invalid.");
  const recomputed = `iu-${sha256Bytes(canonicalJson(manifest.identity)).slice(0, 16)}`;
  if (recomputed !== candidateId) throw new Error("Candidate manifest hash does not match its id.");
  if (JSON.stringify(Object.keys(manifest.identity.outputs).sort()) !== JSON.stringify([...candidateDestinations].sort())) throw new Error("Candidate output inventory is incomplete.");
  return { directory, manifest };
}

export function applyCandidate({ root = pluginRoot, candidateId, failAfter = Number.POSITIVE_INFINITY } = {}) {
  const { directory, manifest } = validateCandidate(root, candidateId);
  const projection = join(directory, "projection");
  if (sha256File(join(root, "upstream", "impeccable.pin.json")) !== manifest.identity.basePinSha256) throw new Error("Approved pin drifted after candidate preparation.");
  for (const destination of candidateDestinations) {
    if (hashPath(join(root, destination)) !== manifest.identity.baseline[destination]) throw new Error(`Candidate baseline drift: ${destination}`);
    if (hashPath(join(projection, destination)) !== manifest.identity.outputs[destination].sha256) throw new Error(`Candidate projection drift: ${destination}`);
  }
  if (sha256File(join(directory, "repository.patch")) !== manifest.identity.repositoryPatchSha256) throw new Error("Candidate repository patch drifted.");
  for (const destination of candidateDestinations) {
    if (hashPath(join(directory, "before", destination)) !== manifest.identity.baseline[destination]) throw new Error(`Candidate backup drift: ${destination}`);
  }

  readPin(projection);
  verifyCandidateRuntime(root, projection, candidateDestinations);
  const transaction = mkdtempSync(join(directory, ".apply-"));
  const backup = join(transaction, "backup");
  const staged = join(transaction, "staged");
  const applied = [];
  try {
    for (const destination of candidateDestinations) {
      const current = join(root, destination);
      if (existsSync(current)) copyPath(current, join(backup, destination));
      copyPath(join(projection, destination), join(staged, destination));
    }
    for (const destination of candidateDestinations) {
      const current = join(root, destination);
      applied.push(destination);
      rmSync(current, { recursive: true, force: true });
      copyPath(join(staged, destination), current);
      if (applied.length >= failAfter) throw new Error("Injected candidate apply failure.");
    }
  } catch (error) {
    const rollbackErrors = [];
    for (const destination of [...applied].reverse()) {
      try {
        const current = join(root, destination);
        rmSync(current, { recursive: true, force: true });
        const previous = join(backup, destination);
        if (existsSync(previous)) copyPath(previous, current);
      } catch (rollbackError) {
        rollbackErrors.push(`${destination}: ${rollbackError.message}`);
      }
    }
    rmSync(transaction, { recursive: true, force: true });
    if (rollbackErrors.length) throw new Error(`${error.message} Rollback failed: ${rollbackErrors.join("; ")}`);
    throw error;
  }
  rmSync(transaction, { recursive: true, force: true });
  return { candidateId, applied: [...candidateDestinations] };
}

function verifyEngineChecksums(skillDir, engine) {
  const checksumPath = join(skillDir, "scripts/engine-checksums.txt");
  const parsed = Object.fromEntries(
    readFileSync(checksumPath, "utf8")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#"))
      .map((line) => {
        const [version, name, sha256] = line.split(/\s+/);
        return [name, { version, sha256 }];
      }),
  );
  for (const platform of enginePlatforms) {
    const entry = parsed[engineFile(platform)];
    assertEqual(entry?.version, engine.version, `Skill engine checksum version (${platform})`);
    assertEqual(entry?.sha256, engine.assets[platform].sha256, `Skill engine checksum (${platform})`);
  }
}

export function syncPinned({ root = pluginRoot, source, archive, apply = false, replace = false } = {}) {
  const pin = readPin(root);
  assertEqual(sha256File(archive), pin.archive.sha256, "release archive SHA-256");
  verifyArchiveMatchesSource({ archive, source });
  const workspace = mkdtempSync(join(tmpdir(), "geldmacher-design-sync-"));
  try {
    const vendor = buildVendorProjection({ source, pin, workspace });
    const declaredVersion = readFileSync(join(vendor.transformedDir, "scripts/VERSION"), "utf8").trim();
    assertEqual(declaredVersion, pin.engine.version, "Skill engine VERSION");
    verifyEngineChecksums(vendor.transformedDir, pin.engine);
    vendor.lock.import.files.sort((a, b) => a.destination.localeCompare(b.destination));
    const overlay = join(root, "overlays", "skills", "impeccable");
    if (existsSync(overlay)) cpSync(overlay, vendor.transformedDir, { recursive: true });
    const commandReference = renderCommandReference({ skillRoot: vendor.transformedDir, version: pin.version });
    const capabilityIndex = projectedCapabilityIndex(root, projectedModule(root, pin));
    if (!apply) return { mode: "verified", pin, files: vendor.inventory.length, transformed: vendor.changed.length };
    const skillTarget = join(root, "skills", "impeccable");
    const agentsTarget = join(root, "agents");
    if ((existsSync(skillTarget) || existsSync(agentsTarget)) && !replace) throw new Error("Vendored targets already exist. Re-run with --replace after reviewing the generated upstream change.");
    if (replace) {
      rmSync(skillTarget, { recursive: true, force: true });
      for (const name of agentNames) rmSync(join(agentsTarget, name), { force: true });
    }
    cpSync(vendor.transformedDir, skillTarget, { recursive: true });
    cpSync(vendor.transformedAgentsDir, agentsTarget, { recursive: true });
    mkdirSync(join(root, "upstream", "patches"), { recursive: true });
    writeFileSync(join(root, "upstream", "patches", "impeccable-plugin.patch"), vendor.patchText);
    cpSync(vendor.licensePath, join(root, "upstream", "LICENSE"));
    writeJson(join(root, "upstream", "impeccable.lock.json"), vendor.lock);
    mkdirSync(join(root, "docs"), { recursive: true });
    writeFileSync(join(root, "docs", "commands.md"), commandReference);
    mkdirSync(join(root, "skills", "design", "references"), { recursive: true });
    writeFileSync(join(root, "skills", "design", "references", "capabilities.md"), capabilityIndex);
    return { mode: "imported", pin, files: vendor.inventory.length, transformed: vendor.changed.length };
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}

function cmdCheckoutUsesCrlf(attributes) {
  let enabled = false;
  for (const rawLine of String(attributes).split("\n")) {
    const line = rawLine.replace(/\r$/, "").trim();
    if (!line || line.startsWith("#")) continue;
    const tokens = line.split(/[ \t]+/);
    if (tokens[0] !== "*.cmd") continue;
    const attrs = new Set(tokens.slice(1));
    if (attrs.has("-text") || attrs.has("eol=lf") || attrs.has("-eol")) enabled = false;
    else if (attrs.has("eol=crlf")) enabled = true;
  }
  return enabled;
}

function checkoutCrlf(bytes) {
  const input = Buffer.from(bytes);
  let extra = 0;
  for (let index = 0; index < input.length; index += 1) {
    if (input[index] === 0x0a && (index === 0 || input[index - 1] !== 0x0d)) extra += 1;
  }
  if (extra === 0) return input;
  const output = Buffer.alloc(input.length + extra);
  let cursor = 0;
  for (let index = 0; index < input.length; index += 1) {
    if (input[index] === 0x0a && (index === 0 || input[index - 1] !== 0x0d)) output[cursor++] = 0x0d;
    output[cursor++] = input[index];
  }
  return output;
}

function taggedCmdCheckoutUsesCrlf(repository, commit) {
  try {
    const attributes = commandOutput(execFileSync, "git", ["-C", repository, "cat-file", "blob", `${commit}:.gitattributes`], { encoding: null, maxBuffer: 1024 * 1024 });
    return cmdCheckoutUsesCrlf(Buffer.from(attributes).toString("utf8"));
  } catch (error) {
    if (/path '.gitattributes' does not exist/.test(String(error.message))) return false;
    throw error;
  }
}

export function materializeGitSource(repository, commit, destination) {
  const cmdCrlf = taggedCmdCheckoutUsesCrlf(repository, commit);
  const requested = [
    ".cursor/skills/impeccable",
    ...agentNames.map((name) => `.cursor/agents/${name}`),
    "LICENSE",
  ];
  const listing = commandOutput(execFileSync, "git", ["-C", repository, "ls-tree", "-r", "-z", "--full-tree", commit, "--", ...requested], { encoding: null });
  const seen = new Set();
  for (const rawRecord of Buffer.from(listing).toString("utf8").split("\0").filter(Boolean)) {
    const tab = rawRecord.indexOf("\t");
    if (tab < 0) throw new Error("Unexpected Git tree record while materializing the candidate.");
    const [mode, type, object] = rawRecord.slice(0, tab).split(" ");
    const path = validateArchiveEntryName(rawRecord.slice(tab + 1));
    const allowed = path === "LICENSE"
      || path.startsWith(".cursor/skills/impeccable/")
      || agentNames.some((name) => path === `.cursor/agents/${name}`);
    if (!allowed || type !== "blob" || !["100644", "100755"].includes(mode)) throw new Error(`Unsupported Git tree entry in Impeccable candidate: ${path}`);
    if (seen.has(path)) throw new Error(`Duplicate Git tree entry in Impeccable candidate: ${path}`);
    seen.add(path);
    const blob = commandOutput(execFileSync, "git", ["-C", repository, "cat-file", "blob", object], { encoding: null, maxBuffer: 64 * 1024 * 1024 });
    const bytes = cmdCrlf && path.endsWith(".cmd") ? checkoutCrlf(blob) : blob;
    const output = join(destination, path);
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, bytes, { mode: mode === "100755" ? 0o755 : 0o644 });
  }
  for (const required of ["LICENSE", ".cursor/skills/impeccable/SKILL.md", ...agentNames.map((name) => `.cursor/agents/${name}`)]) {
    if (!seen.has(required)) throw new Error(`Pinned Git tree is missing required entry: ${required}`);
  }
}

export async function prepareCandidate({ root = pluginRoot, tag, fromWorkingTree = false, fetchImpl = globalThis.fetch, token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "" } = {}) {
  const parsed = parseSkillTag(tag);
  if (!parsed) throw new Error("--to must be a stable Impeccable skill tag.");
  const approved = readPin(root);
  const conflicts = commandOutput(execFileSync, "git", ["-C", root, "status", "--porcelain=v1", "-z", "--untracked-files=all", "--ignored", "--", ...candidateDestinations]);
  if (String(conflicts).trim() && !fromWorkingTree) throw new Error(`Local changes conflict with the update inventory: ${String(conflicts).split("\0").filter(Boolean).join("; ")}. Review local work and use --from-working-tree to prepare against its current bytes.`);
  if (compareVersions(parsed.version, approved.version) <= 0) throw new Error(`Target ${tag} must be newer than approved pin ${approved.tag}.`);
  if (typeof fetchImpl !== "function") throw new Error("Global fetch is unavailable.");
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "geldmacher-design-impeccable-maintainer/1", "X-GitHub-Api-Version": "2022-11-28" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const releaseResponse = await fetchImpl(`https://api.github.com/repos/pbakaus/impeccable/releases/tags/${encodeURIComponent(tag)}`, { headers });
  if (!releaseResponse?.ok) throw new Error(`GitHub release lookup failed with status ${releaseResponse?.status || "unknown"}.`);
  const release = await releaseResponse.json();
  if (release.draft || release.prerelease || release.tag_name !== tag) throw new Error("Target release is not the requested stable skill release.");
  const asset = release.assets?.find((item) => item?.name === approved.archive.name);
  const expectedArchiveUrl = `${approved.repository}/releases/download/${tag}/${approved.archive.name}`;
  if (asset?.browser_download_url !== expectedArchiveUrl) throw new Error("Target release has no canonical upstream archive.");

  const networkWorkspace = mkdtempSync(join(tmpdir(), "geldmacher-design-upstream-"));
  try {
    const repository = join(networkWorkspace, "repository.git");
    const source = join(networkWorkspace, "source");
    commandOutput(execFileSync, "git", ["-c", "init.templateDir=", "init", "--bare", "--quiet", repository]);
    commandOutput(execFileSync, "git", ["-C", repository, "remote", "add", "origin", approved.repository]);
    commandOutput(execFileSync, "git", ["-C", repository, "fetch", "--quiet", "--depth=1", "origin", `refs/tags/${tag}:refs/tags/${tag}`]);
    const tagType = git(repository, ["cat-file", "-t", tag]);
    if (tagType !== "tag" && tagType !== "commit") throw new Error(`Target ${tag} must be an annotated or lightweight commit tag.`);
    const tagObject = git(repository, ["rev-parse", tag]);
    const commit = git(repository, ["rev-parse", `${tag}^{commit}`]);
    if (tagType === "commit") assertEqual(tagObject, commit, "lightweight tag object");
    if (tagType === "tag" && tagObject === commit) throw new Error(`Annotated tag ${tag} must not share its commit SHA.`);
    materializeGitSource(repository, commit, source);
    const archiveResponse = await fetchImpl(asset.browser_download_url, { headers: { "User-Agent": headers["User-Agent"] } });
    if (!archiveResponse?.ok) throw new Error(`Release archive download failed with status ${archiveResponse?.status || "unknown"}.`);
    const archive = join(networkWorkspace, approved.archive.name);
    writeFileSync(archive, Buffer.from(await archiveResponse.arrayBuffer()));
    const engineDirectory = join(networkWorkspace, "engine");
    const versionFile = join(source, ".cursor/skills/impeccable/scripts/VERSION");
    if (!existsSync(versionFile)) throw new Error("Upstream native engine VERSION is missing.");
    const engine = await prepareEngine({ version: readFileSync(versionFile, "utf8").trim(), repository, directory: engineDirectory, fetchImpl, headers });
    const pin = validatePin({
      ...approved,
      schemaVersion: 2,
      engine,
      version: parsed.version,
      tag,
      tagObject,
      commit,
      archive: { name: approved.archive.name, url: asset.browser_download_url, sha256: sha256File(archive) },
    });
    return createCandidateFromInputs({ root, source, gitSource: repository, requireHead: false, archive, pin, engineDirectory });
  } finally {
    rmSync(networkWorkspace, { recursive: true, force: true });
  }
}
