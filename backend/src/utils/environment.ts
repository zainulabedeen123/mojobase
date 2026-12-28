import { oAuthProvidersSchema, type OAuthProvidersSchema } from '@insforge/shared-schemas';

/**
 * Environment utility functions for checking runtime environment
 */

/**
 * Check if the application is running in a cloud environment
 * Currently checks for AWS instance profile, but can be extended for other cloud providers
 */
export function isCloudEnvironment(): boolean {
  return !!(process.env.AWS_INSTANCE_PROFILE_NAME && process.env.AWS_INSTANCE_PROFILE_NAME.trim());
}

/**
 * OAuth providers this server can offer on the platform's shared credentials, so the
 * project owner needs no OAuth client of their own. A platform console lists the ones it
 * holds credentials for in SHARED_OAUTH_PROVIDERS (e.g. "google"); on InsForge Cloud
 * every supported provider is available.
 */
export function getSharedOAuthProviders(): OAuthProvidersSchema[] {
  if (isCloudEnvironment()) {
    return [...oAuthProvidersSchema.options];
  }
  const configured = (process.env.SHARED_OAUTH_PROVIDERS ?? '')
    .split(',')
    .map((provider) => provider.trim().toLowerCase());
  return oAuthProvidersSchema.options.filter((provider) => configured.includes(provider));
}

/**
 * Get the API base URL from environment variable or default to localhost
 * @returns The API base URL
 */
export function getApiBaseUrl(): string {
  return process.env.API_BASE_URL || 'http://localhost:7130';
}

export function isDevelopment(): boolean {
  return process.env.NODE_ENV === 'development';
}

export function isProduction(): boolean {
  return process.env.NODE_ENV === 'production';
}
