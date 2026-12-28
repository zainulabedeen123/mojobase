import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '#lib/i18n';
import { EmailSignInMethods } from '#features/auth/components/EmailSignInMethods';
import { HostedSignInCard } from '#features/auth/components/HostedSignInCard';

const mocks = vi.hoisted(() => ({
  config: {
    passwordSignInEnabled: true,
    emailCodeSignInEnabled: true,
    magicLinkSignInEnabled: false,
    appName: 'Acme' as string | null,
    appLogoUrl: null,
    brandColor: null,
  },
  smtpEnabled: true,
  updateConfig: vi.fn(),
}));

vi.mock('#features/auth/hooks/useAuthConfig', () => ({
  useAuthConfig: () => ({
    config: mocks.config,
    isUpdating: false,
    updateConfig: mocks.updateConfig,
  }),
}));
vi.mock('#features/auth/hooks/useSmtpConfig', () => ({
  useSmtpConfig: () => ({ config: { enabled: mocks.smtpEnabled } }),
}));
vi.mock('#lib/utils/utils', () => ({
  isInsForgeCloudProject: () => false,
  getBackendUrl: () => 'https://ref.mojobase.dev',
}));

beforeEach(() => {
  mocks.updateConfig.mockReset();
  mocks.smtpEnabled = true;
});

describe('EmailSignInMethods', () => {
  it('shows the state of each method and switches only the one clicked', async () => {
    render(<EmailSignInMethods />);

    expect(screen.getByRole('switch', { name: 'Email Password' })).toBeChecked();
    const link = screen.getByRole('switch', { name: 'Email Link' });
    expect(link).not.toBeChecked();
    await userEvent.click(link);

    expect(mocks.updateConfig).toHaveBeenCalledExactlyOnceWith({ magicLinkSignInEnabled: true });
  });

  it('says that the emailed methods need SMTP', () => {
    mocks.smtpEnabled = false;
    render(<EmailSignInMethods />);

    expect(screen.getAllByText(/until you set up Custom SMTP/)).toHaveLength(2);
  });
});

describe('HostedSignInCard', () => {
  it('links to the hosted page', () => {
    render(<HostedSignInCard />);

    expect(screen.getByRole('link', { name: 'Open page' })).toHaveAttribute(
      'href',
      'https://ref.mojobase.dev/auth/sign-in'
    );
  });

  it('saves branding, turning emptied fields into null', async () => {
    render(<HostedSignInCard />);

    await userEvent.clear(screen.getByLabelText('App name'));
    await userEvent.type(screen.getByLabelText('Button color'), '#7c3aed');
    await userEvent.click(screen.getByRole('button', { name: 'Save branding' }));

    await waitFor(() =>
      expect(mocks.updateConfig).toHaveBeenCalledWith({
        appName: null,
        appLogoUrl: null,
        brandColor: '#7c3aed',
      })
    );
  });

  it('explains an invalid value and does not save it', async () => {
    render(<HostedSignInCard />);

    await userEvent.type(screen.getByLabelText('Logo URL'), 'http://insecure.example/a.png');
    await userEvent.click(screen.getByRole('button', { name: 'Save branding' }));

    expect(await screen.findByText(/starts with https/)).toBeInTheDocument();
    expect(mocks.updateConfig).not.toHaveBeenCalled();
  });
});
