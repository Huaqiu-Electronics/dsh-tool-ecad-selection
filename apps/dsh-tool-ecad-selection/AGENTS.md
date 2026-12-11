# DSH ECAD Selection

- The DSH host and browser entry points live in [src](src/AGENTS.md).
- Keep browser code independent of Node built-ins and host modules.
- Do not use the `void` operator to discard a call result. Await or return promises when the caller can handle them. Attach an explicit rejection handler to background tasks.
- Keep each `src` directory to six direct files. Run `pnpm run check` and `pnpm run build` after changing the plugin.
