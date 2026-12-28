import { useTranslation } from 'react-i18next';
import { Hash, KeyRound, Link2 } from 'lucide-react';
import { Switch } from '@insforge/ui';
import { useAuthConfig } from '#features/auth/hooks/useAuthConfig';
import { useSmtpConfig } from '#features/auth/hooks/useSmtpConfig';
import { isInsForgeCloudProject } from '#lib/utils/utils';

/** Switches for the built-in email sign-in methods: password, one-time code and link. */
export function EmailSignInMethods() {
  const { t } = useTranslation('chrome');
  const { config, isUpdating, updateConfig } = useAuthConfig();
  const isCloudProject = isInsForgeCloudProject();
  const { config: smtpConfig } = useSmtpConfig({ enabled: !isCloudProject });
  const isEmailMissing = !isCloudProject && smtpConfig?.enabled === false;

  const methods = [
    {
      key: 'passwordSignInEnabled' as const,
      icon: KeyRound,
      sendsEmail: false,
      name: t('auth.emailPassword', { defaultValue: 'Email Password' }),
      description: t('auth.emailPasswordDescription', {
        defaultValue: 'Users sign up and sign in with an email address and a password.',
      }),
    },
    {
      key: 'emailCodeSignInEnabled' as const,
      icon: Hash,
      sendsEmail: true,
      name: t('auth.emailCode', { defaultValue: 'Email Code' }),
      description: t('auth.emailCodeDescription', {
        defaultValue: 'Users sign in with a 6-digit code sent to their email address.',
      }),
    },
    {
      key: 'magicLinkSignInEnabled' as const,
      icon: Link2,
      sendsEmail: true,
      name: t('auth.emailLink', { defaultValue: 'Email Link' }),
      description: t('auth.emailLinkDescription', {
        defaultValue: 'Users sign in by opening a link sent to their email address.',
      }),
    },
  ];

  return (
    <>
      {methods.map(({ key, icon: Icon, sendsEmail, name, description }) => (
        <div
          key={key}
          className="flex items-center gap-3 rounded border border-[var(--alpha-8)] bg-card py-4 pl-6 pr-4"
        >
          <Icon className="h-5 w-5 shrink-0 text-foreground" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium leading-6 text-foreground">{name}</p>
            <p className="text-[13px] leading-[18px] text-muted-foreground">
              {sendsEmail && isEmailMissing
                ? t('auth.emailMethodNeedsSmtp', {
                    defaultValue: 'Not shown to users until you set up Custom SMTP.',
                  })
                : description}
            </p>
          </div>
          <Switch
            aria-label={name}
            checked={config?.[key] ?? false}
            disabled={!config || isUpdating}
            onCheckedChange={(checked) => updateConfig({ [key]: checked })}
          />
        </div>
      ))}
    </>
  );
}
