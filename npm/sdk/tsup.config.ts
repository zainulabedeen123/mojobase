import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    mobile: 'src/mobile.ts',
    ssr: 'src/ssr.ts',
    'ssr/middleware': 'src/ssr/middleware.ts',
  },
  format: ['cjs', 'esm'],
  dts: true,
  splitting: false,
  sourcemap: true,
  clean: true,
  minify: false,
  define: { __MOJOBASE_NATIVE__: 'false' },
  // The schema package only exports ESM, so CommonJS consumers cannot require it.
  noExternal: ['@insforge/shared-schemas', 'zod'],
  external: ['socket.io-client'],
});
