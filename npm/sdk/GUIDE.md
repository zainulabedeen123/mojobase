# Mojobase JavaScript and TypeScript SDK

Use `@mojobase/sdk` in a browser, Node server or React Native app. This guide targets **1.2.0**. The SDK sends requests to your existing project. Installation does not run migrations, create accounts or change provider settings.

## Install the stable SDK

Run this in your app directory. The [npm package](https://www.npmjs.com/package/@mojobase/sdk) includes TypeScript definitions, mobile sign-in and server-side helpers.

```bash
npm install @mojobase/sdk
npm ls @mojobase/sdk
```

The first stable version is `1.2.0`. If you previously installed the beta or a local archive, run the same install command and confirm the version with `npm ls`. Commit the updated manifest and lockfile together. Use `npm ci` for repeatable builds. To pin this exact release use `npm install --save-exact @mojobase/sdk@1.2.0`.

To build your own archive, clone [the source](https://github.com/zainulabedeen123/mojobase), open `npm/sdk`, then run `npm ci`, `npm run typecheck`, `npm run test:run`, `npm run build`, `npm run smoke` and `npm pack`. Use Node 22 or 24 for this workflow. TypeScript consumers should use module resolution `bundler`, `node16` or `nodenext` for subpath exports.

## Connect a browser app

Open your project's **Connect** panel. Copy the project origin and public anon key. Use the project subdomain, without a dashboard path or `/api` suffix. With Vite put these values in `.env.local` and restart the dev server.

```text
VITE_MOJOBASE_URL=https://your-project.mojobase.dev
VITE_MOJOBASE_ANON_KEY=anon_replace_me
```

Create a single client in `src/mojobase.ts` and import it wherever you need it.

```ts
import { createClient } from '@mojobase/sdk'

export const db = createClient({
  baseUrl: import.meta.env.VITE_MOJOBASE_URL,
  anonKey: import.meta.env.VITE_MOJOBASE_ANON_KEY
})
```

Only the anon key belongs in client code. Apply row-level security and bucket policies in your project. Check with a second test account that one user cannot read the other's data. Keep admin API keys, database passwords, OAuth secrets and private keys on your server.

## Email and browser Google sign-in

Use credentials entered by a user. Handle each result separately. If email verification is enabled, prompt the user to check their inbox before treating registration as a session.

```ts
import { db } from './mojobase'

export async function register(email: string, password: string) {
  const { data, error } = await db.auth.signUp({ email, password })
  if (error) throw error
  return data
}

export async function login(email: string, password: string) {
  const { data, error } = await db.auth.signInWithPassword({ email, password })
  if (error) throw error
  return data?.user
}
```

Enable Google in **Authentication → Auth Methods**. Add your exact web return URL to the project's redirect allowlist. For example, allow `https://app.example.org/auth/complete` and configure your router to serve the app at that path. Keep the provider callback in Google Cloud unchanged when using Shared Keys.

```ts
export async function continueWithGoogle() {
  const { error } = await db.auth.signInWithOAuth('google', {
    redirectTo: window.location.origin + '/auth/complete'
  })
  if (error) throw error
}
```

For the hosted login page, use `await db.auth.redirectToSignIn({ redirectTo })` instead. Use a fixed return destination. On return, initialise the same browser client before your router clears the query. The client handles the one-time code automatically. Do not exchange it twice.

```ts
const { data, error } = await db.auth.getCurrentUser()
if (error || !data.user) {
  // Render sign-in again and offer a fresh attempt.
} else {
  // Use data.user.id as the application identity.
}
```

For a logout button, await `db.auth.signOut()` and clear any account-specific UI and cached data. For a full demo, see [Google social login](https://mojobase.dev/docs/core-concepts/authentication/social-login).

## Android and iOS with Expo or React Native

### Register the signed application

1. In **Authentication → Auth Methods → Mobile apps**, register the Android application ID and SHA-256 signing certificate fingerprints, the iOS bundle ID and App ID prefix, or both.
2. Copy the callback from the dashboard. Verify the applicable JSON files over HTTPS without redirects. Android uses `/.well-known/assetlinks.json` and iOS uses `/.well-known/apple-app-site-association`. An unregistered platform returns 404.
3. Configure the native build. For Play releases use the Play app signing certificate. For iOS enable Associated Domains in the provisioning profile. Follow the [signed device checks](https://mojobase.dev/docs/core-concepts/authentication/mobile-links) for Android Studio or Xcode.
4. For Expo, merge the following fields into your app configuration. Replace all sample identifiers and hosts. Preserve other URL handlers. Rebuild and install the signed app after changes. Expo Go cannot claim your app's production identity.

```json
{
  "expo": {
    "android": {
      "package": "org.example.app",
      "intentFilters": [{
        "action": "VIEW",
        "autoVerify": true,
        "category": ["BROWSABLE", "DEFAULT"],
        "data": [{
          "scheme": "https",
          "host": "your-project.mojobase.dev",
          "path": "/auth/mobile/callback"
        }]
      }]
    },
    "ios": {
      "bundleIdentifier": "org.example.app",
      "associatedDomains": ["applinks:your-project.mojobase.dev"]
    }
  }
}
```

### Create one mobile client

Install the SDK as above. In your Expo project run the following command.

```bash
npx expo install expo-crypto expo-secure-store react-native-url-polyfill
```

The full [Expo App.tsx example](https://github.com/zainulabedeen123/mojobase/blob/main/npm/sdk/examples/expo/App.tsx) also ships in `node_modules/@mojobase/sdk/examples/expo/App.tsx`. Replace its two project values. If you use Expo Router, put the listeners in the root layout and keep the helper outside the component.

```ts
import 'react-native-url-polyfill/auto'
import { Linking } from 'react-native'
import * as SecureStore from 'expo-secure-store'
import * as Crypto from 'expo-crypto'
import { createClient } from '@mojobase/sdk'
import { mobileAuth } from '@mojobase/sdk/mobile'

const client = createClient({
  baseUrl: 'https://your-project.mojobase.dev',
  anonKey: 'anon_replace_me',
  isServerMode: true,
  auth: { detectOAuthCallback: false }
})

const mobile = mobileAuth(client, {
  openURL: url => Linking.openURL(url),
  storage: {
    getItem: SecureStore.getItemAsync,
    setItem: SecureStore.setItemAsync,
    removeItem: SecureStore.deleteItemAsync
  },
  crypto: {
    randomBytes: Crypto.getRandomBytesAsync,
    async sha256(text) {
      const bytes = Uint8Array.from([...text], c => c.charCodeAt(0))
      return new Uint8Array(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes))
    }
  },
  onRefreshError: () => console.warn('Could not refresh. Retry when online.')
})
```

Here `isServerMode` selects the mobile token flow. Use the public anon key. For bare React Native supply equivalent secure storage, URL handling and cryptographic adapters. Never use plaintext AsyncStorage for credentials. The crypto adapter is optional when Web Crypto provides secure randomness and SHA-256.

### Connect the button and the return link

Call `await mobile.signInWithGoogle()` when the user taps the button. It resolves when the system browser opens. It does not mean the account is signed in. Your browser adapter must resolve on launch. Never wait for a returned URL inside `openURL`.

Register the following listener once at startup. Pass cold and warm links to the same handler. Remove listeners on unmount. The mobile helper rejects failures with exceptions, so catch them at the UI boundary.

```ts
async function receive(url: string) {
  const user = await mobile.handleURL(url)
  if (user) showAccount(user.id)
}

const subscription = Linking.addEventListener('url', ({ url }) => {
  void receive(url).catch(showRetry)
})

async function start() {
  const url = await Linking.getInitialURL()
  if (url?.startsWith(mobile.callbackURL + '?')) {
    await receive(url)
  } else {
    const user = await mobile.restoreSession()
    if (user) showAccount(user.id)
  }
}

void start().catch(showRetry)
// On teardown call subscription.remove() and mobile.stopAutoRefresh().
```

Implement `showAccount` and `showRetry` in your app. Avoid logging the incoming URL, credentials or raw server errors. The helper validates the project and exact path, consumes the pending verifier once and exchanges `insforge_code` for a session. The project code lasts five minutes. A pending sign-in expires after 15 minutes. Starting again replaces the previous attempt. Only one attempt per project is supported.

| Method | Use |
| --- | --- |
| `mobile.callbackURL` | Compare this exact HTTPS URL with the dashboard. |
| `signInWithGoogle()` | Generate a fresh PKCE challenge, save the verifier and open Google. |
| `handleURL(url)` | Return the user after a successful exchange. Ignore unrelated links and duplicate deliveries with a null result. |
| `cancel()` | Discard a pending sign-in when the browser closes without a callback. |
| `restoreSession()` | Reconnect on launch or foreground. Return null when no saved refresh token exists. |
| `refreshSession()` | Request fresh tokens immediately. Network failures preserve the saved token for retry. |
| `stopAutoRefresh()` | Cancel the current refresh timer on teardown. |
| `signOut()` | Clear the pending login, saved refresh token and in-memory session. Use this method for mobile logout. |

The access token stays in memory. The helper stores rotated refresh tokens using your adapter. It schedules renewal before expiry when the runtime can read the JWT expiry. Mobile operating systems can suspend timers. Call `restoreSession()` on foreground and after reconnecting. Clear protected views on sign-out or rejected credentials. This helper uses the hosted Google browser flow. It does not require a Google native client secret or register app links for you.

## Query data and upload files

The following examples assume an existing `tasks` table with `id`, `title` and `done` columns, an `avatars` bucket and a deployed `summarize` function. These examples perform writes. Use a test project and policies scoped to the current user.

```ts
const tasks = await db.database.from('tasks')
  .select('id,title,done').eq('done', false).limit(20)
if (tasks.error) throw tasks.error

const created = await db.database.from('tasks')
  .insert({ title: 'Try Mojobase', done: false }).select('id').single()
if (created.error) throw created.error

const updated = await db.database.from('tasks')
  .update({ done: true }).eq('id', created.data.id)
if (updated.error) throw updated.error

async function uploadAvatar(userId: string, file: File) {
  const result = await db.storage.from('avatars').upload(userId + '/avatar.png', file)
  if (result.error) throw result.error
  return result.data
}

const summary = await db.functions.invoke('summarize', { body: { text: 'Example' } })
if (summary.error) throw summary.error
```

For realtime, connect with `await db.realtime.connect()`, subscribe with `await db.realtime.subscribe('tasks')` and register an event listener with `db.realtime.on('task.updated', handler)`. Your backend must emit that event. Unsubscribe and disconnect when leaving. AI model calls use `db.ai.chat.completions.create`. Check your project's provider configuration, access controls and usage costs before making calls.

## Node and Next.js

CommonJS can use `const { createClient } = require('@mojobase/sdk')`. For a request on behalf of a user, supply their access token in a separate client for that request. Never reuse a signed-in server client between users.

```ts
import { cookies } from 'next/headers'
import { createServerClient } from '@mojobase/sdk/ssr'

export async function currentUser() {
  const client = createServerClient({
    baseUrl: process.env.NEXT_PUBLIC_MOJOBASE_URL,
    anonKey: process.env.NEXT_PUBLIC_MOJOBASE_ANON_KEY,
    cookies: await cookies()
  })
  const { data, error } = await client.auth.getCurrentUser()
  if (error) throw error
  return data.user
}
```

The server example reads existing session cookies. Configure your sign-in and refresh handlers separately. See `createAuthActions`, `createRefreshAuthRouter` and `updateSession` in the [SDK reference](https://github.com/zainulabedeen123/mojobase/blob/main/npm/sdk/SDK-REFERENCE.md). For a privileged administrative job, use `createAdminClient({ baseUrl, apiKey })` in a server-only module with a secret from your environment. Never expose that client through a generic proxy.

## Migration and release checks

Existing REST integrations and `@insforge/sdk` applications can stay on their current versions. Try the SDK on a separate branch with a test project. Replace the import in one integration at a time. Keep the same project origin and public key. The legacy client and error class names remain available. Avoid running two callback handlers on the same page. Allow for a fresh login when changing session storage.

- Verify sign-in, account isolation, logout, reload, token expiry and access denied cases.
- Test both signed platforms with the app terminated and already running. Try cancellation, airplane mode, a second delivery and a callback for another project.
- If the browser stays on the fallback page, verify the installed signing identity, supported link preferences and Apple association cache. Do not copy codes manually.
- If npm cannot find the package, check the exact version and registry, or install the archive. If a native bundler requests Node crypto, check the installed version and Metro's React Native export resolution.
- To roll back, restore the previous imports, package manifest and lockfile and run `npm ci`. No project schema rollback is required. Remove mobile registrations only if no released app still needs them.
