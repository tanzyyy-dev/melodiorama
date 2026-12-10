import { AudioEngine } from '../core/audio/engine';
import type { QualityLevel } from '../core/render/quality';
import type { WorkEntry } from '../works/registry';
import { App, resetWorkUi } from './app';
import { pickRandom } from './carousel';
import { RANDOM, Selector } from './selector';

export interface ShellOptions {
  qualityOverride: QualityLevel | null;
  previewTime: number | null;
  startFrom: number | null;
}

/**
 * 画面の行き来をまとめる。
 *
 *   トップ (セレクタ) ─(カードをタップ)→ 作品 ─(終了後にタップ / 「All pieces」)→ トップ
 *                                         └(終了後しばらく / 「Another piece」)→ 別の作品 (ランダム)
 *
 * 作品の切り替えはページを読み直さずに行い、最初の操作で作った AudioContext を使い回す。
 * 読み直すと自動再生制限がかかり、操作なしで次の作品を鳴らせないため。
 * URL は ?id=NNNN (作品) と、id なし (トップ) を履歴に積む。戻る・進むでは読み直す。
 */
export class Shell {
  private engine: AudioEngine | null = null;
  private app: App | null = null;
  private selector: Selector | null = null;
  private currentId: string | null = null;
  private readonly played = new Set<string>();
  private firstWork = true;
  private generation = 0;

  constructor(private readonly works: readonly WorkEntry[], private readonly options: ShellOptions) {}

  private get ids(): string[] {
    return this.works.map((w) => w.id);
  }

  /** 音響系はユーザー操作の中で最初に作る */
  private ensureEngine(): AudioEngine {
    if (!this.engine) this.engine = new AudioEngine({ reverbWet: 0.3 });
    void this.engine.resume();
    return this.engine;
  }

  showTop(history: 'push' | 'replace' | 'none'): void {
    this.generation++;
    this.disposeApp();
    resetWorkUi();
    this.currentId = null;
    document.title = 'Melodiorama';
    this.writeUrl(null, history);
    if (!this.selector) this.selector = new Selector(this.works, (id) => this.choose(id));
    this.selector.show();
    document.getElementById('veil')!.classList.add('is-clear');
  }

  /** セレクタでカードが選ばれた (ユーザー操作の中) */
  private choose(id: string): void {
    try {
      this.ensureEngine();
    } catch {
      /* Web Audio がない環境では作品側で案内を出す */
    }
    const target = id === RANDOM ? this.nextRandom() : id;
    const veil = document.getElementById('veil')!;
    veil.classList.remove('is-clear');
    window.setTimeout(() => {
      this.selector?.hide();
      void this.openWork(target, { autostart: true, history: 'push' });
    }, 450);
  }

  private nextRandom(): string {
    if (this.played.size >= this.works.length) this.played.clear();
    return pickRandom(this.ids, this.played, this.currentId);
  }

  async openWork(id: string, opts: { autostart: boolean; history: 'push' | 'replace' | 'none' }): Promise<void> {
    const entry = this.works.find((w) => w.id === id);
    if (!entry) throw new Error(`Unknown work ${id}`);
    const generation = ++this.generation;
    this.disposeApp();
    this.selector?.hide();
    this.currentId = id;
    this.played.add(id);
    this.writeUrl(id, opts.history);
    document.documentElement.dataset.state = 'loading';
    const module = await entry.load();
    if (generation !== this.generation) return;
    const app = new App({
      qualityOverride: this.options.qualityOverride,
      previewTime: this.options.previewTime,
      startFrom: this.firstWork ? this.options.startFrom : null,
      autostart: opts.autostart,
      engine: () => this.ensureEngine(),
      onTop: () => this.showTop('push'),
      onNext: () => void this.openWork(this.nextRandom(), { autostart: true, history: 'push' }),
    });
    this.firstWork = false;
    this.app = app;
    await app.init(module);
  }

  private disposeApp(): void {
    this.app?.dispose();
    this.app = null;
  }

  private writeUrl(id: string | null, history: 'push' | 'replace' | 'none'): void {
    if (history === 'none') return;
    const url = new URL(location.href);
    if (id === null) url.searchParams.delete('id');
    else url.searchParams.set('id', id);
    if (url.href === location.href) return;
    if (history === 'push') window.history.pushState(null, '', url);
    else window.history.replaceState(null, '', url);
  }

  /** 診断用の情報 (ブラウザテストから参照) */
  diagnostics() {
    const base = this.app?.diagnostics() ?? {
      state: document.documentElement.dataset.state ?? 'loading',
      menu: false, countdown: null, musicTime: 0,
      audioState: this.engine?.state ?? null, activeVoices: this.engine?.activeVoices ?? 0, quality: null,
    };
    return {
      ...base,
      view: this.currentId === null ? 'top' : 'work',
      id: this.currentId,
      selected: this.selector?.visible ? this.selector.selected : null,
      played: [...this.played],
      audioState: this.engine?.state ?? null,
      activeVoices: this.engine?.activeVoices ?? 0,
    };
  }
}
