import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** User-facing name of the desktop editor. The host key remains `cursor`. */
export const DESKTOP_PRODUCT_LABEL = "Grok Build (formerly Cursor)";

/**
 * Shell command installed by the desktop editor.
 * The `grok` terminal UI is a separate product and does not load `~/.cursor/plugins/local`.
 */
export const DESKTOP_CLI_COMMAND = "cursor";

const MACOS_APP_BUNDLE_NAMES = Object.freeze(["Grok Build.app", "Cursor.app"]);

/** System Applications first, then the user Applications folder. Current bundle name, then the pre-rename bundle. */
export function macosDesktopAppCandidates(home = homedir()) {
  const directories = ["/Applications", join(home, "Applications")];
  return directories.flatMap((directory) => MACOS_APP_BUNDLE_NAMES.map((name) => join(directory, name)));
}

export function findMacOSDesktopApp({
  platform = process.platform,
  home = homedir(),
  exists = existsSync,
} = {}) {
  if (platform !== "darwin") return null;
  return macosDesktopAppCandidates(home).find((candidate) => exists(candidate)) ?? null;
}

export function desktopEditorMissingMessage(home = homedir()) {
  const bundles = macosDesktopAppCandidates(home).join(", ");
  return `Grok Build (formerly Cursor) was not found. On macOS, one of these application bundles must exist: ${bundles}. On macOS or Linux, the cursor command on PATH also qualifies (cursor --version), including the Linux cursor package. The grok terminal UI is a separate product and does not load this desktop plugin.`;
}

export function requireDesktopEditor({
  platform = process.platform,
  home = homedir(),
  exists = existsSync,
  execute,
  cwd,
  env,
} = {}) {
  const app = findMacOSDesktopApp({ platform, home, exists });
  if (app) return { kind: "app", path: app };
  try {
    execute(DESKTOP_CLI_COMMAND, ["--version"], { cwd, env });
  } catch (error) {
    throw new Error(`${desktopEditorMissingMessage(home)}\n${error.message}`, { cause: error });
  }
  return { kind: "cli", command: DESKTOP_CLI_COMMAND };
}

export function desktopReloadInstruction() {
  return `reload ${DESKTOP_PRODUCT_LABEL}`;
}

export function desktopTrustNextAction() {
  return `Reload ${DESKTOP_PRODUCT_LABEL} and review changed hook trust.`;
}
