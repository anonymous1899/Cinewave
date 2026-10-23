const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
module.exports = defineConfig([expoConfig, {
  ignores: ['android/**', 'ios/**', '.backend/**', 'backend/**', 'work/**'],
}, {
  // Compiler migration guidance remains visible; this app does not enable React Compiler.
  rules: { 'react-hooks/set-state-in-effect': 'warn', 'react-hooks/refs': 'warn' },
}, {
  files: ['src/Watch.tsx'],
  // Expo Video exposes documented imperative native-player setters such as currentTime.
  rules: { 'react-hooks/immutability': 'off' },
}]);
