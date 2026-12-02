import { defineConfig } from '@lobehub/eslint-config';
import tanstackQueryPlugin from '@tanstack/eslint-plugin-query';

import { ecadSelectionEslintConfig } from './apps/dsh-tool-ecad-selection/scripts/eslint-config.mjs';

// Re-export exceptions require explicit approval. Every entry must include a removal batch.
const approvedReExports = [
  // { file: 'src/example.ts', reason: 'Approved migration exception', removeBy: 'Batch N' },
];

const architecturePlugin = {
  meta: {
    name: 'ecad-selection-architecture',
  },
  rules: {
    'no-deep-relative-imports': {
      meta: {
        type: 'suggestion',
        docs: {
          description: 'Prevent relative imports that traverse three or more parent directories.',
        },
        messages: {
          directImport:
            'Avoid deep relative imports (3+ levels). Import the source file directly through the @/ alias.',
        },
        schema: [],
      },
      create(context) {
        return {
          ImportDeclaration(node) {
            if (typeof node.source.value !== 'string') {
              return;
            }
            if (!node.source.value.startsWith('../../../')) {
              return;
            }

            context.report({ messageId: 'directImport', node: node.source });
          },
        };
      },
    },
    'route-view-boundary': {
      meta: {
        type: 'problem',
        docs: {
          description: 'Keep file-route views as thin entries into their owning business Module.',
        },
        messages: {
          owningModuleOnly: 'Route views may import the owning src/modules leaf only.',
        },
        schema: [],
      },
      create(context) {
        const forbiddenPrefixes = [
          '@/components/',
          '@/configs/',
          '@/hooks/',
          '@/libs/',
          '@/service/',
          '@/stores/',
          '@/types/',
          '@/utils/',
          './',
          '../',
        ];

        return {
          ImportDeclaration(node) {
            if (typeof node.source.value !== 'string') {
              return;
            }
            if (!forbiddenPrefixes.some((prefix) => node.source.value.startsWith(prefix))) {
              return;
            }

            context.report({ messageId: 'owningModuleOnly', node: node.source });
          },
        };
      },
    },
    'routes-no-modules': {
      meta: {
        type: 'problem',
        docs: {
          description: 'Require routes to import file-route views instead of business Modules.',
        },
        messages: {
          viewsOnly: 'routes must import src/views route leaves, not business Modules.',
        },
        schema: [],
      },
      create(context) {
        return {
          ImportDeclaration(node) {
            if (typeof node.source.value !== 'string') {
              return;
            }
            if (!node.source.value.startsWith('@/modules/')) {
              return;
            }

            context.report({ messageId: 'viewsOnly', node: node.source });
          },
        };
      },
    },
    'no-re-exports': {
      meta: {
        type: 'problem',
        docs: {
          description:
            'Require callers to import the Module that owns the Implementation instead of using re-exports.',
        },
        messages: {
          directImport:
            'Re-export hides the owning Implementation and pollutes dependencies. Import the source file directly.',
        },
        schema: [],
      },
      create(context) {
        const filename = (context.filename || context.getFilename()).replaceAll('\\', '/');
        const approved = approvedReExports.some(
          ({ file }) => filename === file || filename.endsWith(`/${file}`),
        );

        if (approved) return {};

        return {
          Program(program) {
            const importedBindings = new Set();

            for (const statement of program.body) {
              if (statement.type !== 'ImportDeclaration') continue;

              for (const specifier of statement.specifiers) {
                importedBindings.add(specifier.local.name);
              }
            }

            for (const statement of program.body) {
              if (statement.type === 'ExportAllDeclaration') {
                context.report({ messageId: 'directImport', node: statement });
                continue;
              }

              if (statement.type === 'ExportNamedDeclaration') {
                if (statement.source) {
                  context.report({ messageId: 'directImport', node: statement });
                  continue;
                }

                for (const specifier of statement.specifiers) {
                  if (
                    specifier.local.type === 'Identifier' &&
                    importedBindings.has(specifier.local.name)
                  ) {
                    context.report({ messageId: 'directImport', node: specifier });
                  }
                }
                continue;
              }

              if (
                statement.type === 'ExportDefaultDeclaration' &&
                statement.declaration.type === 'Identifier' &&
                importedBindings.has(statement.declaration.name)
              ) {
                context.report({ messageId: 'directImport', node: statement });
              }
            }
          },
        };
      },
    },
  },
};

const config = defineConfig({
  react: true,
  typescript: true,
});
config.unshift({
  name: 'dsh-ecad-selection-generated-output',
  ignores: ['apps/dsh-tool-ecad-selection/lib/**'],
});
const tanstackQueryRecommended = tanstackQueryPlugin.configs['flat/recommended'].map((item) => ({
  ...item,
  files: ['src/**/*.{ts,tsx}'],
}));

const rulesToWarn = [
  'no-console',
  '@typescript-eslint/ban-ts-comment',
  '@typescript-eslint/no-unused-vars',
  '@eslint-react/no-nested-component-definitions',
  'preserve-caught-error',
  'regexp/no-unused-capturing-group',
  'regexp/no-dupe-disjunctions',
];

for (const item of config) {
  if (!item.rules) continue;

  for (const ruleName of rulesToWarn) {
    if (!(ruleName in item.rules)) continue;

    const currentRule = item.rules[ruleName];
    item.rules[ruleName] = Array.isArray(currentRule) ? ['warn', ...currentRule.slice(1)] : 'warn';
  }
}

config.push(...tanstackQueryRecommended);

// === Architecture gate: callers must import the owning Implementation directly ===
config.push({
  name: 'arch-no-re-exports',
  files: ['src/**/*.{ts,tsx}'],
  plugins: {
    architecture: architecturePlugin,
  },
  rules: {
    'architecture/no-deep-relative-imports': 'warn',
    'architecture/no-re-exports': 'error',
  },
});
// Route views are thin file-route leaves. They may import their owning business Module,
// but never reach through it into services, stores, infrastructure, or common code.
config.push({
  name: 'arch-route-view-boundary',
  files: ['src/views/home/index.tsx'],
  rules: {
    'architecture/route-view-boundary': 'error',
  },
});

config.push({
  name: 'arch-routes-boundary',
  files: ['src/routes/**/*.{ts,tsx}'],
  rules: {
    'architecture/routes-no-modules': 'error',
  },
});

// === Anti-regression: forbid DOM manipulation in verification business code ===
// Exempt: infrastructure bridge files that MUST use browser APIs
const pdfvBusinessPatterns = {
  patterns: [
    {
      object: 'document',
      property: 'querySelector',
      message: 'Use React refs or component state instead of document.querySelector',
    },
    {
      object: 'document',
      property: 'querySelectorAll',
      message: 'Use React refs or component state instead of document.querySelectorAll',
    },
    {
      object: 'document',
      property: 'getElementById',
      message: 'Use React refs or component state instead of document.getElementById',
    },
    {
      object: 'document',
      property: 'getElementsByClassName',
      message: 'Use React refs or component state instead of document.getElementsByClassName',
    },
    {
      property: 'innerHTML',
      message: 'Use React JSX or textContent instead of innerHTML',
    },
  ],
};

const pdfvGlobalEventPatterns = [
  {
    selector: 'CallExpression[callee.object.name="window"][callee.property.name="dispatchEvent"]',
    message: 'Use typed store actions instead of window.dispatchEvent',
  },
  {
    selector: 'NewExpression[callee.name="CustomEvent"]',
    message: 'Use typed store actions instead of new CustomEvent',
  },
];

// Strict rules for the target verification business Module.
config.push({
  name: 'pdfv-no-dom-manipulation',
  files: ['src/modules/verification/**/*.{ts,tsx}'],
  rules: {
    'no-restricted-properties': ['error', ...pdfvBusinessPatterns.patterns],
    'no-restricted-syntax': ['error', ...pdfvGlobalEventPatterns],
  },
});

// Override: exempt approved browser-API bridge files
config.push({
  name: 'pdfv-bridge-exemptions',
  files: ['src/modules/verification/components/schematic-iframe.tsx'],
  rules: {
    'no-restricted-properties': 'off',
    'no-restricted-syntax': 'off',
  },
});

// The following rules apply to the src directory structure.

// Gate 1 restricts direct access to axios, fetch, storage, window, and document in components.
config.push({
  name: 'arch-components-boundary',
  files: ['src/components/**/*.{ts,tsx}'],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          {
            group: ['axios'],
            message: 'Components must not import axios. Use hooks or props for data.',
          },
          {
            group: ['**/localStorage', '**/sessionStorage'],
            message: 'Components must not access storage directly. Use client/storage or hooks.',
          },
        ],
      },
    ],
    'no-restricted-properties': [
      'error',
      {
        object: 'window',
        message: 'Components must not access window directly. Use client/ or hooks.',
      },
      {
        object: 'document',
        message: 'Components must not access document directly. Use React refs.',
      },
    ],
    'no-restricted-globals': [
      'error',
      { name: 'fetch', message: 'Components must not call fetch. Use api/ hooks.' },
      {
        name: 'localStorage',
        message: 'Components must not access localStorage. Use client/storage.',
      },
      {
        name: 'sessionStorage',
        message: 'Components must not access sessionStorage. Use client/storage.',
      },
    ],
    'no-restricted-syntax': [
      'error',
      {
        selector: 'CallExpression[callee.object.name="localStorage"]',
        message: 'Components must not call localStorage directly. Use client/storage.',
      },
      {
        selector: 'CallExpression[callee.object.name="sessionStorage"]',
        message: 'Components must not call sessionStorage directly. Use client/storage.',
      },
    ],
  },
});

// Gate 4 disallows new global ambient business types in .d.ts files.
config.push({
  name: 'arch-no-ambient-globals',
  files: ['src/types/**/*.d.ts'],
  rules: {
    'no-restricted-syntax': [
      'error',
      {
        selector:
          'Program > TSTypeAliasDeclaration, Program > TSInterfaceDeclaration, Program > TSModuleDeclaration',
        message:
          'Do not declare ambient types in .d.ts. Use explicit export in .ts files under types/ instead.',
      },
    ],
  },
});
// Exempt platform declarations that must augment ambient types. Remove an entry when
// its owning integration no longer requires global TypeScript augmentation.
config.push({
  name: 'arch-no-ambient-globals-exempt',
  files: [
    'src/types/env.d.ts',
    'src/types/i18n.d.ts',
    'src/types/sensorsdata.d.ts',
    'src/types/svg.d.ts',
  ],
  rules: {
    'no-restricted-syntax': 'off',
  },
});

// Workspace packages use functional modules without custom classes.
config.push({
  name: 'packages-functional-no-classes',
  files: ['packages/**/*.{js,jsx,ts,tsx}'],
  rules: {
    'no-restricted-syntax': [
      'error',
      {
        selector: 'ClassDeclaration, ClassExpression',
        message:
          'Packages must use functions plus explicit state/data objects instead of custom classes.',
      },
    ],
  },
});

// Gate 5 disallows relative imports that traverse three or more parent directories.
config.push(...ecadSelectionEslintConfig);

export default config;
