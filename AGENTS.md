# DSH ECAD Selection repository guide

## Working in this workspace

- Use the Node.js and pnpm versions in [package.json](package.json). The root commands delegate to the ECAD Selection plugin.
- Work on the DSH plugin under [apps/dsh-tool-ecad-selection](apps/dsh-tool-ecad-selection/AGENTS.md). Read [architecture](docs/architecture.md) for boundaries between repositories.
- Use [development](docs/development.md) for setup and [testing](docs/testing.md) to select checks for the changed boundary.
- Read [engineering principles](docs/engineering-principles.md) and the [Agent workflow](docs/agent-workflow.md) before implementing. Use [code intelligence](docs/code-intelligence.md) for repository exploration.
- For UI work, use [Impeccable](.agents/skills/impeccable/SKILL.md) and the [UI workflow](docs/development/ui-agent-workflow.md).
- For changes to workspace libraries, follow [packages/AGENTS.md](packages/AGENTS.md). For documentation and tooling, follow [docs/AGENTS.md](docs/AGENTS.md) and [scripts/AGENTS.md](scripts/AGENTS.md).

## Change boundaries

- Use focused, non-mutating checks. Preserve unrelated work and report any verification gaps.
- Use direct imports from the module that owns the implementation. Keep conditions, branches, and loops braced and on separate lines.
- Read `PROGRESS.md` and `tasks/` only when the active task uses them. Release and deployment require explicit authorization.
