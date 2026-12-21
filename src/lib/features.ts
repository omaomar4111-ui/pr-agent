/** Feature flags. Instagram is out of launch scope: default off, enable with FEATURE_INSTAGRAM=true. */
export function instagramEnabled(): boolean {
  return process.env.FEATURE_INSTAGRAM === 'true';
}

/** UI flag (inlined at build from FEATURE_INSTAGRAM via next.config.ts). */
export const INSTAGRAM_UI = process.env.NEXT_PUBLIC_FEATURE_INSTAGRAM === 'true';
