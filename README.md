<img src="assets/logo.svg" alt="Design" width="64" height="64">

# Design

**Build clearer, more consistent websites and web apps with Grok Build (formerly Cursor), Codex, or OpenCode.**

Design helps your AI assistant plan new pages, improve existing interfaces, and spot usability problems. It works with your product goals, components, and visual style so changes fit your project.

- **Build with direction:** turn an idea into a page or flow that fits your product.
- **Improve what you have:** refine layouts, mobile behavior, accessibility, and UI text.
- **Know what to fix first:** review a page or a branch's interface changes and get prioritized findings.

## Quick start

With Design installed, open your website or web-app project and name the page or files you want to change. Replace `app/checkout` with your own target:

```text
$design Improve the labels and error messages in app/checkout so customers can complete the form. Keep the existing components, fields, and step order. Verify keyboard use and mobile error states.
```

In **Grok Build** or **OpenCode**, replace `$design` with `/design`. OpenCode also accepts `@design`. Send this as a message to your assistant. Commands are optional: describe the outcome in your own language, including German, and Design selects a suitable operation. It can also be selected automatically for matching interface requests; an explicit choice of another skill takes precedence.

## Recommended workflows

| Your situation | Start here | Next step |
| --- | --- | --- |
| You know the problem | Request a specific change, as in the example above | Check the affected behavior and states |
| You are unsure what needs improvement | `$design critique app/checkout` | Choose the most useful findings, then request their implementation |
| A new flow needs a plan | `$design shape an onboarding flow for new teams` | Decide on the plan, then explicitly request the build |
| You want to check a branch's UI changes | `$design review quick branch` | Read the findings, then request any follow-up changes |

Critique and review report findings; shape produces a plan. Implementation needs an explicit request. See [worked examples](docs/usage.md#recommended-workflows) and [how to work efficiently](docs/usage.md#work-efficiently) for prompts, expected results, and focused checks.

Design uses existing `PRODUCT.md`, `DESIGN.md`, and `.impeccable/` context. Use [project setup](docs/usage.md#set-up-your-project) when you need to establish that context. Guided writes require confirmation; automatic checks stay off until you enable them. Missing context is reported and permitted interface work continues where feasible.

## Install and update

Install and update this plugin from the [Geldmacher Marketplace](https://github.com/geldmacher/marketplace). Select `geldmacher-design` and follow the steps for your host. For a direct installation or rollback, follow the [direct release installer guide](docs/installation.md#install-or-update-with-the-release-skill). Older local copies and release installs are not removed automatically. See [upgrading from older installs](docs/installation.md#upgrading-from-older-installs). Development checkouts use the separate developer deployment workflow.

Design requires Node.js 22 or newer. Grok Build (formerly Cursor) uses `~/.cursor/plugins/local/` for local development. On the first Impeccable engine run for a pinned version, Design downloads only the active OS/architecture binary over HTTPS from the pinned GitHub release, verifies its vendored SHA-256 checksum and byte size, and caches it locally outside the plugin package (`~/.cache/geldmacher-design/impeccable-engine` on Linux, `~/Library/Caches/geldmacher-design/impeccable-engine` on macOS, `%LOCALAPPDATA%\geldmacher-design\Cache\impeccable-engine` on Windows; override with `GELDMACHER_DESIGN_ENGINE_CACHE_DIR`). Subsequent runs reuse the verified cached binary offline. See [Installation](docs/installation.md#before-you-start).

## Learn more

- [Usage guide](docs/usage.md) — recommended workflows, efficient requests, and examples for each operation.
- [Motion examples](docs/usage.md#animate-with-motion) — animation direction, implementation, and free documentation prerequisites.
- [Command reference](docs/commands.md) — all commands and when to use them.
- [Documentation](docs/README.md) — project setup, troubleshooting, and maintainer guides.

Design includes the [Impeccable](https://github.com/pbakaus/impeccable) design toolkit. See [upstream provenance](upstream/README.md), [LICENSE](LICENSE), and [third-party notices](THIRD_PARTY_NOTICES.md).
