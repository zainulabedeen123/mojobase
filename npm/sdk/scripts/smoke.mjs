// Exercise only the files a consumer receives. Run after npm run build.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const temp = mkdtempSync(join(tmpdir(), 'mojobase-sdk-'));
const npm = (args, cwd) =>
  execFileSync(process.execPath, [process.env.npm_execpath, ...args], { cwd, encoding: 'utf8' });
try {
  const [pack] = JSON.parse(npm(['pack', '--json', '--pack-destination', temp], process.cwd()));
  assert.equal(pack.name, '@mojobase/sdk');
  for (const name of [
    'dist/native.js',
    'dist/mobile.mjs',
    'dist/mobile.d.ts',
    'examples/expo/App.tsx',
    'GUIDE.md',
    'LICENSE',
    'NOTICE',
  ]) {
    assert.ok(
      pack.files.some((f) => f.path === name),
      name
    );
  }
  assert.ok(!pack.files.some((f) => /\.env|\.npmrc|\.pem$|\.test\.ts$/.test(f.path)));
  writeFileSync(join(temp, 'package.json'), '{"private":true}');
  npm(['install', '--no-audit', '--no-fund', '--ignore-scripts', './' + pack.filename], temp);
  writeFileSync(
    join(temp, 'consumer.mts'),
    `
    import {createClient, type UserSchema} from '@mojobase/sdk';
    import {mobileAuth, type MobileOptions} from '@mojobase/sdk/mobile';
    import {createServerClient} from '@mojobase/sdk/ssr';
    import {updateSession} from '@mojobase/sdk/ssr/middleware';
    declare const options: MobileOptions;
    const client = createClient({baseUrl:'https://example.org',isServerMode:true});
    const user: UserSchema | null = await mobileAuth(client,options).restoreSession();
    const id: string | undefined = user?.id;
    // @ts-expect-error User IDs are strings.
    const invalid: number = user!.id;
    await client.auth.signInWithPassword({email:'qa@example.org',password:'placeholder'});
    void createServerClient;
    void updateSession;
  `
  );
  execFileSync(
    process.execPath,
    [
      resolve('node_modules/typescript/bin/tsc'),
      '--strict',
      '--target',
      'es2022',
      '--module',
      'nodenext',
      '--noEmit',
      'consumer.mts',
    ],
    { cwd: temp, stdio: 'inherit' }
  );
  const source = `
    import assert from 'node:assert/strict';
    import {createRequire} from 'node:module';
    const require = createRequire(import.meta.url);
    for (const [path,method] of [['','createClient'],['/mobile','mobileAuth'],['/ssr','createServerClient'],['/ssr/middleware','updateSession']]) {
      const id='@mojobase/sdk'+path;
      assert.equal(typeof (await import(id))[method],'function',id);
      assert.equal(typeof require(id)[method],'function',id);
    }
    const {createClient,MojobaseClient,InsForgeClient}=await import('@mojobase/sdk');
    assert.equal(MojobaseClient,InsForgeClient);
    const client=createClient({baseUrl:'https://qa.example.org',anonKey:'anon_qa',fetch:async (url,init)=>{
      assert.ok(url.includes('/api/database/records/tasks'));
      assert.equal(new Headers(init.headers).get('authorization'),'Bearer anon_qa');
      return Response.json([{id:1}]);
    }});
    const result=await client.database.from('tasks').select('id');
    assert.deepEqual(result.data,[{id:1}]);
    for(const name of ['auth','storage','functions','realtime','ai','payments','emails'])assert.ok(client[name],name);
  `;
  writeFileSync(join(temp, 'smoke.mjs'), source);
  for (const flags of [[], ['--conditions=react-native']]) {
    execFileSync(process.execPath, [...flags, 'smoke.mjs'], { cwd: temp, stdio: 'inherit' });
  }
  console.log('Installed archive passed CommonJS, ESM, SSR and native export checks.');
} finally {
  rmSync(temp, { recursive: true, force: true });
}
