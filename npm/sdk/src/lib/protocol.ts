// Wire constants used by the SDK. Tests compare these with the server's schemas.
export const ERROR_CODES = {
  INVALID_INPUT: 'INVALID_INPUT',
  AUTH_UNAUTHORIZED: 'AUTH_UNAUTHORIZED',
  AUTH_TOKEN_EXPIRED: 'AUTH_TOKEN_EXPIRED',
  UNKNOWN_ERROR: 'UNKNOWN_ERROR',
} as const;

export const builtInProviders: readonly string[] = [
  'google',
  'github',
  'discord',
  'linkedin',
  'facebook',
  'instagram',
  'tiktok',
  'apple',
  'x',
  'spotify',
  'microsoft',
];
