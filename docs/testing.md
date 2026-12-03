# Plugin verification

Run `pnpm check` to check the plugin source layout, formatting, lint, TypeScript, and Vitest suites. The integration tests cover DSH service registration, selection sharing, board and session isolation, and draft attachments. The Playwright Chromium test covers the conversation card, including how the card shows footprint fields, opens, and returns focus.

Run `pnpm build` after changes that affect DSH registration or bundling. Run `pnpm package:dsh-plugin` to check local packaging. The built host module, browser entry, public declarations, and Cordis patch are included in the archive.

To accept a runtime change, load the new package in DSH and exercise the affected entry. A passing compiler, an empty test suite, or a successful archive does not establish host behavior.
