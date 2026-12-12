export default [
  {
    files: ['**/*.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
    rules: {
      'no-duplicate-case': 'error',
      'no-dupe-keys': 'error',
      'no-func-assign': 'error',
      'no-const-assign': 'error',
      'no-async-promise-executor': 'error',
      'no-cond-assign': 'error',
      'no-redeclare': 'error',
      'no-unreachable': 'error',
      'no-unsafe-finally': 'error',
      'no-eval': 'error',
      'no-debugger': 'error',
      'no-self-assign': 'error',
      'valid-typeof': 'error',
    },
  },
];
