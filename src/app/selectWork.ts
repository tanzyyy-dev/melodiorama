/**
 * URL から鑑賞する作品を決める。
 *
 *   /melodiorama/          → 登録作品からランダムに選ぶ
 *   /melodiorama/?id=0001  → 作品 0001 を必ず表示
 *   /melodiorama/?id=1     → 0001 と同じ扱い (正規化する)
 *   /melodiorama/?id=9999  → 存在しない ID。ランダムに選び直す
 */
export type SelectionReason = 'param' | 'random' | 'invalid';

export interface WorkSelection {
  id: string;
  reason: SelectionReason;
}

export function normalizeWorkId(raw: string | null): string | null {
  if (raw === null) return null;
  const s = raw.trim();
  if (!/^\d{1,4}$/.test(s)) return null;
  return s.padStart(4, '0');
}

export function selectWork(search: string, ids: readonly string[], random: () => number = Math.random): WorkSelection {
  if (ids.length === 0) throw new Error('No works registered');
  const params = new URLSearchParams(search);
  const raw = params.get('id');
  const id = normalizeWorkId(raw);
  if (id !== null && ids.includes(id)) return { id, reason: 'param' };
  const pick = ids[Math.min(ids.length - 1, Math.floor(random() * ids.length))];
  return { id: pick, reason: raw === null ? 'random' : 'invalid' };
}

/** 現在の URL に作品 ID を書き込んだ URL を返す (他のパラメータは維持) */
export function urlWithWorkId(href: string, id: string): string {
  const url = new URL(href);
  url.searchParams.set('id', id);
  return url.toString();
}
