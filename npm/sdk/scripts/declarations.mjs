import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

// The server schemas use Zod 3 declarations. Keep only their types, referenced
// through Zod 4's compatibility subpath. No validation code runs in the SDK.
for (const file of readdirSync('dist', { recursive: true })) {
  if (!/\.d\.[cm]?ts$/.test(file)) continue;
  const path = 'dist/' + file;
  const source = readFileSync(path, 'utf8');
  if (source.includes('@insforge/shared-schemas') || source.includes('undefined<')) {
    throw new Error('Unresolved schema types in ' + file);
  }
  writeFileSync(path, source.replace(/(['"])zod\1/g, "'zod/v3'"));
}
