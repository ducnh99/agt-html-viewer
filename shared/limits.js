export const MAX_HTML_CHARACTERS = 500000;
export const MAX_HTML_BYTES = 1024 * 1024;
export const MIN_SHARE_PASSWORD_LENGTH = 6;

// Count Unicode code points, matching JSON Schema's maxLength semantics.
export function countCharacters(value) {
  let count = 0;
  for (let index = 0; index < value.length; index++, count++) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff && index + 1 < value.length) {
      const next = value.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) index++;
    }
  }
  return count;
}

export function htmlLimitError(value) {
  if (countCharacters(value) > MAX_HTML_CHARACTERS) return 'HTML exceeds the limit of 500,000 characters.';
  if (new TextEncoder().encode(value).length > MAX_HTML_BYTES) return 'HTML is too large. The limit is 1 MB.';
  return null;
}
