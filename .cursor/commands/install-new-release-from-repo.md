# Install new Release from repo

Follow the repository-local [Install new Release from repo skill](../../.agents/skills/install-new-release-from-repo/SKILL.md). This command identifies the active editor as Grok Build Desktop (formerly Cursor). Honor an explicitly requested Codex or OpenCode target. The host key is `cursor` and its installer flag is `--cursor-only`.

Run `npm run install:release -- --cursor-only` for the default installation. Append `--dry-run` for `preview`; use `--codex-only` when Codex was explicitly selected, or `--opencode-only` when OpenCode was explicitly selected. The same prerequisite, release, validation, permission, failure, and activation boundaries apply.
