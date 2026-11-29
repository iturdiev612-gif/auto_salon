// Only intentionally public browser settings belong here. Never add server credentials.
export const PUBLIC_ENV_KEYS = Object.freeze([
  'VITE_GOOGLE_OAUTH_ENABLED',
  'VITE_GITHUB_OAUTH_ENABLED',
  'VITE_CLOUDINARY_CLOUD_NAME',
  'VITE_CLOUDINARY_UPLOAD_PRESET',
  'VITE_SOCIAL_THREADS',
  'VITE_SOCIAL_TIKTOK',
  'VITE_SOCIAL_FACEBOOK',
  'VITE_SOCIAL_INSTAGRAM',
  'VITE_SOCIAL_TELEGRAM',
  'VITE_SOCIAL_YOUTUBE_KG',
  'VITE_SOCIAL_YOUTUBE_RU',
  'VITE_2GIS_API_KEY',
  'VITE_2GIS_WIDGET_URL',
]);

// Build metadata injected by Vercel is allowed, but is not added to envPrefix.
// Only the application settings above are exposed through import.meta.env.
const VERCEL_BUILD_ENV_KEYS = new Set(
  [
    'ENV',
    'TARGET_ENV',
    'URL',
    'BRANCH_URL',
    'PROJECT_PRODUCTION_URL',
    'DEPLOYMENT_ID',
    'PROJECT_ID',
    'OBSERVABILITY_CLIENT_CONFIG',
    'GIT_PROVIDER',
    'GIT_REPO_SLUG',
    'GIT_REPO_OWNER',
    'GIT_REPO_ID',
    'GIT_COMMIT_REF',
    'GIT_COMMIT_SHA',
    'GIT_COMMIT_MESSAGE',
    'GIT_COMMIT_AUTHOR_LOGIN',
    'GIT_COMMIT_AUTHOR_NAME',
    'GIT_PREVIOUS_SHA',
    'GIT_PULL_REQUEST_ID',
  ].map((name) => `VITE_VERCEL_${name}`),
);

export function assertPublicEnvironment(environment) {
  const unexpected = Object.keys(environment).filter(
    (name) =>
      name.startsWith('VITE_') &&
      !PUBLIC_ENV_KEYS.includes(name) &&
      !VERCEL_BUILD_ENV_KEYS.has(name),
  );
  if (unexpected.length)
    throw new Error(
      `Unapproved browser environment variables: ${unexpected.join(', ')}. Keep private credentials on the server.`,
    );
}
