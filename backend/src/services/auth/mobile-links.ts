import { z } from 'zod';
import { getApiBaseUrl } from '@/utils/environment.js';

export const callbackPath = '/auth/mobile/callback';
export const mobileCallback = () => new URL(callbackPath, getApiBaseUrl()).href;

const name = z.string().trim().min(1).max(60);
const fingerprint = z
  .string()
  .trim()
  .regex(
    /^(?:[a-fA-F0-9]{64}|(?:[a-fA-F0-9]{2}:){31}[a-fA-F0-9]{2})$/,
    'Enter a SHA-256 fingerprint of 32 bytes, with or without colons.'
  )
  .transform((value) => value.replace(/:/g, '').toUpperCase().match(/../g)?.join(':') ?? '');
export const mobileLinksSchema = z
  .object({
    android: z
      .object({
        name,
        packageName: z
          .string()
          .trim()
          .max(255)
          .regex(
            /^[a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z][a-zA-Z0-9_]*)+$/,
            'Enter the Android application ID, for example com.example.app.'
          ),
        fingerprints: z
          .array(fingerprint)
          .min(1)
          .max(10)
          .transform((values) => [...new Set(values)]),
      })
      .strict()
      .nullable(),
    ios: z
      .object({
        name,
        prefix: z
          .string()
          .trim()
          .toUpperCase()
          .regex(/^[A-Z0-9]{10}$/, 'Enter the 10-character Apple App ID prefix.'),
        bundleId: z
          .string()
          .trim()
          .max(255)
          .regex(
            /^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/,
            'Enter your explicit iOS bundle ID, for example com.example.app.'
          ),
      })
      .strict()
      .nullable(),
  })
  .strict();

export type MobileLinks = z.output<typeof mobileLinksSchema>;
export const emptyMobileLinks: MobileLinks = { android: null, ios: null };

export function androidAssociation(app: NonNullable<MobileLinks['android']>) {
  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: app.packageName,
        sha256_cert_fingerprints: app.fingerprints,
      },
    },
  ];
}

export function appleAssociation(app: NonNullable<MobileLinks['ios']>) {
  return {
    applinks: {
      details: [
        {
          appIDs: [app.prefix + '.' + app.bundleId],
          components: [{ '/': callbackPath }],
        },
      ],
    },
  };
}
