/** Minimal shared logger. Callers pass event names and non-sensitive fields only (never tokens, bodies, contacts). */
type Fields = Record<string, unknown>;

export const logger = {
  info: (event: string, fields: Fields = {}) => console.info(`[${event}]`, fields),
  warn: (event: string, fields: Fields = {}) => console.warn(`[${event}]`, fields),
  error: (event: string, fields: Fields = {}) => console.error(`[${event}]`, fields),
};
