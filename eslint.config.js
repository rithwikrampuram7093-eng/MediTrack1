const react = require('eslint-plugin-react');
module.exports = [
  { ignores: ['node_modules/**', 'frontend/dist/**', 'backend/node_modules/**', 'backend/frontend/**'] },
  {
    files: ['backend/**/*.js', 'backend/*.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'commonjs', globals: { process: 'readonly', require: 'readonly', module: 'readonly', __dirname: 'readonly', console: 'readonly', Buffer: 'readonly', URL: 'readonly', setTimeout: 'readonly', describe: 'readonly', test: 'readonly', expect: 'readonly', jest: 'readonly', beforeAll: 'readonly', afterAll: 'readonly' } },
    rules: { 'no-undef': 'error', 'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }] }
  },
  {
    files: ['frontend/src/**/*.{js,jsx}'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', parserOptions: { ecmaFeatures: { jsx: true } }, globals: { window: 'readonly', document: 'readonly', console: 'readonly', Intl: 'readonly', Date: 'readonly', Math: 'readonly', setTimeout: 'readonly', clearTimeout: 'readonly', import: 'readonly' } },
    plugins: { react },
    rules: { 'no-undef': 'error', 'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }], 'react/jsx-uses-vars': 'error', 'react/jsx-uses-react': 'error' }
  }
];
