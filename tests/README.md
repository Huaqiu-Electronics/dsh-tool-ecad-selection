# Testing

The DSH ECAD Selection plugin's test configuration lives in [apps/dsh-tool-ecad-selection](../apps/dsh-tool-ecad-selection). The root commands delegate to that package.

```sh
pnpm test
pnpm test:browser
```

Add plugin tests under `apps/dsh-tool-ecad-selection/tests` using the configured suffix:

| Suite       | File suffix            | Runner              |
| ----------- | ---------------------- | ------------------- |
| Unit        | `.unit.spec.ts`        | Vitest in Node.js   |
| Integration | `.integration.spec.ts` | Vitest in Node.js   |
| Browser     | `.browser.spec.tsx`    | Playwright Chromium |

See the [testing guide](../docs/testing.md) for choosing checks and verifying behavior in DSH.
