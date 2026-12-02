# DSH ECAD Selection

- The DSH host and browser entry points live in [src](src/AGENTS.md).
- Keep browser code independent of Node built-ins and host modules.
- Keep each `src` directory to six direct files. Run `pnpm run check` and `pnpm run build` after changing the plugin.
