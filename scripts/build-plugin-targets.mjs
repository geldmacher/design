#!/usr/bin/env node
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import YAML from "yaml";
import { readPin } from "./lib/impeccable-maintenance.mjs";

const defaultRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const plugin = "geldmacher-design";
const nativeShared = [
  "agents",
  "assets/logo.svg",
  "docs/installation.md",
  "LICENSE",
  "modules/design-core.json",
  "modules/impeccable.json",
  "modules/motion.json",
  "scripts/design-cli.mjs",
  "skills/design",
  "skills/impeccable",
  "skills/motion",
  "src",
  "THIRD_PARTY_NOTICES.md",
];
const allowed = {
  cursor: [
    ".cursor-plugin/plugin.json",
    ...nativeShared,
    "mcp.json",
    "hooks/cursor-hooks.json",
    "hooks/impeccable-plugin-hook.mjs",
  ],
  codex: [
    ".codex-plugin",
    ...nativeShared,
    "mcp.json",
    "hooks/hooks.json",
    "hooks/impeccable-codex-hook.mjs",
  ],
  opencode: [
    ".opencode-plugin/plugin.json",
    ...nativeShared,
    "mcp.json",
  ],
  "agent-plugin": [
    "LICENSE",
    "modules/design-core.json",
    "modules/impeccable.json",
    "modules/motion.json",
    "skills/design",
    "skills/impeccable",
    "skills/motion",
    "src",
    "THIRD_PARTY_NOTICES.md",
  ],
};
const developmentRoots = [".agents", ".build", ".cursor", ".git", "node_modules", "test", "tests", "upstream", "overlays"];
const repositoryOutput = join(defaultRoot, ".build", "plugins");
const temporaryOutputs = new Map();

function inside(base, path) {
  const item = relative(resolve(base), resolve(path));
  return item === "" || (item !== ".." && !item.startsWith(`..${sep}`) && !item.startsWith(sep));
}

function lstatExists(path) {
  try {
    lstatSync(path);
    return true;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

function rejectExistingSymlinkSegments(anchor, candidate) {
  let cursor = resolve(anchor);
  for (const part of relative(cursor, resolve(candidate)).split(sep).filter(Boolean)) {
    cursor = join(cursor, part);
    if (!lstatExists(cursor)) break;
    if (lstatSync(cursor).isSymbolicLink()) throw new Error(`target output crosses a symlink: ${cursor}`);
  }
}

function assertSafeBuildOutput(outputRoot) {
  const output = resolve(outputRoot);
  if (output === resolve(repositoryOutput)) {
    rejectExistingSymlinkSegments(defaultRoot, output);
    const existingAncestor = lstatExists(output) ? output : lstatExists(dirname(output)) ? dirname(output) : defaultRoot;
    if (!inside(realpathSync(defaultRoot), realpathSync(existingAncestor))) throw new Error("repository target output escapes its canonical root");
    return output;
  }

  const workspace = temporaryOutputs.get(output);
  if (!workspace) {
    throw new Error("target output must be the repository .build/plugins path or an owned build workspace targets path");
  }
  const temporaryRoot = resolve(tmpdir());
  if (!inside(temporaryRoot, workspace) || dirname(workspace) !== temporaryRoot || !/^geldmacher-design-build-[A-Za-z0-9_-]+$/.test(relative(temporaryRoot, workspace))) {
    throw new Error("temporary target workspace is not a direct owned child of the operating-system temp directory");
  }
  if (output !== join(workspace, "targets")) throw new Error("temporary target output must be the owned workspace targets directory");
  if (!lstatExists(workspace) || !lstatSync(workspace).isDirectory() || lstatSync(workspace).isSymbolicLink()) {
    throw new Error("temporary target workspace must remain a physical directory");
  }
  if (!inside(realpathSync(temporaryRoot), realpathSync(workspace))) throw new Error("temporary target workspace escapes the operating-system temp directory");
  rejectExistingSymlinkSegments(workspace, output);
  return output;
}

export function createTargetBuildWorkspace() {
  const workspace = mkdtempSync(join(tmpdir(), "geldmacher-design-build-"));
  const targets = join(workspace, "targets");
  temporaryOutputs.set(resolve(targets), resolve(workspace));
  return { workspace, targets };
}

export function removeTargetBuildWorkspace(buildWorkspace) {
  const workspace = resolve(buildWorkspace?.workspace || "");
  const targets = resolve(buildWorkspace?.targets || "");
  if (temporaryOutputs.get(targets) !== workspace || targets !== join(workspace, "targets")) {
    throw new Error("refusing to remove an unowned build workspace");
  }
  temporaryOutputs.delete(targets);
  if (!lstatExists(workspace) || lstatSync(workspace).isSymbolicLink() || !lstatSync(workspace).isDirectory()) {
    throw new Error("refusing to remove a missing or non-physical build workspace");
  }
  rmSync(workspace, { recursive: true, force: true });
}

function copyRegular(source, destination, sourceRoot = defaultRoot) {
  const stat = lstatSync(source);
  if (stat.isSymbolicLink()) throw new Error(`target source may not be a symlink: ${relative(sourceRoot, source)}`);
  if (stat.isDirectory()) {
    mkdirSync(destination, { recursive: true, mode: stat.mode & 0o777 });
    for (const entry of readdirSync(source).sort()) copyRegular(join(source, entry), join(destination, entry), sourceRoot);
    return;
  }
  if (!stat.isFile()) throw new Error(`target source must be a regular file: ${relative(sourceRoot, source)}`);
  mkdirSync(dirname(destination), { recursive: true });
  writeFileSync(destination, readFileSync(source), { mode: stat.mode & 0o777 });
  chmodSync(destination, stat.mode & 0o777);
}

function copyAllowed(destination, item, sourceRoot) {
  const source = resolve(sourceRoot, item);
  const output = resolve(destination, item);
  if (!inside(sourceRoot, source) || !inside(destination, output)) throw new Error(`target path escapes its root: ${item}`);
  if (!existsSync(source)) throw new Error(`target source is missing: ${item}`);
  copyRegular(source, output, sourceRoot);
}

function files(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`built target contains a symlink: ${relative(directory, path)}`);
    return entry.isDirectory() ? files(path) : [path];
  }).sort();
}

function writeJson(path, value) {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function packageThirdPartyProvenance(destination, sourceRoot, impeccablePin) {
  const motionPin = JSON.parse(readFileSync(join(sourceRoot, "upstream/motion.pin.json"), "utf8"));
  copyRegular(join(sourceRoot, "upstream/motion-license.json"), join(destination, "licenses/motion-license.json"), sourceRoot);
  copyRegular(join(sourceRoot, "upstream/motion.pin.json"), join(destination, "licenses/motion-pin.json"), sourceRoot);
  const licensePath = join(destination, "licenses", "impeccable-apache-2.0.txt");
  copyRegular(join(sourceRoot, "upstream", "LICENSE"), licensePath, sourceRoot);
  copyRegular(join(sourceRoot, "upstream", "impeccable.pin.json"), join(destination, "licenses/impeccable-pin.json"), sourceRoot);
  writeFileSync(join(destination, "THIRD_PARTY_NOTICES.md"), [
    "# Third-party notices",
    "",
    "## Impeccable",
    "",
    "- Project: Impeccable",
    `- Source: ${impeccablePin.repository}`,
    `- Pinned release: \`${impeccablePin.tag}\``,
    "- License: Apache License 2.0",
    "- Packaged license: `licenses/impeccable-apache-2.0.txt`",
    "",
    "The packaged `modules/impeccable.json` records the pinned archive SHA-256 used by runtime status and diagnostics. The source repository retains the complete imported-file inventory, closed transformation list, generated patch, and validation schema; those development-only records are not runtime package dependencies.",
    "",
    "The MIT license at the package root applies to the Geldmacher wrapper only. It does not replace Impeccable's Apache-2.0 terms.",
    "",
    "## Motion AI Kit",
    "",
    `- Source: ${motionPin.repository}`,
    `- Pinned commit: ${motionPin.commit}`,
    "- Upstream declares MIT in its plugin and installer manifests; their original declarations and author information are retained in `licenses/motion-license.json`.",
    "- No standalone upstream license text was present in the archive. `licenses/motion-pin.json` binds the imported source; the hosted MCP is independently operated and not pinned.",
    "",
  ].join("\n"));
}

function narrowModules(destination, host) {
  const motionPath = join(destination, "modules", "motion.json");
  const motion = JSON.parse(readFileSync(motionPath, "utf8"));
  delete motion.$schema;
  if (host === "agent-plugin") motion.contributes.mcpServers = [];
  writeJson(motionPath, motion);
  const designPath = join(destination, "modules", "design-core.json");
  const design = JSON.parse(readFileSync(designPath, "utf8"));
  const impeccablePath = join(destination, "modules", "impeccable.json");
  const impeccable = JSON.parse(readFileSync(impeccablePath, "utf8"));
  if (host === "agent-plugin" || host === "opencode") {
    design.contributes.hooks = [];
    design.contributes.scripts = [
      "skills/design/scripts/design-cli.mjs",
      "skills/design/scripts/review-scope.mjs",
      ...(host === "opencode" ? ["scripts/design-cli.mjs"] : []),
    ];
    if (host === "agent-plugin") impeccable.contributes.agents = [];
  } else if (host === "cursor" || host === "codex") {
    design.contributes.hooks = [host === "cursor" ? "hooks/cursor-hooks.json" : "hooks/hooks.json"];
    design.contributes.scripts = [
      "skills/design/scripts/design-cli.mjs",
      "skills/design/scripts/review-scope.mjs",
      "scripts/design-cli.mjs",
      host === "cursor" ? "hooks/impeccable-plugin-hook.mjs" : "hooks/impeccable-codex-hook.mjs",
    ];
  } else {
    throw new Error(`Unknown module host: ${host}`);
  }
  delete design.$schema;
  delete impeccable.$schema;
  writeJson(designPath, design);
  writeJson(impeccablePath, impeccable);
}

function replaceRequired(source, search, replacement, label) {
  // Projection anchors are authored with LF; normalize Windows CRLF checkouts first.
  const normalized = source.replace(/\r\n/g, "\n");
  if (normalized.split(search).length !== 2) throw new Error(`portable skill projection anchor must occur exactly once: ${label}`);
  return normalized.replace(search, replacement);
}

const portableImpeccableTransforms = [
  { path: "reference/new-work-comp.md", label: "native engine plate production", search: "With parallel subagents, spawn the shipped asset producer (`impeccable-asset-producer`; `impeccable_asset_producer` in codex; `/impeccable-asset-producer` in Cursor; on GitHub Copilot say \"Use the impeccable-asset-producer agent\") with the spec path and let it produce them all; without subagents, produce them here.", replacement: "Load [degraded/asset-producer.md](degraded/asset-producer.md) and produce the plates inline using the spec path." },
  {
    path: "reference/new-work-world.md",
    label: "new-work asset producer",
    search: "With parallel subagents, fan out one agent per card: each spawn is the shipped asset producer with a single-comp packet, that card's fields, its world's card images when the NEXT line names them, PRODUCT.md, the shared frame, the path to visualize.md for its comp discipline, the COMPS section of the MODE RULES block copied verbatim (the subagent never sees the roll's output), and the card's declared path, up to four in flight. Regenerate inline any slot still empty when its agent returns; drop without ceremony any slot still empty when the user answers. No other supervision is owed. Without parallel subagents, generate in the main thread after serving, same order, and let the harness's own generation display carry the progress; the wait for the answer follows the last file.",
    replacement: "Generate every comp inline after serving, in the same reading order. Load [degraded/asset-producer.md](degraded/asset-producer.md) and [visualize.md](visualize.md), then follow that bundled role contract for each card using its fields, its world's card images when the NEXT line names them, PRODUCT.md, the shared frame, the COMPS section of the MODE RULES block, and the card's declared path; the wait for the answer follows the last file. A slot still empty when the user answers is dropped without ceremony.",
  },
  {
    path: "reference/new-work.md",
    label: "new-work documenter declaration",
    search: "On a new or replacement world, DESIGN.md is written at finish, from the built world, by the shipped documenter (section 7);",
    replacement: "On a new or replacement world, DESIGN.md is written at finish, from the built world, by following the bundled [degraded/documenter.md](degraded/documenter.md) role contract inline (section 7);",
  },
  {
    path: "reference/new-work.md",
    label: "new-work finish reviewer",
    search: "Then spawn the shipped finish reviewer, `impeccable-finish-reviewer` (`impeccable_finish_reviewer` in codex; `/impeccable-finish-reviewer` in Cursor; on GitHub Copilot say \"Use the impeccable-finish-reviewer agent\"), with the original request, confirmed answers, the artifact path, the screenshot paths, the direction contract, existing hook findings, the QUALITY BAR card and approved comp paths (a code-led build has no approved comp; the chosen decision comp rides in that slot as the critique reference, named as such), on a comp-led build the build state (`.impeccable/build/state.json`), the spec, and the diff directories (`.impeccable/review/diff/hero/` and `.impeccable/review/diff/final/`, whose side-by-side, heatmap, region pairs, and `report.json` are the fidelity evidence), the craft-floor reference path, one line saying whether the build was code-led and whether image generation existed, and on a native platform the platform reference path(s), [ios.md](ios.md) / [android.md](android.md), both on adaptive, plus one line saying no detector ran, so the reviewer judges in the platform's conventions rather than the web's. The reviewer has no browser; screenshots you fail to pass are checks it cannot run. Never read the shipped agents' definition files before spawning; the harness loads them at spawn, and you owe only the input packet. Wait on any agent with one long timeout rather than a loop of short polls, and spend the wait on the next independent step. Verify the return carries the five contract sections (a recapture return carries one, its recapture list); on an empty or thrashed return, respawn once with the same inputs. This review never runs inside the build thread and never inherits it: spawn the reviewer fresh, with no forked conversation history (`fork_turns: 0` in codex); a reviewer that inherits your transcript inherits your framing, your optimism, and your abstractions, and everything it needs travels in the inputs above. Only a harness with no subagent capability at all substitutes a fresh in-thread pass after stepping fully out of the build context, run from [degraded/finish-reviewer.md](degraded/finish-reviewer.md), and a substituted or failed-and-replaced review is disclosed in one line at finish, never silently.",
    replacement: "Load [degraded/finish-reviewer.md](degraded/finish-reviewer.md) and run its full review inline in a fresh role context. Supply the original request, confirmed answers, artifact and screenshot paths, direction contract, detector findings, QUALITY BAR and approved comp paths (the decision comp is the critique reference for code-led work). For comp-led work also supply `.impeccable/build/state.json`, the spec, and `.impeccable/review/diff/hero/` and `.impeccable/review/diff/final/`, including side-by-side images, heatmaps, region pairs and report.json. Supply the craft-floor and applicable [ios.md](ios.md) / [android.md](android.md) references, both on adaptive, one line saying whether the build was code-led and whether image generation existed, and state when no detector ran. Inspect every screenshot. Verify five contract sections, or the recapture list when evidence is invalid. Retry an empty result once and disclose the inline substitution.",
  },
  {
    path: "reference/new-work.md",
    label: "new-work documenter execution",
    search: "After the last correction, on a new or replacement world or an approved system change where a DESIGN.md already exists at the write boundary, collect the choice [document.md](document.md) requires: show the user the existing file. Ask the user directly to clarify what you cannot infer. Offer refresh, overwrite, or merge. A seeded world's first build asks nothing: a seed exists to be replaced by the system the build resolved, so the choice is refresh, keeping the frontmatter's `world:` line and the `seededFrom` key in the sidecar. Then spawn the shipped documenter, `impeccable-documenter` (`impeccable_documenter` in codex); spawn it in the same message as the verdict or full-review request that follows the correction round rather than waiting for that return (if the request already went out alone, spawn it at once), and spawn it again after any later correction batch, once the earlier documenter has returned so its write never lands last, with the project root, artifact path, direction contract, PRODUCT.md, [document.md](document.md), write boundary, and that choice; the documenter cannot ask and writes nothing over an existing DESIGN.md without it. Without subagents, load [degraded/documenter.md](degraded/documenter.md) and [document.md](document.md) before writing.",
    replacement: "After the last correction, on a new or replacement world or an approved system change where a DESIGN.md already exists at the write boundary, collect the choice [document.md](document.md) requires: show the user the existing file. Ask the user directly to clarify what you cannot infer. Offer refresh, overwrite, or merge. A seeded world's first build asks nothing: a seed exists to be replaced by the system the build resolved, so the choice is refresh, keeping the frontmatter's `world:` line and the `seededFrom` key in the sidecar. Then load [degraded/documenter.md](degraded/documenter.md) and [document.md](document.md), and follow the bundled role contract inline with the project root, artifact path, direction contract, PRODUCT.md, write boundary, and that choice. The inline role cannot ask and writes nothing over an existing DESIGN.md without that choice.",
  },
  {
    path: "reference/new-work.md",
    label: "new-work degraded verdict pass",
    search: "A recapture measures positions, loading, and overflow; it cannot measure whether a fix reached the quality the finding named, so send the recaptured screenshots back to the same reviewer for a verdict scoring every material fix resolved, partial, or unresolved (through the harness's agent continuation; without one, run the scoring fresh from [degraded/finish-reviewer.md](degraded/finish-reviewer.md)'s Verdict Pass).",
    replacement: "A recapture measures positions, loading, and overflow; it cannot measure whether a fix reached the quality the finding named, so load [degraded/finish-reviewer.md](degraded/finish-reviewer.md) again and run its Verdict Pass inline against the recaptured screenshots, scoring every material fix resolved, partial, or unresolved.",
  },
  {
    path: "reference/component-review.md",
    label: "component review asset producer",
    search: "then produce the new plates, with the asset producer when subagents are available.",
    replacement: "then load [degraded/asset-producer.md](degraded/asset-producer.md) and produce the new plates inline with its role contract.",
  },
  {
    path: "reference/visualize.md",
    label: "visualize asset producer",
    search: "by the shipped asset producer or in the current thread",
    replacement: "inline by following [degraded/asset-producer.md](degraded/asset-producer.md)",
  },
  {
    path: "reference/live.md",
    label: "live manual edit applier",
    search: "When native subagents are available, delegate source edits to `impeccable_manual_edit_applier` / `impeccable-manual-edit-applier`. Pass cwd, scripts path, event id, page URL, chunk/deadline, `batch`, `evidencePath`, and the canonical JSON result schema. The subagent must not poll or reply. If unavailable, apply inline with the same contract.",
    replacement: "Load [degraded/manual-edit-applier.md](degraded/manual-edit-applier.md) and follow that bundled role contract inline. Supply cwd, scripts path, event id, page URL, chunk/deadline, `batch`, `evidencePath`, and the canonical JSON result schema. The inline role must not poll or reply.",
  },
  {
    path: "reference/animate.md",
    label: "animate motion reviewer",
    search: "Spawn the shipped `impeccable-motion-reviewer` fresh (`impeccable_motion_reviewer` in Codex; `/impeccable-motion-reviewer` in Cursor; on GitHub Copilot say \"Use the impeccable-motion-reviewer agent\"), with no forked conversation history. Pass the original request, the motion thesis above, both capture directories (plus entrance and exit captures where applicable), DESIGN.md's motion rules if any, and the craft-floor reference path. The reviewer has no browser and reviews only the provided evidence. Never read its agent definition before spawning; the harness loads it. Wait with one long timeout; verify a disposition-first return with `continuity`, `craft`, `reduced_motion`, `material_fixes`, and `keep`. Respawn an empty or incomplete return once with the same packet. Only when the harness has no subagent capability, run a separate fresh pass from [degraded/motion-reviewer.md](degraded/motion-reviewer.md), and disclose the substitution at finish.",
    replacement: "Load [degraded/motion-reviewer.md](degraded/motion-reviewer.md) and run its full review inline in a fresh role context. Supply the original request, the motion thesis, both capture directories (plus entrance and exit captures where applicable), DESIGN.md's motion rules if any, and the craft-floor reference path. The inline role has no browser and reviews only the provided evidence. Verify a disposition-first return with continuity, craft, reduced_motion, material_fixes, and keep. Retry an empty or incomplete return once and disclose the inline substitution.",
  },

];

const portableOperationNames = [
  "adapt",
  "animate",
  "audit",
  "bolder",
  "clarify",
  "colorize",
  "craft",
  "critique",
  "delight",
  "distill",
  "doctor",
  "document",
  "extract",
  "foundations",
  "generate",
  "harden",
  "hooks",
  "init",
  "layout",
  "live",
  "onboard",
  "optimize",
  "overdrive",
  "polish",
  "quieter",
  "shape",
  "typeset",
];
const portableOperationAlternation = portableOperationNames.join("|");
const portableInvocationProjectionPaths = new Set([
  "SKILL.md",
  "reference/adapt.md",
  "reference/adapt.native.md",
  "reference/animate.md",
  "reference/audit.md",
  "reference/audit.native.md",
  "reference/bolder.md",
  "reference/clarify.md",
  "reference/colorize.md",
  "reference/critique-rubric.md",
  "reference/critique.md",
  "reference/delight.md",
  "reference/distill.md",
  "reference/document.md",
  "reference/foundations.md",
  "reference/harden.md",
  "reference/hooks.md",
  "reference/init.md",
  "reference/layout.md",
  "reference/live.md",
  "reference/live-setup.md",
  "reference/onboard.md",
  "reference/optimize.md",
  "reference/quieter.md",
  "reference/routing.md",
  "reference/typeset.md",
]);
const quotedPortableInvocation = new RegExp(
  "`(?:/impeccable|\\$impeccable|impeccable)\\s+(" + portableOperationAlternation + ")([^`]*)`",
  "g",
);
const plainPortableInvocation = new RegExp(
  "(?<![\\w./:>-])(?:/impeccable|\\$impeccable|impeccable)\\s+(" + portableOperationAlternation + ")(?=\\s|`|[),.:]|$)",
  "g",
);
const nativeImpeccableIdentity = /(?<![\w./:>-])(?:\/impeccable|\$impeccable)(?![-\w])/g;

function projectPortableInvocationSyntax(source) {
  return source
    .replace(quotedPortableInvocation, (_match, operation, suffix) => `\`operation: ${operation}${suffix}\``)
    .replace(plainPortableInvocation, (_match, operation) => `operation: ${operation}`)
    .replace(nativeImpeccableIdentity, "the loaded Impeccable skill")
    .replaceAll("Suggested command", "Suggested operation")
    .replaceAll("Which command", "Which operation")
    .replaceAll("Only recommend commands from", "Only recommend operations from")
    .replaceAll("most appropriate command", "most appropriate operation")
    .replaceAll("next commands", "next operations")
    .replaceAll("Commands table", "Operations table")
    .replaceAll("auto-run a command", "auto-run an operation");
}

export function projectDesignSkill(source) {
  const text = source.replace(/\r\n/g, "\n");
  const start = "<!-- design-host:start -->";
  const end = "<!-- design-host:end -->";
  if (text.split(start).length !== 2 || text.split(end).length !== 2 || text.indexOf(end) < text.indexOf(start)) {
    throw new Error("Design host markers must occur exactly once in order.");
  }
  const match = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!match) throw new Error("Design frontmatter is missing.");
  const metadata = YAML.parse(match[1]);
  const contract = [
    "## Host contract", "",
    "This standard package declares the bare `design` and `impeccable` skill names; the client decides how they are exposed or invoked. Set `<host>` to `agent-plugin`.", "",
    "Agent Plugins v1 does not standardize hooks or native subagents. Report hooks as unavailable, do not install or emulate them, and use the bundled Impeccable degraded role instructions inline. This target does not inspect or change client-local skill and hook installations.",
  ].join("\n");
  const body = text.slice(match[0].length);
  return `---\n${YAML.stringify(metadata)}---\n${body.slice(0, body.indexOf(start))}${contract}${body.slice(body.indexOf(end) + end.length)}`;
}

export const OPENCODE_COMPATIBILITY = "2.1.2";
export const OPENCODE_SKILLS = Object.freeze(["design", "impeccable", "motion"]);

export function openCodeCommand(name, description) {
  return `---\ndescription: ${JSON.stringify(description)}\n---\n\nLoad the \`${name}\` skill and apply it to the current request.\n\n$ARGUMENTS\n`;
}

function withOpenCodeExplicitSkill(text) {
  const match = text.match(/^---\n([\s\S]*?)\n---\n/);
  const metadata = YAML.parse(match[1]);
  const current = metadata.metadata && typeof metadata.metadata === "object" && !Array.isArray(metadata.metadata) ? metadata.metadata : {};
  metadata.metadata = { ...current, "opencode/autoinvoke": false };
  return `---\n${YAML.stringify(metadata)}---\n${text.slice(match[0].length)}`;
}

export function projectNativeSkill(text, host, allowImplicit) {
  text = text.replace(/\r\n/g, "\n");
  if (!["cursor", "codex", "opencode"].includes(host)) throw new Error(`Unknown native skill host: ${host}`);
  if (typeof allowImplicit !== "boolean") throw new Error("Native skill invocation policy must be explicit.");
  const match = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!match) throw new Error("Native skill frontmatter is missing.");
  const metadata = YAML.parse(match[1]);
  if (!["design", "impeccable", "motion"].includes(metadata.name)) throw new Error("Unknown native skill identity.");
  if (Object.hasOwn(metadata, "disable-model-invocation")) throw new Error("Shared runtime skill contains Cursor-only invocation metadata.");
  if (host === "cursor") text = text.replace(/^---\n/, `---\ndisable-model-invocation: ${!allowImplicit}\n`);
  if (host === "opencode" && !allowImplicit) text = withOpenCodeExplicitSkill(text);
  if (metadata.name === "design") {
    const start = "<!-- design-host:start -->";
    const end = "<!-- design-host:end -->";
    if (text.split(start).length !== 2 || text.split(end).length !== 2 || text.indexOf(end) < text.indexOf(start)) {
      throw new Error("Design host markers must occur exactly once in order.");
    }
    const contract = host === "opencode"
      ? "This package targets OpenCode 2.1.2. Set `<host>` to `opencode` and pass `IMPECCABLE_HOST=opencode` when running the bundled Impeccable launcher, including after automatic skill selection. Invoke this skill with `/design` or `@design`. This package does not install a hook adapter; report hooks as unavailable and do not write Claude, `.cursor`, or Codex hook files."
      : `This package targets ${host === "cursor" ? "Grok Build (formerly Cursor)" : "Codex"}. Set \`<host>\` to \`${host}\` and pass \`IMPECCABLE_HOST=${host}\` when running the bundled Impeccable launcher, including after automatic skill selection.`;
    text = replaceRequired(text, `${start}\n## Host contract\n`, `${start}\n## Host contract\n\n${contract}`, "native Design host");
  }
  return text;
}

function writeOpenCodeCommands(destination) {
  mkdirSync(join(destination, "commands"), { recursive: true });
  for (const name of OPENCODE_SKILLS) {
    const skillPath = join(destination, "skills", name, "SKILL.md");
    const metadata = YAML.parse(readFileSync(skillPath, "utf8").match(/^---\n([\s\S]*?)\n---\n/)[1]);
    if (typeof metadata.description !== "string" || !metadata.description.trim()) throw new Error(`OpenCode command is missing a description: ${name}`);
    writeFileSync(join(destination, "commands", `${name}.md`), openCodeCommand(name, metadata.description));
  }
}

function adaptNativeSkills(destination, host) {
  for (const name of ["design", "impeccable", "motion"]) {
    const root = join(destination, "skills", name);
    const policy = YAML.parse(readFileSync(join(root, "agents", "openai.yaml"), "utf8")).policy;
    const path = join(root, "SKILL.md");
    let text = projectNativeSkill(readFileSync(path, "utf8"), host, policy?.allow_implicit_invocation);
    if (host === "opencode" && name === "impeccable") {
      text = `${text.trimEnd()}\n\nOpenCode 2.1.2 invokes this skill with \`/impeccable\` or \`@impeccable\`. It is not auto-selected. Read the bundled role files under \`../../agents/\` and spawn them with OpenCode's subagent tool, with no model override and no forked conversation history. If that tool is unavailable, use the matching \`reference/degraded/\` contract and disclose it. This package does not install a hook adapter or a CLAUDE.md file.\n`;
    }
    if (host === "opencode" && name === "motion") {
      const marker = "<!-- motion-host:end -->";
      if (!text.includes(marker)) throw new Error("Motion host marker is missing from the OpenCode projection.");
      text = text.replace(marker, "OpenCode 2.1.2 exposes `/motion` and `@motion`. This skill is not auto-selected. Local guidance ships in this package. The installer does not add an MCP entry to the shared OpenCode config; online documentation search needs the public Motion server at `https://mcp.motion.dev` configured separately.\n<!-- motion-host:end -->");
    }
    writeFileSync(path, text);
  }
  if (host === "opencode") writeOpenCodeCommands(destination);
}

function adaptAgentPluginSkills(destination) {
  const skillsRoot = join(destination, "skills");
  for (const skillName of ["design", "impeccable", "motion"]) rmSync(join(skillsRoot, skillName, "agents"), { recursive: true, force: true });

  const designPath = join(skillsRoot, "design", "SKILL.md");
  writeFileSync(designPath, projectDesignSkill(readProjectedText(designPath)));

  const motionPath = join(skillsRoot, "motion", "SKILL.md");
  const motionText = readProjectedText(motionPath);
  const motionStart = "<!-- motion-host:start -->";
  const motionEnd = "<!-- motion-host:end -->";
  if (motionText.split(motionStart).length !== 2 || motionText.split(motionEnd).length !== 2 || motionText.indexOf(motionEnd) < motionText.indexOf(motionStart)) throw new Error("Motion host markers drifted");
  writeFileSync(motionPath, motionText.slice(0, motionText.indexOf(motionStart)) + "The client exposes the bare `motion` skill name. Resolve references relative to this loaded skill. This portable package supplies local guidance without an MCP connection; only use a reader independently provided by the client.\n" + motionText.slice(motionText.indexOf(motionEnd) + motionEnd.length));
  const motionSearch = join(skillsRoot, "motion", "codex", "index.md");
  writeFileSync(motionSearch, replaceRequired(readProjectedText(motionSearch), "The native Design packages declare the public Motion MCP at `https://mcp.motion.dev`.", "This portable package declares no MCP server. The client may independently provide the public Motion MCP at `https://mcp.motion.dev`.", "portable Motion search contract"));
  const impeccablePath = join(skillsRoot, "impeccable", "SKILL.md");
  // SKILL.md anchors below are LF-authored; normalize CRLF from Windows checkouts.
  let impeccable = readProjectedText(impeccablePath);
  const start = "## Geldmacher Design host contract\n\n";
  const end = "\n\nThis skill gives you the tools and permission to make design";
  const startIndex = impeccable.indexOf(start);
  const endIndex = impeccable.indexOf(end, startIndex + start.length);
  if (startIndex < 0 || endIndex < 0) throw new Error("portable Impeccable host contract anchors are missing");
  const portableContract = [
    "## Geldmacher Design host contract",
    "",
    "This Agent Plugins v1 package declares the bare `impeccable` skill name; the client decides how it is exposed or invoked. Within this projection, `operation: <name>` identifies an intent handled after the client loads the skill; it is documentation notation, not client command syntax. Resolve `<IMPECCABLE_SKILL_ROOT>` to the absolute directory containing this `SKILL.md` before running a bundled runtime script; never execute an unresolved placeholder. Runtime scripts recognize the canonical root `plugin.json` and use the explicit `agent-plugin` provider.",
    "",
    "Agent Plugins v1 does not standardize native subagents or hooks. Use the matching bundled `reference/degraded/` role instructions, disclose the degradation, and do not emulate or install hook integration.",
  ].join("\n");
  impeccable = `${impeccable.slice(0, startIndex)}${portableContract}${impeccable.slice(endIndex)}`;
  impeccable = impeccable.replace(
    /^\*\*Hooks:\*\*.*$/m,
    "**Hooks:** Hook management is unavailable in the Agent Plugins v1 target. Do not load the hooks playbook or write hook configuration from this package.",
  );
  impeccable = impeccable
    .replace("## Commands", "## Operations")
    .replace("| Command | Category | Description | Reference |", "| Operation | Category | Description | Reference |")
    .replace("**Explicit or clearly implied command:**", "**Explicit or clearly implied operation:**");
  writeFileSync(impeccablePath, impeccable);

  const impeccableRoot = join(skillsRoot, "impeccable");
  for (const file of files(impeccableRoot).filter((file) => file.endsWith('.md'))) {
    const text = readFileSync(file, 'utf8').replace(/`impeccable (live(?:-[a-z]+)?|context|detect|generate-image|embed-prompt|comp-spec|comp-diff|build-phase|font-match|surface-brief)(?= |`)/g, '`<IMPECCABLE_SKILL_ROOT>/scripts/impeccable $1');
    writeFileSync(file, text);
  }
  for (const relativePath of portableInvocationProjectionPaths) {
    const path = join(impeccableRoot, relativePath);
    if (!existsSync(path)) throw new Error(`portable invocation projection path is missing: ${relativePath}`);
    const source = readFileSync(path, "utf8");
    const projected = projectPortableInvocationSyntax(source);
    if (projected === source) throw new Error(`portable invocation projection anchor is missing: ${relativePath}`);
    writeFileSync(path, projected);
  }

  for (const transformation of portableImpeccableTransforms) {
    const path = join(impeccableRoot, transformation.path);
    const source = readFileSync(path, "utf8");
    writeFileSync(path, replaceRequired(source, transformation.search, transformation.replacement, transformation.label));
  }

  const liveBrowserPath = join(impeccableRoot, "scripts", "live-browser.js");
  writeFileSync(liveBrowserPath, replaceRequired(readFileSync(liveBrowserPath, "utf8"),
    "  const IMPECCABLE_COMMAND = (window.__IMPECCABLE_COMMAND_PREFIX__ || '/') + 'impeccable';",
    "  const IMPECCABLE_COMMAND = 'operation:';",
    "portable live panel operation notation"));

  const hostPath = join(destination, "src", "host.mjs");
  writeFileSync(hostPath, replaceRequired(
    readProjectedText(hostPath),
    "  return skill;\n}",
    "  return `the loaded ${skill} skill's`;\n}",
    "portable lifecycle operation notation",
  ));
}

function parseSkillFrontmatter(path, relativePath) {
  const text = readFileSync(path, "utf8");
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) throw new Error(`Agent Skill frontmatter is missing: ${relativePath}`);
  const value = YAML.parse(match[1]);
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`Agent Skill frontmatter is invalid: ${relativePath}`);
  return { text, value };
}

function validateAgentSkill(path, name) {
  const relativePath = `skills/${name}/SKILL.md`;
  const { text, value } = parseSkillFrontmatter(path, relativePath);
  const allowedFields = new Set(["name", "description", "license", "compatibility", "metadata", "allowed-tools"]);
  for (const key of Object.keys(value)) if (!allowedFields.has(key)) throw new Error(`${relativePath} contains unsupported Agent Skills field ${key}`);
  if (value.name !== name || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value.name)) throw new Error(`${relativePath} name must match its directory`);
  if (typeof value.description !== "string" || !value.description.trim() || value.description.length > 1024) throw new Error(`${relativePath} description is invalid`);
  if (value.license !== undefined && typeof value.license !== "string") throw new Error(`${relativePath} license must be a string`);
  if (value.compatibility !== undefined && (typeof value.compatibility !== "string" || value.compatibility.length > 500)) throw new Error(`${relativePath} compatibility is invalid`);
  if (value.metadata !== undefined) {
    if (!value.metadata || typeof value.metadata !== "object" || Array.isArray(value.metadata)) throw new Error(`${relativePath} metadata must be an object`);
    for (const [key, metadataValue] of Object.entries(value.metadata)) {
      if (typeof key !== "string" || typeof metadataValue !== "string") throw new Error(`${relativePath} metadata values must be strings`);
    }
  }
  return text;
}

function digest(directory) {
  const hash = createHash("sha256");
  for (const path of files(directory)) hash.update(`${relative(directory, path).split(sep).join("/")}\0${createHash("sha256").update(readFileSync(path)).digest("hex")}\n`);
  return hash.digest("hex");
}

function validateNative(destination, host, version) {
  for (const name of developmentRoots) if (existsSync(join(destination, name))) throw new Error(`${host} target leaked ${name}`);
  const manifestPath = join(destination, host === "cursor" ? ".cursor-plugin/plugin.json" : ".codex-plugin/plugin.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  if (manifest.name !== plugin || manifest.version !== version) throw new Error(`${host} manifest identity or version drifted`);
  const otherManifest = host === "cursor" ? ".codex-plugin" : ".cursor-plugin";
  const otherHook = host === "cursor" ? "hooks/hooks.json" : "hooks/cursor-hooks.json";
  const otherAdapter = host === "cursor" ? "hooks/impeccable-codex-hook.mjs" : "hooks/impeccable-plugin-hook.mjs";
  if (existsSync(join(destination, otherManifest)) || existsSync(join(destination, otherHook)) || existsSync(join(destination, otherAdapter))) {
    throw new Error(`${host} target contains the other host's adapter`);
  }
  const module = JSON.parse(readFileSync(join(destination, "modules", "design-core.json"), "utf8"));
  const expectedHook = host === "cursor" ? "hooks/cursor-hooks.json" : "hooks/hooks.json";
  if (JSON.stringify(module.contributes.hooks) !== JSON.stringify([expectedHook])) throw new Error(`${host} target module hooks drifted`);
  for (const name of ["design", "impeccable", "motion"]) {
    const skillRoot = join(destination, "skills", name);
    const { value } = parseSkillFrontmatter(join(skillRoot, "SKILL.md"), `skills/${name}/SKILL.md`);
    const policy = YAML.parse(readFileSync(join(skillRoot, "agents", "openai.yaml"), "utf8"));
    if (policy?.policy?.allow_implicit_invocation !== (name === "design")) throw new Error(`${name} Codex invocation policy drifted`);
    if (host === "cursor" ? value["disable-model-invocation"] !== (name !== "design") : Object.hasOwn(value, "disable-model-invocation")) {
      throw new Error(`${host} ${name} skill has incorrect Cursor invocation metadata`);
    }
  }
  if (manifest.mcpServers !== "./mcp.json" || JSON.stringify(JSON.parse(readFileSync(join(destination, "mcp.json"), "utf8"))) !== JSON.stringify({ mcpServers: { motion: { url: "https://mcp.motion.dev" } } })) throw new Error("Native free Motion MCP contract drifted");
  files(destination);
}

function validateAgentPlugin(destination, version, sourceRoot) {
  for (const name of developmentRoots) if (existsSync(join(destination, name))) throw new Error(`agent-plugin target leaked ${name}`);
  for (const name of [".agents", ".cursor-plugin", ".codex-plugin", ".opencode-plugin", "agents", "assets", "hooks", "mcp.json", "scripts"]) {
    if (existsSync(join(destination, name))) throw new Error(`agent-plugin target contains host-only or unsupported root ${name}`);
  }
  const manifest = JSON.parse(readFileSync(join(destination, "plugin.json"), "utf8"));
  const schema = JSON.parse(readFileSync(join(sourceRoot, "schemas", "agent-plugin", "1.0.0", "plugin.schema.json"), "utf8"));
  const validator = new Ajv2020({ allErrors: true, strict: false }).compile(schema);
  if (!validator(manifest)) throw new Error(`agent-plugin manifest is invalid: ${JSON.stringify(validator.errors)}`);
  if (manifest.name !== plugin || manifest.version !== version) throw new Error("agent-plugin manifest identity or version drifted");
  if (Object.hasOwn(manifest, "extensions")) throw new Error("agent-plugin manifest must not invent an extension namespace");
  const skillEntries = readdirSync(join(destination, "skills"), { withFileTypes: true });
  const skillNames = skillEntries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  if (JSON.stringify(skillNames) !== JSON.stringify(["design", "impeccable", "motion"])) throw new Error("agent-plugin target must contain exactly design, impeccable and motion skills");
  for (const entry of skillEntries) if (!entry.isDirectory()) throw new Error(`agent-plugin skills root contains non-directory entry ${entry.name}`);
  const motionText = validateAgentSkill(join(destination, "skills", "motion", "SKILL.md"), "motion");
  if (/\$(?:motion)|`\/motion|\b(?:Cursor|Codex)\b/.test(motionText)) throw new Error("Portable Motion contains native invocation promises");
  if (existsSync(join(destination, "mcp.json")) || JSON.parse(readFileSync(join(destination, "modules/motion.json"), "utf8")).contributes.mcpServers.length) throw new Error("Portable Motion contains an MCP contribution");
  const designText = validateAgentSkill(join(destination, "skills", "design", "SKILL.md"), "design");
  const impeccableText = validateAgentSkill(join(destination, "skills", "impeccable", "SKILL.md"), "impeccable");
  if (!designText.includes("bare `design` and `impeccable` skill names")) throw new Error("portable Design contract does not use bare skill names");
  if (/\b(?:Cursor|Codex)\b|\.cursor\/|\.codex\/|\.agents\//.test(designText)) throw new Error("portable Design contract contains native host guidance");
  if (impeccableText.includes("../../agents/")) throw new Error("portable Impeccable contract references native agents");
  if (!impeccableText.includes("reference/degraded/")) throw new Error("portable Impeccable contract omits degraded roles");
  if (/(?<![\w./:>-])[/\$]impeccable(?=\s|`|$)/.test(impeccableText)) throw new Error("portable Impeccable contract contains native invocation syntax");
  if ([designText, impeccableText].some((text) => text.includes("${CURSOR_PLUGIN_ROOT}") || text.includes("${PLUGIN_ROOT}"))) {
    throw new Error("portable skill contract contains a native plugin-root placeholder");
  }
  const designModule = JSON.parse(readFileSync(join(destination, "modules", "design-core.json"), "utf8"));
  const impeccableModule = JSON.parse(readFileSync(join(destination, "modules", "impeccable.json"), "utf8"));
  if (
    designModule.contributes.hooks.length !== 0
    || JSON.stringify(designModule.contributes.scripts) !== JSON.stringify([
      "skills/design/scripts/design-cli.mjs",
      "skills/design/scripts/review-scope.mjs",
    ])
  ) {
    throw new Error("agent-plugin design module contains native contributions");
  }
  if (impeccableModule.contributes.agents.length !== 0) throw new Error("agent-plugin Impeccable module contains native agents");
  const portableResources = files(join(destination, "skills")).filter((path) => /\.(?:md|mjs|js)$/.test(path));
  const nativeInvocation = /(?<![\w./:>-])\/impeccable(?=(?:\s|`|[),.:]|$))|(?<![\w.>-])\$impeccable(?=(?:\s|`|[),.:]|$))/;
  const inventedPortableInvocation = new RegExp(
    "`(?:design\\s+(?:setup|status|diagnose|detect)|impeccable\\s+(?:" + portableOperationAlternation + "))(?:\\s+[^`]*)?`"
      + "|\\b(?:run|offer|invoke|recommend|use)\\s+(?:design\\s+(?:setup|status|diagnose|detect)|impeccable\\s+(?:" + portableOperationAlternation + "))(?=\\s|[),.:]|$)",
    "i",
  );
  const nativeRoleContract = /impeccable[-_](?:finish[-_]reviewer|documenter|asset[-_]producer|manual[-_]edit[-_]applier|motion[-_]reviewer)|SUBAGENT_AUTHORIZATION|shipped (?:finish reviewer|documenter|asset producer|motion reviewer|subagent)|agent continuation/i;
  for (const path of portableResources) {
    const resource = readFileSync(path, "utf8");
    if (path.endsWith(".md") && nativeInvocation.test(resource)) {
      throw new Error(`agent-plugin skill resource contains native invocation syntax: ${relative(destination, path)}`);
    }
    if (path.endsWith(".md") && inventedPortableInvocation.test(resource)) {
      throw new Error(`agent-plugin skill resource presents a bare operation as client command syntax: ${relative(destination, path)}`);
    }
    if (nativeRoleContract.test(resource)) throw new Error(`agent-plugin skill resource contains a native role contract: ${relative(destination, path)}`);
  }
  if (!existsSync(join(destination, "licenses", "impeccable-apache-2.0.txt"))) throw new Error("agent-plugin target omits the Impeccable license");
  const notices = readFileSync(join(destination, "THIRD_PARTY_NOTICES.md"), "utf8");
  if (notices.includes("`upstream/") || !notices.includes("`licenses/impeccable-apache-2.0.txt`")) {
    throw new Error("agent-plugin third-party notice contains an unpackaged provenance path");
  }
  files(destination);
}

function validateOpenCode(destination, version) {
  for (const name of developmentRoots) if (existsSync(join(destination, name))) throw new Error(`opencode target leaked ${name}`);
  for (const foreign of [".cursor-plugin", ".codex-plugin", "hooks", "CLAUDE.md", "skills/CLAUDE.md"]) {
    if (existsSync(join(destination, foreign))) throw new Error(`opencode target contains ${foreign}`);
  }
  const manifest = JSON.parse(readFileSync(join(destination, ".opencode-plugin/plugin.json"), "utf8"));
  if (manifest.name !== plugin || manifest.version !== version) throw new Error("opencode manifest identity or version drifted");
  if (manifest.skills !== "./skills/" || manifest.opencodeCompatibility !== OPENCODE_COMPATIBILITY) {
    throw new Error(`OpenCode package must target OpenCode ${OPENCODE_COMPATIBILITY} and the packaged skills directory`);
  }
  if (manifest.hooks || manifest.agents) throw new Error("OpenCode manifest must not register Cursor or Codex hooks or agents");
  const module = JSON.parse(readFileSync(join(destination, "modules", "design-core.json"), "utf8"));
  if (module.contributes.hooks.length !== 0) throw new Error("OpenCode package must not contribute a hook adapter");
  const commands = readdirSync(join(destination, "commands")).sort();
  if (JSON.stringify(commands) !== JSON.stringify(OPENCODE_SKILLS.map((name) => `${name}.md`))) {
    throw new Error("OpenCode command inventory drifted");
  }
  for (const name of OPENCODE_SKILLS) {
    const skillPath = join(destination, "skills", name, "SKILL.md");
    const text = readFileSync(skillPath, "utf8");
    const metadata = YAML.parse(text.match(/^---\n([\s\S]*?)\n---\n/)[1]);
    if (text.includes("disable-model-invocation") || text.includes("opencode/slash")) {
      throw new Error(`${name}: OpenCode skill must not use Cursor invocation metadata or removed slash metadata`);
    }
    const explicit = metadata?.metadata?.["opencode/autoinvoke"] === false;
    if (name === "design" ? explicit : !explicit) throw new Error(`${name}: OpenCode auto-selection does not match the shared skill policy`);
    if (readFileSync(join(destination, "commands", `${name}.md`), "utf8") !== openCodeCommand(name, metadata.description)) {
      throw new Error(`${name}: OpenCode command must load the skill by id`);
    }
  }
  if (JSON.stringify(JSON.parse(readFileSync(join(destination, "mcp.json"), "utf8"))) !== JSON.stringify({ mcpServers: { motion: { url: "https://mcp.motion.dev" } } })) {
    throw new Error("OpenCode package Motion declaration drifted");
  }
  files(destination);
}

function packageReadme(host) {
  const invocation = host === "opencode" ? "/design" : host === "cursor" ? "/design" : "$design";
  const editor = host === "opencode" ? "OpenCode" : host === "cursor" ? "Grok Build (formerly Cursor)" : "Codex";
  return [
    "# Design",
    "",
    `**Build clearer, more consistent websites and web apps with ${editor}.**`,
    "",
    "Design helps your AI assistant plan pages, improve layouts, mobile behavior, accessibility, and UI text, and prioritize usability problems. It works with your product goals, components, and visual style.",
    "",
    "## Quick start",
    "",
    "With Design installed, open your website or web-app project and name the page or files you want to change. Replace `app/checkout` with your own target:",
    "",
    "```text",
    `${invocation} Improve the labels and error messages in app/checkout so customers can complete the form. Keep the existing components, fields, and step order. Verify keyboard use and mobile error states.`,
    "```",
    "",
    "Send this as a message to your assistant. Commands are optional: describe the outcome in your own language, including German, and Design selects a suitable operation. It can also be selected automatically for matching interface requests; an explicit choice of another skill takes precedence.",
    "",
    "## Recommended workflows",
    "",
    "| Your situation | Start here | Next step |",
    "| --- | --- | --- |",
    "| You know the problem | Request a specific change, as in the example above | Check the affected behavior and states |",
    `| You are unsure what needs improvement | \`${invocation} critique app/checkout\` | Choose the most useful findings, then request their implementation |`,
    `| A new flow needs a plan | \`${invocation} shape an onboarding flow for new teams\` | Decide on the plan, then explicitly request the build |`,
    `| You want to check a branch's UI changes | \`${invocation} review quick branch\` | Read the findings, then request any follow-up changes |`,
    "",
    "Critique and review report findings; shape produces a plan. Implementation needs an explicit request. See [worked examples](https://github.com/geldmacher/design/blob/main/docs/usage.md#recommended-workflows) and [how to work efficiently](https://github.com/geldmacher/design/blob/main/docs/usage.md#work-efficiently) for prompts, expected results, and focused checks.",
    "",
    "## Install this package",
    "",
    `Follow the [release ZIP instructions](docs/installation.md#install-from-a-github-release) to verify your download, then complete the ${editor} installation step. Node.js 22+ is required by the plugin.`,
    "",
    host === "cursor"
      ? "After installation, reload Grok Build (formerly Cursor) and review changed hook permissions before granting trust. Fresh macOS installs live in `Grok Build.app`; updated installs remain `Cursor.app`. Plugin files stay under `~/.cursor/plugins/local/`."
      : host === "opencode"
        ? "After installation, start a new OpenCode 2.1.2 session. `/design` and `@design` load the same skill. This package does not install a hook adapter."
        : "After installation, refresh the Marketplace entry as described in the guide, review any trust request, and start a new Codex task.",
    "",
    "Prefer asking your agent to install? Copy the [release installation prompt](docs/installation.md#ask-your-agent-to-install).",
    "",
    "## Update from a release",
    "",
    "Download and verify the latest release ZIP, then follow the [manual update steps](docs/installation.md#update-manually) to replace the complete package and repeat activation.",
    "",
    host === "opencode"
      ? "For agent-assisted updates on macOS or Linux, open the Design source checkout and run `npm run install:release -- --opencode-only`, or ask the agent there to install the latest stable release for OpenCode. That installer is not part of this package. Use the [update prompt](docs/installation.md#update-through-your-agent) if you need the agent to prepare that checkout."
      : `For agent-assisted updates on macOS or Linux, open the Design source checkout and invoke \`${host === "cursor" ? "/" : "$"}install-new-release-from-repo\`. This skill installs the latest stable release and is available only in the source checkout. Use the [update prompt](docs/installation.md#update-through-your-agent) if you need the agent to prepare that checkout.`,
    "",
    "## Your project, your decisions",
    "",
    `Design uses your existing PRODUCT.md, DESIGN.md, and .impeccable/ context. Use \`${invocation} setup\` when you need to establish that context, or \`${invocation} status\` to inspect it. Guided setup confirms each context step. Run \`${invocation} checks\` to preview optional UI checks; they stay off until enabled. Missing context is reported and permitted interface work continues where feasible.`,
    "",
    "## Learn more",
    "",
    "- [Online usage guide](https://github.com/geldmacher/design/blob/main/docs/usage.md) — examples for each operation and project setup.",
    "- [Motion examples](https://github.com/geldmacher/design/blob/main/docs/usage.md#animate-with-motion) — animation direction, implementation, and free documentation prerequisites. Local guidance works offline; online documentation needs the bundled Motion MCP connection.",
    "- [Installation guide](docs/installation.md) — updates, activation, and recovery.",
    "",
    "The online usage guide follows the repository version and may be newer than this package.",
    "",
  ].join("\n");
}

function assertSourceRoot(sourceRoot) {
  const resolved = resolve(sourceRoot);
  if (!lstatExists(resolved) || lstatSync(resolved).isSymbolicLink() || !lstatSync(resolved).isDirectory()) {
    throw new Error("target source root must be a physical directory");
  }
  for (const required of ["package.json", "manifests/agent-plugin.json", "upstream/impeccable.pin.json"]) {
    const path = join(resolved, required);
    if (!existsSync(path) || lstatSync(path).isSymbolicLink() || !lstatSync(path).isFile()) {
      throw new Error(`target source root is missing a physical ${required}`);
    }
  }
  return resolved;
}

function readProjectedText(file) {
  // Windows checkouts may materialize CRLF; projection anchors are authored as LF.
  return readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
}

function projectSelfContainedReferences(destination) {
  const transformations = [
  {
    "path": "reference/live-setup.md",
    "search": "Reference outputs: [nextjs-turborepo/expected-after-patch.ts](https://github.com/pbakaus/impeccable/blob/8dac6ae7e020c43ab10ce9b41939f6fd42627b96/tests/framework-fixtures/nextjs-turborepo/expected-after-patch.ts), [sveltekit-csp/expected-after-patch.js](https://github.com/pbakaus/impeccable/blob/8dac6ae7e020c43ab10ce9b41939f6fd42627b96/tests/framework-fixtures/sveltekit-csp/expected-after-patch.js). ",
    "replacement": ""
  },
  {
    "path": "reference/live-setup.md",
    "search": "Reference outputs: [nextjs-inline-csp/expected-after-patch.js](https://github.com/pbakaus/impeccable/blob/8dac6ae7e020c43ab10ce9b41939f6fd42627b96/tests/framework-fixtures/nextjs-inline-csp/expected-after-patch.js), [nuxt-csp/expected-after-patch.ts](https://github.com/pbakaus/impeccable/blob/8dac6ae7e020c43ab10ce9b41939f6fd42627b96/tests/framework-fixtures/nuxt-csp/expected-after-patch.ts).\n",
    "replacement": ""
  },
  {
    "path": "reference/live.md",
    "search": "The fake test agent's CSS in the [repo agent template](https://github.com/pbakaus/impeccable/blob/8dac6ae7e020c43ab10ce9b41939f6fd42627b96/tests/live-e2e/agent.mjs) is a faithful template.",
    "replacement": ""
  }
];
  for (const item of transformations) {
    const file = join(destination, 'skills/impeccable', item.path);
    writeFileSync(file, replaceRequired(readProjectedText(file), item.search, item.replacement, `self-contained ${item.path}`));
  }
}

export function buildPluginTargets(outputRoot, sourceRoot = defaultRoot) {
  const projectRoot = assertSourceRoot(sourceRoot);
  const output = assertSafeBuildOutput(outputRoot);
  rmSync(output, { recursive: true, force: true });
  const version = JSON.parse(readFileSync(join(projectRoot, "package.json"), "utf8")).version;
  const impeccablePin = readPin(projectRoot);
  const result = { version };
  for (const host of ["agent-plugin", "cursor", "codex", "opencode"]) {
    const destination = join(output, host, plugin);
    for (const item of allowed[host]) copyAllowed(destination, item, projectRoot);
    projectSelfContainedReferences(destination);
    if (host === "agent-plugin") {
      copyRegular(join(projectRoot, "manifests", "agent-plugin.json"), join(destination, "plugin.json"), projectRoot);
      adaptAgentPluginSkills(destination);
    } else {
      adaptNativeSkills(destination, host);
      writeFileSync(join(destination, "README.md"), packageReadme(host));
    }
    packageThirdPartyProvenance(destination, projectRoot, impeccablePin);
    narrowModules(destination, host);
    if (host === "agent-plugin") validateAgentPlugin(destination, version, projectRoot);
    else if (host === "opencode") validateOpenCode(destination, version);
    else validateNative(destination, host, version);
    result[host] = { path: destination, hash: digest(destination), files: files(destination).length };
  }
  return result;
}

const direct = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (direct) {
  const check = process.argv.includes("--check");
  const buildWorkspace = check ? createTargetBuildWorkspace() : null;
  const output = buildWorkspace ? buildWorkspace.targets : repositoryOutput;
  try {
    process.stdout.write(`${JSON.stringify(buildPluginTargets(output), null, 2)}\n`);
  } finally {
    if (buildWorkspace) removeTargetBuildWorkspace(buildWorkspace);
  }
}
