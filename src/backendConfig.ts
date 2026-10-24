import { backendUrl } from './catalog.ts';

// Build configuration takes precedence; existing installations can keep their saved endpoint.
// There is deliberately no guessed hostname, LAN address, or port fallback.
export function backendConfiguration(configured: unknown, saved?: unknown): { url: string; error: string } {
  const explicit = typeof configured === 'string' ? configured.trim() : '';
  const previous = typeof saved === 'string' ? saved.trim() : '';
  const value = explicit || previous;
  if (!value) return { url: '', error: 'Cinewave’s service address has not been configured yet. Please retry after the app configuration is updated.' };
  try { return { url: backendUrl(value), error: '' }; }
  catch { return { url: '', error: 'Cinewave’s service configuration is invalid. Please retry after it is corrected.' }; }
}
