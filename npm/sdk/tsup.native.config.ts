import { defineConfig } from 'tsup';

// Metro resolves even the Node-only dynamic crypto import in the browser bundle.
export default defineConfig({
  entry: { native: 'src/index.ts' },
  platform: 'browser',
  format: ['cjs', 'esm'],
  splitting: false,
  clean: false,
  noExternal: ['@insforge/shared-schemas', 'zod'],
  define: { __MOJOBASE_NATIVE__: 'true' },
});
