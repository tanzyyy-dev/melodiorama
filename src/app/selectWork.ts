/**
 * URL の作品 ID を正規化する。
 *
 *   ?id=0001 / ?id=1  → '0001'
 *   ?id=abc / ?id=00001 / ?id= → null (トップを出す)
 */
export function normalizeWorkId(raw: string | null): string | null {
  if (raw === null) return null;
  const s = raw.trim();
  if (!/^\d{1,4}$/.test(s)) return null;
  return s.padStart(4, '0');
}
