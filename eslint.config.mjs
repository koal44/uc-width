import eslint from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';
import stylistic from '@stylistic/eslint-plugin';
import tsParser from '@typescript-eslint/parser';

export default defineConfig(
  eslint.configs.recommended,
  ...tseslint.configs.recommended.map((c) => ({ ...c, files: ['**/*.ts'] })),
  ...tseslint.configs.recommendedTypeChecked.map((c) => ({ ...c, files: ['**/*.ts'] })),
  {
    files: ['**/*.ts'],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        projectService: true,
      }
    },
    rules: {
      '@typescript-eslint/no-unnecessary-condition': ['warn', { allowConstantLoopConditions: false }],
    },
  },
  {
    files: ['**/*.ts'],
    plugins: {
      '@typescript-eslint': tseslint.plugin,
      '@stylistic': stylistic,
    },
    rules: {
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          varsIgnorePattern: '^_',
          argsIgnorePattern: '^_',
        },
      ],
      'no-explicit-any': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      'eqeqeq': 'warn',
      'semi': ['warn', 'always'],
      'quotes': ['warn', 'single', { avoidEscape: true, allowTemplateLiterals: true }],
      'comma-dangle': ['warn', {
        'arrays': 'always-multiline',
        'objects': 'always-multiline',
        'imports': 'always-multiline',
        'exports': 'always-multiline',
        'functions': 'only-multiline'
      }],
      'arrow-spacing': ['warn', { before: true, after: true }],
      'object-curly-spacing': ['warn', 'always'],
      'array-bracket-spacing': ['warn', 'never'],
      'block-spacing': ['warn', 'always'],
      'keyword-spacing': ['warn', { before: true, after: true }],
      'space-before-blocks': ['warn', 'always'],
      'no-console': 'off',
      'no-debugger': 'warn',
      'no-restricted-properties': [ 'warn',
        { object: 'console', property: 'log',  message: 'Use logger or remove.' },
      ],
      '@stylistic/space-infix-ops': ['warn', { int32Hint: false }],
      '@stylistic/no-trailing-spaces': ['warn'],
      '@stylistic/indent': ['warn', 2, {
        SwitchCase: 1,
        flatTernaryExpressions: true,
        MemberExpression: 1,
      }],
      '@stylistic/comma-spacing': ['warn', { before: false, after: true }],
      '@stylistic/key-spacing': ['warn', { beforeColon: false, afterColon: true, mode: 'minimum'}],
      '@stylistic/object-curly-newline': ['warn', {
        ObjectExpression: { multiline: true, consistent: true },
        ObjectPattern: { multiline: true, consistent: true },
        ExportDeclaration:{ multiline: true, minProperties: 6 },
        ImportDeclaration: { multiline: true, minProperties: 6 },
      }],
      '@stylistic/eol-last': ['warn', 'always'],
      '@stylistic/linebreak-style': ['warn', 'unix'],
      'no-unneeded-ternary': 'warn',
      'prefer-template': 'warn',
      '@stylistic/space-before-function-paren': ['warn', {
        anonymous: 'never', named: 'never', asyncArrow: 'always'
      }],
      'func-call-spacing': ['warn', 'never'],
      '@stylistic/quote-props': ['warn', 'as-needed'],
      '@typescript-eslint/consistent-type-definitions': ['warn', 'type'], // or 'interface'
      '@typescript-eslint/consistent-type-imports': ['warn', { prefer: 'type-imports' }],
      '@stylistic/arrow-parens': ['warn', 'always'],
      'curly': ['warn', 'multi-line', 'consistent'],
      '@stylistic/member-delimiter-style': ['warn', {
        multiline: {
          delimiter: 'semi',
          requireLast: true,
        },
        singleline: {
          delimiter: 'semi',
          requireLast: true,
        },
      }],
      '@stylistic/semi': ['warn', 'always'],
    }
  },
  {
    ignores: ['dist/**', 'eslint.config.mjs'],
  }
);
