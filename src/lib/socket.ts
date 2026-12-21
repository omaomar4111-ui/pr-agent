export function getInboxSocket() {
  return {
    connected: true,
    on: () => {},
    off: () => {},
    emit: () => {},
  } as unknown as Record<string, unknown>;
}
