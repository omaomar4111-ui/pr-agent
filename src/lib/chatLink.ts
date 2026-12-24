/** Public web-chat address of a merchant. */
export function chatLink(origin: string, slug: string): string {
  return `${origin.replace(/\/+$/, '')}/c/${encodeURIComponent(slug)}`;
}
