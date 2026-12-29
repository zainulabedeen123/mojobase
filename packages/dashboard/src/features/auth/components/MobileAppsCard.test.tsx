import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { MobileAppsCard } from './MobileAppsCard';
import { apiClient } from '#lib/api/client';

vi.mock('#lib/api/client', () => ({ apiClient: { request: vi.fn() } }));
const callback = 'https://example.mojobase.dev/auth/mobile/callback';
const android = {
  name: 'Example',
  packageName: 'org.example.demo',
  fingerprints: ['AB'.repeat(32)],
};
const ios = { name: 'iOS Demo', prefix: 'ABCDE12345', bundleId: 'org.example.ios' };

it('generates Android and iOS configuration and retains the other platform on removal', async () => {
  const api = vi.mocked(apiClient.request);
  api
    .mockResolvedValueOnce({ links: { android: null, ios: null }, callback })
    .mockResolvedValueOnce({ links: { android, ios: null }, callback })
    .mockResolvedValueOnce({ links: { android, ios }, callback })
    .mockResolvedValueOnce({ links: { android, ios: null }, callback });
  render(<MobileAppsCard />);
  const click = (text: string) => fireEvent.click(screen.getByRole('button', { name: text }));
  const enter = (name: RegExp, value: string) =>
    fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
  expect(api).not.toHaveBeenCalled();
  click('Configure mobile apps');
  await screen.findByText('Register app');
  enter(/display name/, android.name);
  enter(/Package name/, android.packageName);
  enter(/SHA-256/, android.fingerprints[0]);
  click('Register app');
  expect(await screen.findByText(/android:autoVerify/)).toHaveTextContent(
    'android:path="/auth/mobile/callback"'
  );
  expect(screen.getByText('View assetlinks.json')).toHaveAttribute(
    'href',
    'https://example.mojobase.dev/.well-known/assetlinks.json'
  );
  click('iOS');
  enter(/display name/, ios.name);
  enter(/Bundle ID/, ios.bundleId);
  enter(/prefix/, ios.prefix);
  click('Register app');
  expect(await screen.findByText('applinks:example.mojobase.dev')).toBeVisible();
  expect(JSON.parse(String(api.mock.calls[2][1]?.body)).next).toEqual({ android, ios });
  vi.spyOn(window, 'confirm').mockReturnValueOnce(true);
  click('Remove registration');
  await screen.findByText(/Registration removed/);
  expect(JSON.parse(String(api.mock.calls[3][1]?.body)).next).toEqual({ android, ios: null });
  vi.restoreAllMocks();
});
