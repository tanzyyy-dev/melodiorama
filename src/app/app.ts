import { AudioEngine } from '../core/audio/engine';
import { Transport } from '../core/audio/transport';
import { estimateQuality, type QualityLevel } from '../core/render/quality';
import { Stage } from '../core/render/stage';
import type { WorkInstance, WorkModule } from '../core/work';

/**
 * アプリケーションのライフサイクル。
 *
 *   loading ─(作品と音色の準備)→ ready ─(画面をタップ)→ playing ⇄ paused
 *                                                      │
 *                                                      └→ ended ─(タップ)→ playing
 *
 * ・一時停止は AudioContext を止めることで、音と映像を同時に止める
 * ・タブが裏に回ったら自動で一時停止し、戻ったら再開する (同期は音の時計から復元)
 * ・描画ループは必要なときだけ回す (一時停止中・終了後は止めて電池を節約)
 */
type State = 'loading' | 'ready' | 'playing' | 'paused' | 'ended' | 'failed';

export interface AppOptions {
  qualityOverride: QualityLevel | null;
  /** 検証用: 指定した音楽時刻の静止画を描く (音は鳴らさない) */
  previewTime: number | null;
  /** 検証用: 最初の再生をこの音楽時刻から始める */
  startFrom: number | null;
}

interface Elements {
  stage: HTMLElement;
  gate: HTMLButtonElement;
  gateHint: HTMLElement;
  gateTagline: HTMLElement;
  caption: HTMLElement;
  status: HTMLElement;
  credits: HTMLElement;
  creditsTitle: HTMLElement;
  creditsPiece: HTMLElement;
  veil: HTMLElement;
}

function $(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el;
}

export class App {
  private state: State = 'loading';
  private readonly el: Elements;
  private stage: Stage | null = null;
  private work: WorkInstance | null = null;
  private engine: AudioEngine | null = null;
  private transport: Transport | null = null;
  private raf = 0;
  private lastFrame = 0;
  private ambientTime = 0;
  private frozenTime = 0;
  private autoPaused = false;
  private creditsShown = false;
  private firstPlay = true;
  private captionVisible = false;
  private statusTimer = 0;
  private reducedMotion: boolean;
  private readonly motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly cleanups: (() => void)[] = [];

  constructor(private readonly options: AppOptions) {
    this.el = {
      stage: $('stage'),
      gate: $('gate') as HTMLButtonElement,
      gateHint: $('gate-hint'),
      gateTagline: $('gate-tagline'),
      caption: $('caption'),
      status: $('status'),
      credits: $('credits'),
      creditsTitle: $('credits-title'),
      creditsPiece: $('credits-piece'),
      veil: $('veil'),
    };
    this.reducedMotion = this.motionQuery.matches;
  }

  async init(module: WorkModule): Promise<void> {
    const meta = module.meta;
    document.title = `${meta.title} — Melodiorama`;
    this.el.gateTagline.textContent = meta.tagline;
    this.el.creditsTitle.textContent = meta.title;
    this.el.creditsPiece.textContent = `${meta.piece} — ${meta.composer}`;
    const em = document.createElement('em');
    em.textContent = meta.piece;
    this.el.caption.append(em, ` · ${meta.composer}`);
    if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      const again = this.el.credits.querySelector('.credits__again');
      if (again) again.textContent = 'Click to play again';
    }

    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const level = estimateQuality({
      hardwareConcurrency: navigator.hardwareConcurrency,
      deviceMemory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
      coarsePointer: coarse,
      shortSide: Math.min(window.innerWidth, window.innerHeight),
      forced: this.options.qualityOverride,
    });

    let stage: Stage;
    try {
      stage = new Stage(this.el.stage, level);
    } catch (e) {
      this.fail('This work needs WebGL, which is not available in this browser.');
      throw e;
    }
    this.stage = stage;
    const work = module.create({ renderer: stage.renderer, quality: stage.quality, reducedMotion: this.reducedMotion });
    this.work = work;
    stage.setBloom(work.bloom);
    stage.setScene(work.scene, work.camera);
    stage.onQuality((q) => work.setQuality(q));
    this.frozenTime = this.options.previewTime ?? work.startTime;

    this.bindEvents();
    stage.resize();
    this.renderFrame(0);
    this.el.veil.classList.add('is-clear');

    if (this.options.previewTime !== null) {
      // 検証用の静止画モード
      this.el.gate.hidden = true;
      this.state = 'paused';
      this.renderFrame(0);
      document.documentElement.dataset.state = 'preview';
      return;
    }

    this.startLoop();
    await work.prepareAudio();
    this.state = 'ready';
    document.documentElement.dataset.state = 'ready';
    this.el.gate.disabled = false;
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const action = work.meta.startAction ?? 'wind the machine';
    this.el.gateHint.textContent = `${finePointer ? 'Click' : 'Tap'} to ${action}`;
    this.el.gate.focus({ preventScroll: true });
  }

  private fail(message: string): void {
    this.state = 'failed';
    this.el.gate.disabled = true;
    this.el.gateTagline.textContent = message;
    this.el.gateHint.textContent = '';
    this.el.veil.classList.add('is-clear');
  }

  private bindEvents(): void {
    const on = <K extends keyof WindowEventMap>(target: Window | Document | HTMLElement, type: K | string, fn: (e: Event) => void, opts?: AddEventListenerOptions) => {
      target.addEventListener(type, fn, opts);
      this.cleanups.push(() => target.removeEventListener(type, fn, opts));
    };

    on(this.el.gate, 'click', () => this.start());
    on(this.el.stage, 'click', () => this.toggle());
    on(this.el.credits, 'click', (e) => {
      if ((e.target as HTMLElement).closest('a')) return;
      this.replay();
    });
    on(window, 'keydown', (e) => this.onKey(e as KeyboardEvent));
    on(window, 'resize', () => this.requestFrame());
    on(window, 'orientationchange', () => this.requestFrame());
    on(document, 'visibilitychange', () => this.onVisibility());
    on(window, 'pagehide', () => this.onVisibility());
    on(this.motionQuery as unknown as HTMLElement, 'change', () => {
      this.reducedMotion = this.motionQuery.matches;
      this.requestFrame();
    });
    // iOS Safari のピンチ操作による拡大を防ぐ
    on(document, 'gesturestart', (e) => e.preventDefault());
  }

  private onKey(e: KeyboardEvent): void {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const key = e.key.toLowerCase();
    if (this.state === 'ready') return; // 開始ボタンにフォーカスがあるので Enter / Space はボタンが処理する
    if (key === ' ' || key === 'k' || key === 'enter') {
      e.preventDefault();
      if (this.state === 'ended') this.replay();
      else this.toggle();
    } else if (key === 'escape') {
      if (this.state === 'playing') this.pause(false);
    } else if (key === 'm') {
      this.toggleMute();
    }
  }

  /** 開始: ユーザー操作の中で AudioContext を作る (自動再生制限への対応) */
  private start(): void {
    if (this.state !== 'ready' || !this.work) return;
    const work = this.work;
    let engine: AudioEngine;
    try {
      engine = new AudioEngine({ reverbWet: 0.3 });
    } catch {
      this.fail('This browser cannot play Web Audio.');
      return;
    }
    void engine.resume();
    this.engine = engine;
    this.transport = new Transport(engine, work.createCues(engine));
    engine.ctx.addEventListener('statechange', () => {
      // 着信などで OS に止められた場合 (iOS の "interrupted")
      if (this.state === 'playing' && engine.ctx.state !== 'running') this.pause(true);
    });

    this.el.gate.classList.add('is-leaving');
    this.el.gate.blur();
    window.setTimeout(() => (this.el.gate.hidden = true), 1500);
    this.el.stage.setAttribute('tabindex', '-1');
    this.el.stage.focus({ preventScroll: true });
    this.play();
  }

  private play(): void {
    if (!this.work || !this.transport) return;
    this.state = 'playing';
    document.documentElement.dataset.state = 'playing';
    this.creditsShown = false;
    this.el.credits.classList.remove('is-visible');
    this.el.credits.hidden = true;
    const from = this.firstPlay && this.options.startFrom !== null ? this.options.startFrom : this.work.startTime;
    this.firstPlay = false;
    this.transport.start(from);
    this.startLoop();
  }

  private replay(): void {
    if (this.state !== 'ended' || !this.engine) return;
    const engine = this.engine;
    this.el.veil.classList.remove('is-clear');
    window.setTimeout(() => {
      void engine.resume().then(() => {
        this.play();
        this.el.veil.classList.add('is-clear');
      });
    }, 700);
  }

  private toggle(): void {
    if (this.state === 'ended') this.replay();
    else if (this.state === 'playing') this.pause(false);
    else if (this.state === 'paused') void this.resume();
  }

  private pause(auto: boolean): void {
    if (this.state !== 'playing' || !this.engine || !this.transport) return;
    this.frozenTime = this.transport.now();
    this.state = 'paused';
    document.documentElement.dataset.state = 'paused';
    this.autoPaused = auto;
    void this.engine.suspend();
    this.showStatus(window.matchMedia('(hover: hover) and (pointer: fine)').matches ? 'Paused — click or press Space to continue' : 'Paused — tap to continue', 0);
    this.stopLoop();
    this.renderFrame(0);
  }

  private async resume(): Promise<void> {
    if (this.state !== 'paused' || !this.engine) return;
    try {
      await this.engine.resume();
    } catch {
      /* 復帰できない場合は一時停止のまま */
    }
    if (this.engine.state !== 'running') return;
    this.autoPaused = false;
    this.state = 'playing';
    document.documentElement.dataset.state = 'playing';
    this.hideStatus();
    this.lastFrame = 0;
    this.startLoop();
  }

  private toggleMute(): void {
    if (!this.engine) return;
    const muted = !this.engine.isMuted;
    this.engine.setMuted(muted);
    this.showStatus(muted ? 'Sound off — press M to turn on' : 'Sound on', 2200);
  }

  private onVisibility(): void {
    if (document.hidden) {
      if (this.state === 'playing') this.pause(true);
      this.stopLoop();
    } else {
      if (this.state === 'paused' && this.autoPaused) void this.resume();
      else this.requestFrame();
      if (this.state === 'ready') this.startLoop();
    }
  }

  private showStatus(text: string, hideAfterMs: number): void {
    window.clearTimeout(this.statusTimer);
    this.el.status.textContent = text;
    this.el.status.classList.add('is-visible');
    if (hideAfterMs > 0) this.statusTimer = window.setTimeout(() => this.hideStatus(), hideAfterMs);
  }

  private hideStatus(): void {
    window.clearTimeout(this.statusTimer);
    this.el.status.classList.remove('is-visible');
  }

  /* ---------------- 描画ループ ---------------- */

  private startLoop(): void {
    if (this.raf) return;
    this.lastFrame = 0;
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const dt = this.lastFrame ? now - this.lastFrame : 16;
      // 開始前の待機画面は 30fps 程度で十分 (省電力)
      if (this.state === 'ready' || this.state === 'loading') {
        if (dt < 30) return;
      }
      this.lastFrame = now;
      this.renderFrame(dt);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private stopLoop(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /** ループが止まっているときに 1 フレームだけ描く (リサイズなど) */
  private requestFrame(): void {
    if (this.raf) return;
    requestAnimationFrame(() => this.renderFrame(0));
  }

  private currentTime(): number {
    const work = this.work;
    if (!work) return 0;
    switch (this.state) {
      case 'playing':
        return this.transport ? this.transport.now() : work.startTime;
      case 'paused':
      case 'ended':
        return this.frozenTime;
      default:
        return work.startTime;
    }
  }

  private renderFrame(dtMs: number): void {
    const stage = this.stage;
    const work = this.work;
    if (!stage || !work) return;
    stage.resize();
    const t = this.currentTime();
    if (this.state !== 'paused') this.ambientTime += Math.min(dtMs, 100) / 1000;

    // 曲名は演奏が始まってしばらくの間だけ控えめに表示する (音楽時刻基準)
    const showCaption = this.state === 'playing' && t > 0.3 && t < 8;
    if (showCaption !== this.captionVisible) {
      this.captionVisible = showCaption;
      this.el.caption.classList.toggle('is-visible', showCaption);
    }

    if (this.state === 'playing') {
      if (!this.creditsShown && t >= work.creditsTime) {
        this.creditsShown = true;
        this.el.credits.hidden = false;
        requestAnimationFrame(() => this.el.credits.classList.add('is-visible'));
      }
      if (t >= work.endTime) {
        this.state = 'ended';
        document.documentElement.dataset.state = 'ended';
        this.frozenTime = work.endTime;
        this.transport?.stop();
        // 余韻の映像を少し見せてから描画を止める
        window.setTimeout(() => {
          if (this.state === 'ended') this.stopLoop();
        }, 1500);
      }
    }

    work.update({
      t,
      ambientTime: this.ambientTime,
      started: this.state !== 'ready' && this.state !== 'loading',
      viewport: stage.size,
      reducedMotion: this.reducedMotion,
    });
    stage.render(dtMs);
  }

  /** 診断用の情報 (ブラウザテストから参照) */
  diagnostics() {
    return {
      state: this.state,
      musicTime: this.currentTime(),
      audioState: this.engine?.state ?? null,
      activeVoices: this.engine?.activeVoices ?? 0,
      quality: this.stage?.quality.level ?? null,
    };
  }

  async dispose(): Promise<void> {
    this.stopLoop();
    for (const c of this.cleanups) c();
    this.transport?.dispose();
    await this.engine?.dispose();
    this.work?.dispose();
    this.stage?.dispose();
  }
}
