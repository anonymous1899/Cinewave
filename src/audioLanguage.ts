// ISO 639-2 aliases commonly reported by playback engines. Other codes remain dynamic.
const aliases: Record<string, string> = {
  eng:'en', hin:'hi', urd:'ur', tam:'ta', tel:'te', mal:'ml', ben:'bn', ara:'ar',
  spa:'es', jpn:'ja', kor:'ko', fra:'fr', fre:'fr', deu:'de', ger:'de',
  zho:'zh', chi:'zh', por:'pt', rus:'ru', tur:'tr', ita:'it',
  english:'en', hindi:'hi', urdu:'ur', tamil:'ta', telugu:'te', malayalam:'ml',
  bengali:'bn', arabic:'ar', spanish:'es', japanese:'ja', korean:'ko', french:'fr',
};
export function normalizeLanguage(value: string): string {
  const parts = value.trim().replace(/_/g, '-').toLowerCase().split('-');
  parts[0] = aliases[parts[0]] || parts[0];
  if (!/^[a-z]{2,3}$/.test(parts[0]) || ['und', 'zxx', 'mul'].includes(parts[0])) return '';
  const code = parts.join('-');
  try { return Intl.getCanonicalLocales(code)[0] || ''; } catch { return ''; }
}
export function languageName(value: string): string {
  const code = normalizeLanguage(value);
  if (!code) return value.trim();
  try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || code; }
  catch { return code; }
}
export type AudioIdentity = { id?: string; language?: string; label?: string };
export function audioKey(track: AudioIdentity, index = 0): string {
  return track.id ? `id:${track.id}` : `track:${normalizeLanguage(track.language || '')}:${track.label || ''}:${index}`;
}
export function selectedAudioKey(track: AudioIdentity | null, tracks: AudioIdentity[]): string {
  if (!track) return '';
  const index = tracks.findIndex(t => track.id ? t.id === track.id : t.language === track.language && t.label === track.label);
  return index < 0 ? '' : audioKey(tracks[index], index);
}
