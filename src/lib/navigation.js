// Redirect only to local paths, excluding protocol-relative URLs, backslashes and controls.
export function isLocalPath(value) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return false;
  return ![...value].some((character) => character === '\\' || character.charCodeAt(0) <= 32);
}
