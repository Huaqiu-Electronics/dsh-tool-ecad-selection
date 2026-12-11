export const ecadSelectionEslintConfig = [
  {
    name: 'dsh-no-void-operator',
    files: ['apps/dsh-tool-ecad-selection/{src,tests,scripts}/**/*.{ts,tsx,mjs}'],
    rules: { 'no-void': 'error' },
  },
  {
    name: 'dsh-explicit-types-and-function-ownership',
    files: ['apps/dsh-tool-ecad-selection/src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'TSAsExpression:not([typeAnnotation.type="TSTypeReference"][typeAnnotation.typeName.name="const"]), TSTypeAssertion',
          message:
            'Use precise declared types or validate external data instead of type assertions.',
        },
        {
          selector: 'TSAnyKeyword',
          message: 'Use a precise type, or unknown at an external boundary.',
        },
        {
          selector: 'CallExpression > :matches(ArrowFunctionExpression, FunctionExpression).callee',
          message:
            'Extract immediately invoked functions into named functions with explicit inputs.',
        },
        {
          selector:
            ':matches(FunctionDeclaration, FunctionExpression, ArrowFunctionExpression) VariableDeclarator > :matches(ArrowFunctionExpression, FunctionExpression)',
          message:
            'Move local helper closures to module functions or class methods with explicit inputs.',
        },
        {
          selector:
            ':matches(FunctionDeclaration, FunctionExpression, ArrowFunctionExpression) FunctionDeclaration',
          message: 'Move nested helper declarations to module scope with explicit inputs.',
        },
        {
          selector: 'BinaryExpression[operator="in"][right.name=/^(error|cause|failure)$/]',
          message:
            'Classify runtime errors with instanceof and decode serialized failures at their boundary.',
        },
      ],
    },
  },
  {
    name: 'dsh-no-bind-callbacks',
    files: ['apps/dsh-tool-ecad-selection/src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-properties': [
        'error',
        {
          property: 'bind',
          message: 'Use class field arrow functions or explicit inline callbacks instead of bind.',
        },
      ],
    },
  },
];
