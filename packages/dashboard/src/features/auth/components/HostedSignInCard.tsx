import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ExternalLink } from 'lucide-react';
import { Button, CopyButton, Input } from '@insforge/ui';
import { authConfigSchema, type AuthConfigSchema } from '@insforge/shared-schemas';
import { useAuthConfig } from '#features/auth/hooks/useAuthConfig';
import { getBackendUrl } from '#lib/utils/utils';

// An emptied input means "back to the default", which the API stores as null.
const emptyToNull = z.string().transform((value) => value.trim() || null);

const brandingSchema = z.object({
  appName: emptyToNull.pipe(authConfigSchema.shape.appName),
  appLogoUrl: emptyToNull.pipe(authConfigSchema.shape.appLogoUrl),
  brandColor: emptyToNull.pipe(authConfigSchema.shape.brandColor),
});

interface BrandingForm {
  appName: string;
  appLogoUrl: string;
  brandColor: string;
}

const toForm = (config?: AuthConfigSchema): BrandingForm => ({
  appName: config?.appName ?? '',
  appLogoUrl: config?.appLogoUrl ?? '',
  brandColor: config?.brandColor ?? '',
});

/** Link to the project's hosted sign-in page, and the branding shown on it. */
export function HostedSignInCard() {
  const { t } = useTranslation('chrome');
  const { config, isUpdating, updateConfig } = useAuthConfig();
  const {
    register,
    reset,
    handleSubmit,
    formState: { errors, isDirty },
  } = useForm<BrandingForm, unknown, z.output<typeof brandingSchema>>({
    resolver: zodResolver(brandingSchema),
    defaultValues: toForm(config),
  });

  const { appName, appLogoUrl, brandColor } = toForm(config);
  useEffect(() => {
    reset({ appName, appLogoUrl, brandColor });
  }, [reset, appName, appLogoUrl, brandColor]);

  const signInUrl = `${getBackendUrl()}/auth/sign-in`;
  const fields = [
    {
      name: 'appName' as const,
      label: t('auth.brandAppName', { defaultValue: 'App name' }),
      placeholder: 'Acme',
      error: t('auth.brandAppNameError', { defaultValue: 'Use at most 60 characters.' }),
    },
    {
      name: 'appLogoUrl' as const,
      label: t('auth.brandLogoUrl', { defaultValue: 'Logo URL' }),
      placeholder: 'https://acme.com/logo.png',
      error: t('auth.brandLogoUrlError', {
        defaultValue: 'Enter an image URL that starts with https://.',
      }),
    },
    {
      name: 'brandColor' as const,
      label: t('auth.brandColor', { defaultValue: 'Button color' }),
      placeholder: '#1a1a1a',
      error: t('auth.brandColorError', { defaultValue: 'Enter a color like #1a1a1a.' }),
    },
  ];

  return (
    <section className="rounded border border-[var(--alpha-8)] bg-card p-6">
      <h2 className="text-base font-medium leading-6 text-foreground">
        {t('auth.hostedSignInTitle', { defaultValue: 'Hosted sign-in page' })}
      </h2>
      <p className="mt-1 max-w-[640px] text-[13px] leading-[18px] text-muted-foreground">
        {t('auth.hostedSignInDescription', {
          defaultValue:
            'A ready-made page with every method switched on below. Open it to try a sign-in, or send users there from your app with auth.redirectToSignIn(). Add your app to the allowed redirect URLs in Auth Settings first.',
        })}
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <code className="min-w-0 break-all rounded bg-[var(--alpha-8)] px-3 py-1.5 font-mono text-[13px] text-foreground">
          {signInUrl}
        </code>
        <CopyButton text={signInUrl} />
        <Button variant="secondary" asChild>
          <a href={signInUrl} target="_blank" rel="noopener noreferrer">
            <ExternalLink className="h-4 w-4" />
            <span className="px-1">{t('auth.openPage', { defaultValue: 'Open page' })}</span>
          </a>
        </Button>
      </div>

      <form
        onSubmit={(event) => void handleSubmit((branding) => updateConfig(branding))(event)}
        className="mt-6 border-t border-[var(--alpha-8)] pt-6"
      >
        <div className="grid gap-4 sm:grid-cols-3">
          {fields.map(({ name, label, placeholder, error }) => (
            <div key={name} className="flex min-w-0 flex-col gap-1.5">
              <label htmlFor={`hosted-${name}`} className="text-sm leading-5 text-foreground">
                {label}
              </label>
              <Input
                id={`hosted-${name}`}
                placeholder={placeholder}
                aria-invalid={!!errors[name]}
                aria-describedby={errors[name] ? `hosted-${name}-error` : undefined}
                {...register(name)}
              />
              {errors[name] && (
                <p id={`hosted-${name}-error`} className="text-[13px] text-destructive">
                  {error}
                </p>
              )}
            </div>
          ))}
        </div>
        <Button type="submit" className="mt-4" disabled={!config || !isDirty || isUpdating}>
          {t('auth.saveBranding', { defaultValue: 'Save branding' })}
        </Button>
      </form>
    </section>
  );
}
