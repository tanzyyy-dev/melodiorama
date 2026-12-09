import './styles.css';
import { App } from './app/app';
import { selectWork } from './app/selectWork';
import type { QualityLevel } from './core/render/quality';
import { WORKS } from './works/registry';

async function main(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const selection = selectWork(location.search, WORKS.map((w) => w.id));
  const entry = WORKS.find((w) => w.id === selection.id);
  if (!entry) throw new Error(`Unknown work ${selection.id}`);

  // 鑑賞中の作品をブックマークで再訪できるよう、URL に作品 ID を残す
  if (params.get('id') !== selection.id) {
    const url = new URL(location.href);
    url.searchParams.set('id', selection.id);
    history.replaceState(null, '', url);
  }
  if (selection.reason === 'invalid') {
    console.info(`[Melodiorama] Work "${params.get('id')}" was not found. Showing ${selection.id} instead.`);
  }

  const q = params.get('quality');
  const qualityOverride = q === '0' || q === '1' || q === '2' ? (Number(q) as QualityLevel) : null;
  const p = params.get('preview');
  const previewTime = p !== null && p !== '' && Number.isFinite(Number(p)) ? Number(p) : null;
  const f = params.get('from');
  const startFrom = f !== null && f !== '' && Number.isFinite(Number(f)) ? Number(f) : null;

  const module = await entry.load();
  const app = new App({ qualityOverride, previewTime, startFrom });
  (window as unknown as { __melodiorama: App }).__melodiorama = app;
  await app.init(module);
}

main().catch((err: unknown) => {
  console.warn('[Melodiorama] failed to start', err);
});
