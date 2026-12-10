import './styles.css';
import { normalizeWorkId } from './app/selectWork';
import { Shell } from './app/shell';
import type { QualityLevel } from './core/render/quality';
import { WORKS } from './works/registry';

/**
 *   /melodiorama/          → トップ (セレクタ。既定はランダム再生)
 *   /melodiorama/?id=0001  → 作品 0001 (開始の案内をタップして鑑賞)
 *   /melodiorama/?id=1     → 0001 と同じ扱い (正規化する)
 *   /melodiorama/?id=9999  → 存在しない ID。トップを出す
 */
async function main(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const raw = params.get('id');
  const id = normalizeWorkId(raw);
  const known = id !== null && WORKS.some((w) => w.id === id);

  const q = params.get('quality');
  const qualityOverride = q === '0' || q === '1' || q === '2' ? (Number(q) as QualityLevel) : null;
  const p = params.get('preview');
  const previewTime = p !== null && p !== '' && Number.isFinite(Number(p)) ? Number(p) : null;
  const f = params.get('from');
  const startFrom = f !== null && f !== '' && Number.isFinite(Number(f)) ? Number(f) : null;

  const shell = new Shell(WORKS, { qualityOverride, previewTime, startFrom });
  (window as unknown as { __melodiorama: Shell }).__melodiorama = shell;
  // 戻る・進むでは、その URL の画面を読み直す (音は次の操作で再び鳴らせる)
  window.addEventListener('popstate', () => location.reload());

  if (known && id !== null) {
    await shell.openWork(id, { autostart: false, history: raw === id ? 'none' : 'replace' });
    return;
  }
  if (raw !== null) console.info(`[Melodiorama] Work "${raw}" was not found. Showing the selection instead.`);
  shell.showTop(raw !== null ? 'replace' : 'none');
}

main().catch((err: unknown) => {
  console.warn('[Melodiorama] failed to start', err);
});
