import { expect, it } from 'vitest';
import { ERROR_CODES, oAuthProvidersSchema } from '@insforge/shared-schemas';
import { builtInProviders, ERROR_CODES as clientErrors } from '../protocol';

it('keeps the client protocol in sync with the project schemas', () => {
  expect(builtInProviders).toEqual(oAuthProvidersSchema.options);
  expect(ERROR_CODES).toMatchObject(clientErrors);
});
