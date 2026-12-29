import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    mobile: 'src/mobile.ts',
    ssr: 'src/ssr.ts',
    'ssr/middleware': 'src/ssr/middleware.ts',
  },
  format: ['cjs', 'esm'],
  dts: { resolve: true },
  splitting: false,
  sourcemap: true,
  clean: true,
  minify: false,
  define: { __MOJOBASE_NATIVE__: 'false' },
  external: ['socket.io-client', '@supabase/postgrest-js', 'zod'],
});
