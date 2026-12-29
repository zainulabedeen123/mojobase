# Social login with Google

Open **Authentication → Auth Methods** in a test project. Enable Google with **Shared Keys** if needed. Copy its public URL from **Connect**.

From this directory, using Node.js 22 or newer, replace the sample host and run

```sh
node server.mjs https://your-project.mojobase.dev
```

Open http://127.0.0.1:4317/ in a browser. Try the hosted screen and direct Google button with the same test account. Reload, compare user IDs, and sign out. A real login creates or links a project user. No admin key, npm install or Google client secret is needed. Serve the HTML through the example server.

This local demo keeps sessions in memory for ten minutes and discards refresh tokens. Sign-out clears the local session. Ctrl+C stops the demo. For production, read the [implementation guide](../../docs-site/content/pages/core-concepts/authentication/social-login.mdx).

Run `node --test server.test.mjs` for local tests with simulated project responses.
