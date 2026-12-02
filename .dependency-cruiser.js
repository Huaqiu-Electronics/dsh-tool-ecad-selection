/**
 * Dependency Cruiser Configuration
 *
 * v4 architecture checks for the src dependency layers.
 *
 * - Disallow circular dependencies throughout the dependency graph.
 * - Prevent libs and service from depending on frontend feature modules.
 * - Keep utils pure and keep axios imports out of components.
 * - Warn on relative imports that traverse more than two parent directories.
 *
 * Usage: npx depcruise src --config .dependency-cruiser.js
 */

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    // ============================================================
    // Rule 0: Disallow circular dependencies throughout the graph.
    // ============================================================
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Circular dependencies are forbidden. Use dependency inversion or shared interfaces.',
      from: {},
      to: {
        circular: true,
      },
    },

    // ============================================================
    // Rule 1: Keep libs independent of feature modules.
    // ============================================================
    {
      name: 'libs-no-reverse-deps',
      severity: 'warn',
      comment: 'Temporary warning until Batch 3: libs must not depend on modules/views/stores/service.',
      from: {
        path: '^src/libs',
      },
      to: {
        path: '^src/(modules|views|stores|service)',
      },
    },

    // ============================================================
    // Rule 2: Keep utils pure.
    // ============================================================
    {
      name: 'utils-no-impure-deps',
      severity: 'warn',
      comment: 'Temporary warning until Batch 3: utils must not import business modules, stores, service, browser SDKs, or React.',
      from: {
        path: '^src/utils',
      },
      to: {
        path: '^(src/(modules|views|stores|service)|src/libs/(analytics|browser|request)|react|react-dom|zustand|@tanstack/react-query|axios)',
      },
    },

    // ============================================================
    // Rule 3: Disallow direct axios imports in components.
    // ============================================================
    {
      name: 'components-no-axios',
      severity: 'error',
      comment: 'components must not import axios directly. Use api/ hooks or props.',
      from: {
        path: '^src/components',
      },
      to: {
        path: '^axios',
      },
    },

    // ============================================================
    // Rule 4: Keep service independent of feature modules.
    // ============================================================
    {
      name: 'service-no-reverse-deps',
      severity: 'warn',
      comment: 'Temporary warning until Batch 2: service must not depend on modules/views/stores.',
      from: {
        path: '^src/service',
      },
      to: {
        path: '^src/(modules|views|stores)',
      },
    },

    // ============================================================
    // Rule 5: Keep types independent of feature modules.
    // ============================================================
    {
      name: 'types-no-reverse-deps',
      severity: 'error',
      comment: 'types/ is pure type declarations — no runtime code dependencies.',
      from: {
        path: '^src/types',
      },
      to: {
        path: '^src/(components|hooks|stores|service|modules|views|libs)',
      },
    },

    // ============================================================
    // Rule 6: Warn on relative imports that traverse more than two parent directories.
    // ============================================================
    {
      name: 'no-deep-relative-imports',
      severity: 'warn',
      comment: 'Prefer the @/ path alias and import the owning Module directly.',
      from: {},
      to: {
        path: '\\.\\.\\/\\.\\.\\/\\.\\.\\/', // Matches ../../../ and longer parent chains.
      },
    },

    // ============================================================
    // Rule 7: Routes access feature modules through views.
    // ============================================================
    {
      name: 'routes-no-modules',
      severity: 'error',
      comment: 'routes must import route views, not business modules.',
      from: {
        path: '^src/routes',
      },
      to: {
        path: '^src/modules',
      },
    },
  ],

  options: {
    doNotFollow: {
      path: 'node_modules',
    },
    tsPreCompilationDeps: false,
    tsConfig: {
      fileName: 'tsconfig.json',
    },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default'],
    },
    reporterOptions: {
      dot: {
        collapsePattern: 'node_modules/[^/]+',
      },
      archi: {
        collapsePattern: '^src/[^/]+',
      },
      text: {
        highlightFocused: true,
      },
    },
  },
};
