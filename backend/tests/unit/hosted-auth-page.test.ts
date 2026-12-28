import { describe, expect, it } from 'vitest';
import vm from 'vm';
import {
  readableTextColor,
  renderHostedAuthPage,
  type HostedAuthPageData,
} from '../../src/api/routes/hosted-auth/page';
import { HOSTED_AUTH_SCRIPT } from '../../src/api/routes/hosted-auth/client-script';

const DATA: HostedAuthPageData = {
  view: 'sign-in',
  target: null,
  problem: null,
  anonKey: 'anon',
  config: {
    oAuthProviders: ['google'],
    customOAuthProviders: [],
    requireEmailVerification: false,
    passwordMinLength: 6,
    requireNumber: false,
    requireLowercase: false,
    requireUppercase: false,
    requireSpecialChar: false,
    verifyEmailMethod: 'code',
    resetPasswordMethod: 'code',
    disableSignup: false,
    passwordSignInEnabled: true,
    emailCodeSignInEnabled: true,
    magicLinkSignInEnabled: true,
    appName: null,
    appLogoUrl: null,
    brandColor: null,
    emailDeliveryAvailable: true,
  },
};

const render = (config: Partial<HostedAuthPageData['config']>) =>
  renderHostedAuthPage({ ...DATA, config: { ...DATA.config, ...config } }, 'nonce');

describe('renderHostedAuthPage', () => {
  it('keeps hostile branding from breaking out of the markup or the data block', () => {
    const html = render({
      appName: '</script><script>alert(1)</script>',
      appLogoUrl: 'https://x.example/"onerror="alert(1)',
    });

    expect(html).not.toContain('<script>alert(1)');
    expect(html).not.toContain('"onerror="');
    const json = html.match(/id="page-data">(.*?)<\/script>/s)?.[1] ?? '';
    expect(JSON.parse(json).config.appName).toBe('</script><script>alert(1)</script>');
  });

  it('ignores a brand color that is not a plain hex color', () => {
    expect(render({ brandColor: '#7c3aed' })).toContain('--brand:#7c3aed');
    expect(render({ brandColor: 'red}body{display:none' })).toContain('--brand:#18181b');
  });

  it('picks a readable text color for the brand color', () => {
    expect(readableTextColor('#ffffff')).toBe('#000000');
    expect(readableTextColor('#ffe600')).toBe('#000000');
    expect(readableTextColor('#18181b')).toBe('#ffffff');
    expect(readableTextColor('#7c3aed')).toBe('#ffffff');
  });

  it('serves a client script that parses', () => {
    expect(() => new vm.Script(HOSTED_AUTH_SCRIPT)).not.toThrow();
  });
});
