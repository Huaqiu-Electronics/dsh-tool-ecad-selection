# Security and data boundaries

The plugin has [host and browser entry points](architecture.md#plugin-loading). DSH owns host access. Preview containers supply the file or artifact to the renderer. Keep browser code independent of Node built-ins and host modules.

## Preview data

- Treat board files, artifact metadata, and cross-process payloads as untrusted input. Validate them where they enter the owning module.
- Use sanitized board fixtures for tests and review. Keep credentials, private board data, full workspace paths, and raw logs out of shared artifacts.
- Log only the identifiers and context needed to diagnose the problem. Keep diagnostic output bounded.

## Host integration

Use an authorized DSH environment for installed-host checks. Confirm the exact package and renderer builds DSH loaded when a check depends on them. Define the allowed preview scope before implementing selection synchronization. Record any decision to share selections across sessions.

Use [failure ownership](error-handling.md) for cancellation or an uncertain update. Use [testing](testing.md) to choose evidence for a changed boundary.
