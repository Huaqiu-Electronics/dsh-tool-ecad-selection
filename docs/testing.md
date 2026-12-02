# Plugin verification

Run `pnpm check` to check the plugin source layout, formatting, lint, TypeScript, and Vitest suites. Unit and integration tests run in Node. The browser suite uses Playwright Chromium. All three suites may be empty while the plugin is a scaffold.

Run `pnpm build` after changes that affect DSH registration or bundling. Run `pnpm package:dsh-plugin` to check local packaging. The built host module, browser entry, public declarations, and Cordis patch are included in the archive.

To accept a runtime change, load the new package in DSH and exercise the affected entry. A passing compiler, an empty test suite, or a successful archive does not establish host behavior.
