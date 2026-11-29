import test from 'node:test';
import assert from 'node:assert/strict';
import { assertPublicEnvironment, PUBLIC_ENV_KEYS } from '../config/public-env.js';

test('Vercel build metadata passes validation without exposing extra browser variables', () => {
  const environment = {
    VITE_VERCEL_ENV: 'production',
    VITE_VERCEL_URL: 'example.vercel.app',
    VITE_VERCEL_GIT_COMMIT_SHA: 'test-commit',
    VITE_VERCEL_PROJECT_PRODUCTION_URL: 'example.com',
    VITE_VERCEL_OBSERVABILITY_CLIENT_CONFIG: '{}',
  };
  assert.doesNotThrow(() => assertPublicEnvironment(environment));
  for (const name of Object.keys(environment)) assert.ok(!PUBLIC_ENV_KEYS.includes(name));
  for (const name of ['VITE_JWT_SECRET', 'VITE_STORE_TOKEN', 'VITE_VERCEL_PRIVATE_TOKEN']) {
    assert.throws(() => assertPublicEnvironment({ ...environment, [name]: 'private-value' }));
  }
});
