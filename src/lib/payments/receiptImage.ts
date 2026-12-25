/** About 4 MB of image once decoded. */
const MAX_BASE64 = 5_500_000;

/** Type of a base64 receipt read from its first bytes (never from the request), or null when it is not accepted. */
export function receiptMimeType(imageBase64: string): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  const raw = imageBase64.replace(/^data:image\/[a-z]+;base64,/, '');
  if (raw.length > MAX_BASE64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) return null;
  const b = Buffer.from(raw.slice(0, 32), 'base64');
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}
