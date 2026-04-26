// Minimal babel config for Jest testing
// Uses only @babel/plugin-syntax-* packages which are already installed
module.exports = {
  plugins: [
    '@babel/plugin-syntax-typescript',
    '@babel/plugin-syntax-class-properties',
    '@babel/plugin-syntax-private-property-in-object',
    '@babel/plugin-syntax-nullish-coalescing-operator',
    '@babel/plugin-syntax-optional-chaining'
  ],
  // Override for TypeScript files only
  overrides: [
    {
      test: /\.tsx?$/,
      plugins: [
        '@babel/plugin-syntax-typescript'
      ]
    }
  ]
};
