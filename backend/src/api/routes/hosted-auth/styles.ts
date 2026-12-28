/** Stylesheet of the hosted sign-in pages. --brand and --on-brand are set per project. */
export const HOSTED_AUTH_STYLES = `
:root {
  color-scheme: light dark;
  --bg: #f4f4f5;
  --card: #ffffff;
  --text: #18181b;
  --muted: #63636b;
  --border: #d9d9de;
  --field: #ffffff;
  --hover: #f4f4f5;
  --danger: #b42318;
  --danger-bg: #fef3f2;
  --notice-bg: #f4f4f5;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #0c0c0e;
    --card: #17171a;
    --text: #f4f4f5;
    --muted: #a5a5ae;
    --border: #36363c;
    --field: #0f0f11;
    --hover: #222226;
    --danger: #fda29b;
    --danger-bg: #35150f;
    --notice-bg: #222226;
  }
}
* { box-sizing: border-box; }
[hidden] { display: none !important; }
body {
  margin: 0;
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px 16px;
  background: var(--bg);
  color: var(--text);
  font: 15px/1.5 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
}
.card {
  width: 100%;
  max-width: 400px;
  padding: 32px;
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 14px;
}
.logo { display: block; height: 40px; max-width: 200px; margin-bottom: 20px; object-fit: contain; }
h1 { margin: 0 0 4px; font-size: 21px; line-height: 1.3; font-weight: 600; text-wrap: balance; }
.subtitle { margin: 0 0 24px; color: var(--muted); overflow-wrap: anywhere; }
form, .stack { display: grid; gap: 14px; }
label { display: grid; gap: 6px; font-size: 14px; font-weight: 500; }
.label-row { display: flex; justify-content: space-between; }
input {
  width: 100%;
  height: 44px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--field);
  color: var(--text);
  font: inherit;
  font-size: 16px;
}
input.code { font-size: 22px; letter-spacing: 0.35em; text-align: center; font-variant-numeric: tabular-nums; }
button { font: inherit; cursor: pointer; }
button:disabled { cursor: default; opacity: 0.6; }
.primary, .secondary {
  width: 100%;
  min-height: 44px;
  padding: 8px 16px;
  border-radius: 8px;
  font-weight: 550;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
}
.primary { border: 1px solid transparent; background: var(--brand); color: var(--on-brand); }
@media (prefers-color-scheme: dark) { .primary { border-color: var(--border); } }
.primary:hover:not(:disabled) { opacity: 0.9; }
.secondary { border: 1px solid var(--border); background: var(--card); color: var(--text); }
.secondary:hover:not(:disabled) { background: var(--hover); }
.link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--text);
  font-weight: 500;
  text-decoration: underline;
  text-underline-offset: 3px;
}
:focus-visible { outline: 2px solid var(--text); outline-offset: 2px; }
.divider { display: flex; align-items: center; gap: 12px; margin: 18px 0; color: var(--muted); font-size: 13px; }
.divider::before, .divider::after { content: ''; flex: 1; border-top: 1px solid var(--border); }
.error, .notice { margin: 0 0 16px; padding: 10px 12px; border-radius: 8px; font-size: 14px; overflow-wrap: anywhere; }
.error { background: var(--danger-bg); color: var(--danger); }
.notice { background: var(--notice-bg); }
.hint { margin: 0; color: var(--muted); font-size: 13px; font-weight: 400; }
.switch { margin: 22px 0 0; text-align: center; color: var(--muted); font-size: 14px; }
.actions { margin-top: 16px; display: flex; flex-wrap: wrap; gap: 8px 20px; justify-content: center; font-size: 14px; }
.footer { margin: 20px 0 0; color: var(--muted); font-size: 13px; }
.footer a { color: inherit; }
`;
