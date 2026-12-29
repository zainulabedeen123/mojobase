import { useState, type FormEvent } from 'react';
import { Smartphone } from 'lucide-react';
import { Button, CopyButton, Input } from '@insforge/ui';
import { apiClient } from '#lib/api/client';

interface Links {
  android: { name: string; packageName: string; fingerprints: string[] } | null;
  ios: { name: string; prefix: string; bundleId: string } | null;
}
type Settings = { links: Links; callback: string };
const endpoint = '/auth/mobile-links';

function Snippet({ title, value }: { title: string; value: string }) {
  return (
    <div className="mt-4 min-w-0">
      <div className="mb-1 flex items-center gap-2 text-sm font-medium">
        {title}
        <CopyButton text={value} />
      </div>
      <pre className="overflow-auto rounded bg-[var(--alpha-8)] p-3 text-xs">
        <code>{value}</code>
      </pre>
    </div>
  );
}

export function MobileAppsCard() {
  const [settings, setSettings] = useState<Settings>();
  const [platform, setPlatform] = useState<keyof Links>('android');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const android = platform === 'android';
  const saved = settings?.links[platform];
  const url = settings && new URL(settings.callback);
  const file = android ? 'assetlinks.json' : 'apple-app-site-association';

  async function load() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const data: Settings = await apiClient.request(endpoint);
      if (!data?.links || !data.callback) {
        throw new Error('Mobile settings are unavailable.');
      }
      setSettings(data);
      setOpen(true);
    } catch {
      setError('Could not load mobile settings. Check the project version and retry.');
    } finally {
      setBusy(false);
    }
  }

  async function save(next: Links) {
    if (!settings) {
      return;
    }
    setBusy(true);
    setNotice('');
    setError('');
    try {
      const data: Settings = await apiClient.request(endpoint, {
        method: 'PUT',
        body: JSON.stringify({ previous: settings.links, next }),
      });
      setSettings(data);
      setNotice(
        data.links[platform]
          ? 'Saved. Open the verification file below, then test your signed app.'
          : 'Registration removed. Devices may cache previous associations.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save mobile settings.');
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!settings) {
      return;
    }
    const values = new FormData(event.currentTarget);
    const read = (key: string) => String(values.get(key) ?? '').trim();
    const name = read('name');
    const next = { ...settings.links };
    if (android) {
      next.android = {
        name,
        packageName: read('packageName'),
        fingerprints: read('fingerprints')
          .split(/[\n,]+/)
          .map((value) => value.trim())
          .filter(Boolean),
      };
    } else {
      next.ios = { name, prefix: read('prefix'), bundleId: read('bundleId') };
    }
    void save(next);
  }

  return (
    <section className="mt-3 min-w-0 rounded border border-[var(--alpha-8)] bg-card p-6 text-foreground">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-medium">
            <Smartphone size={17} /> Mobile apps
          </h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Return from sign-in with Android App Links or iOS Universal Links.
          </p>
        </div>
        <Button
          variant="secondary"
          disabled={busy}
          aria-expanded={open}
          onClick={() => (open ? setOpen(false) : void load())}
        >
          {open ? 'Close' : busy ? 'Loading…' : 'Configure mobile apps'}
        </Button>
      </div>
      {open && settings && url && (
        <div className="mt-5 border-t border-[var(--alpha-8)] pt-4">
          <a
            href="https://mojobase.dev/docs/core-concepts/authentication/mobile-links"
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm underline"
          >
            Read the mobile setup guide
          </a>
          <div className="my-4 flex flex-wrap gap-2">
            {(['android', 'ios'] as const).map((key) => (
              <Button
                type="button"
                key={key}
                aria-pressed={platform === key}
                disabled={busy}
                variant={platform === key ? 'primary' : 'secondary'}
                onClick={() => {
                  setPlatform(key);
                  setNotice('');
                  setError('');
                }}
              >
                {key === 'android' ? 'Android' : 'iOS'}
                {settings.links[key] ? ' · Registered' : ''}
              </Button>
            ))}
          </div>
          <form key={platform + JSON.stringify(saved)} onSubmit={submit}>
            <fieldset disabled={busy} className="grid min-w-0 gap-4 text-sm sm:grid-cols-2">
              <label className="grid gap-1">
                App display name
                <Input
                  required
                  name="name"
                  maxLength={60}
                  defaultValue={saved?.name}
                  placeholder="My app"
                />
              </label>
              {android ? (
                <>
                  <label className="grid gap-1">
                    Package name
                    <Input
                      required
                      name="packageName"
                      defaultValue={settings.links.android?.packageName}
                      placeholder="com.example.app"
                    />
                  </label>
                  <label className="grid gap-1 sm:col-span-2">
                    SHA-256 signing fingerprints
                    <textarea
                      className="w-full rounded border border-[var(--alpha-8)] bg-transparent p-2 font-mono text-xs"
                      name="fingerprints"
                      required
                      rows={3}
                      defaultValue={settings.links.android?.fingerprints.join('\n')}
                      placeholder="One SHA-256 fingerprint per line"
                    />
                    <span className="text-xs text-muted-foreground">
                      Use the Play app signing certificate for Play builds. Add up to 10
                      fingerprints, one per line.
                    </span>
                  </label>
                </>
              ) : (
                <>
                  <label className="grid gap-1">
                    Bundle ID
                    <Input
                      required
                      name="bundleId"
                      defaultValue={settings.links.ios?.bundleId}
                      placeholder="com.example.app"
                    />
                  </label>
                  <label className="grid gap-1 sm:col-span-2">
                    Apple App ID prefix (usually Team ID)
                    <Input
                      required
                      name="prefix"
                      defaultValue={settings.links.ios?.prefix}
                      placeholder="ABCDE12345"
                    />
                  </label>
                </>
              )}
            </fieldset>
            <p className="mt-3 text-[13px] text-muted-foreground">
              Saving publishes the app identifier and association details on this project domain.
              Only register apps you control. Never enter a private signing key.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button type="submit" disabled={busy}>
                {busy ? 'Saving…' : saved ? 'Save changes' : 'Register app'}
              </Button>
              {saved && (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        'Remove this registration? Installed apps may stop receiving sign-in links.'
                      )
                    ) {
                      void save({ ...settings.links, [platform]: null });
                    }
                  }}
                >
                  Remove registration
                </Button>
              )}
            </div>
          </form>
          {notice && (
            <p className="mt-3 text-sm" role="status">
              {notice}
            </p>
          )}
          {saved && (
            <div className="mt-4 min-w-0 border-t border-[var(--alpha-8)] pt-4 text-sm">
              <a
                className="underline"
                target="_blank"
                rel="noopener noreferrer"
                href={url.origin + '/.well-known/' + file}
              >
                View {file}
              </a>
              <Snippet title="App callback URL" value={settings.callback} />
              <Snippet
                title={
                  android
                    ? 'AndroidManifest.xml · inside your activity'
                    : 'Xcode · Associated Domains'
                }
                value={
                  android
                    ? `<intent-filter android:autoVerify="true">
  <action android:name="android.intent.action.VIEW" />
  <category android:name="android.intent.category.DEFAULT" />
  <category android:name="android.intent.category.BROWSABLE" />
  <data android:scheme="https" android:host="${url.hostname}"
        android:path="${url.pathname}" />
</intent-filter>`
                    : 'applinks:' + url.hostname
                }
              />
            </div>
          )}
        </div>
      )}
      {error && (
        <p className="mt-3 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
