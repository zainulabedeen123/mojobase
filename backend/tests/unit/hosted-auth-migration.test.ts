import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const sql = fs.readFileSync(
  path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../src/infra/database/migrations/068_add-hosted-auth.sql'
  ),
  'utf8'
);

describe('068_add-hosted-auth migration', () => {
  it('can run twice', () => {
    const added = sql.match(/ADD COLUMN/gi) ?? [];
    expect(added.length).toBeGreaterThanOrEqual(7);
    expect(sql.match(/ADD COLUMN IF NOT EXISTS/gi)).toHaveLength(added.length);
    expect(sql).toMatch(/ON CONFLICT \(template_type\) DO NOTHING/i);
  });

  it('seeds the sign-in link template', () => {
    expect(sql).toContain("'sign-in-link'");
    expect(sql).toContain('{{ link }}');
  });
});
