/** Reads the Cookie header of a WebSocket handshake, where Express middleware does not run. */
export function parseCookie(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  for (const part of (header ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at < 1) continue;
    const value = part.slice(at + 1).trim();
    try {
      result[part.slice(0, at).trim()] = decodeURIComponent(value);
    } catch {
      result[part.slice(0, at).trim()] = value;
    }
  }
  return result;
}
