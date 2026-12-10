import { AudioEngine } from '../core/audio/engine';
import { Transport } from '../core/audio/transport';
import { estimateQuality, type QualityLevel } from '../core/render/quality';
import { Stage } from '../core/render/stage';
import type { WorkInstance, WorkModule } from '../core/work';

/**
 * 1 つの作品の鑑賞のライフサイクル。作品を切り替えるときは Shell が新しい App を作る。
 *
 *   loading ─(作品と音色の準備)→ ready ─(画面をタップ / 自動開始)→ playing ⇄ paused
 *                                                                 │
 *                                                                 └→ ended ─(タップ)→ トップへ
 *                                                                          └(一定時間)→ 次のランダム再生
 *
 * ・演奏中のタップは音を止めず、「一時停止 / 別の曲 / トップへ」の選択肢を出す。
 *   一時停止中のタップだけが続きから再生する
 * ・一時停止は AudioContext を止めることで、音と映像を同時に止める
 * ・AudioContext は Shell が持ち、作品をまたいで使い回す (自動再生制限は最初の操作で一度だけ解除される)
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
  /** 準備ができたら開始の案内を出さずに演奏を始める (セレクタや次の作品から来たとき) */
  autostart: boolean;
  /** 作品をまたいで共有する音響系。最初の呼び出しはユーザー操作の中で行われる */
  engine(): AudioEngine;
  /** トップ (セレクタ) へ戻る */
  onTop(): void;
  /** 別の作品をランダムに再生する */
  onNext(): void;
}

/** 終了後、何も操作がなければ次の作品へ移るまでの秒数 */
export const NEXT_DELAY = 12;
/** 演奏中に出した選択肢を、操作がなければ閉じるまでの時間 */
const MENU_TIMEOUT = 6000;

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
  creditsAgain: HTMLElement;
  creditsNext: HTMLElement;
  menu: HTMLElement;
  veil: HTMLElement;
}

/** 前の作品が残した表示 (案内・曲名・終了表示・選択肢) を消す。トップへ戻るときにも使う */
export function resetWorkUi(): void {
  const el = (id: string) => $(id);
  const gate = el('gate') as HTMLButtonElement;
  gate.hidden = true;
  gate.disabled = true;
  gate.classList.remove('is-leaving');
  el('gate-hint').textContent = 'Preparing…';
  el('gate-tagline').textContent = '';
  for (const id of ['caption', 'status', 'credits', 'menu']) {
    el(id).classList.remove('is-visible');
  }
  el('caption').textContent = '';
  el('status').textContent = '';
  el('credits').hidden = true;
  el('credits-next').textContent = '';
  el('menu').hidden = true;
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
  private menuTimer = 0;
  private countdownTimer = 0;
  private countdownLeft = 0;
  private leaving = false;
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
      creditsAgain: $('credits-again'),
      creditsNext: $('credits-next'),
      menu: $('menu'),
      veil: $('veil'),
    };
    this.reducedMotion = this.motionQuery.matches;
    resetWorkUi();
    this.el.gate.hidden = false;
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
    this.el.creditsAgain.textContent = `${this.finePointer() ? 'Click' : 'Tap'} to choose another piece`;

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

    if (this.options.autostart) this.el.gate.hidden = true;
    this.startLoop();
    await work.prepareAudio();
    if (this.disposed) return;
    this.state = 'ready';
    document.documentElement.dataset.state = 'ready';
    if (this.options.autostart) {
      this.start();
      return;
    }
    this.el.gate.disabled = false;
    const action = work.meta.startAction ?? 'wind the machine';
    this.el.gateHint.textContent = `${this.finePointer() ? 'Click' : 'Tap'} to ${action}`;
    this.el.gate.focus({ preventScroll: true });
  }

  private finePointer(): boolean {
    return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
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
    on(this.el.stage, 'click', () => this.onTap());
    on(this.el.credits, 'click', (e) => {
      if ((e.target as HTMLElement).closest('a')) return;
      this.goTop();
    });
    on(this.el.menu, 'click', (e) => {
      const action = (e.target as HTMLElement).closest<HTMLElement>('[data-action]')?.dataset.action;
      if (action === 'pause') {
        this.closeMenu();
        this.pause(false);
      } else if (action === 'next') {
        this.leave(() => this.options.onNext());
      } else if (action === 'top') {
        this.goTop();
      }
    });
    on(this.el.menu, 'pointermove', () => this.armMenuTimer());
    on(this.el.menu, 'focusin', () => this.armMenuTimer());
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
    if (e.metaKey || e.ctrlKey || e.altKey || this.leaving) return;
    const key = e.key.toLowerCase();
    if (this.state === 'ready') return; // 開始ボタンにフォーカスがあるので Enter / Space はボタンが処理する
    // 選択肢やリンクにフォーカスがあるときの Enter / Space は、そのボタンが処理する
    const onControl = (e.target as HTMLElement | null)?.closest?.('button, a') && !(e.target as HTMLElement).closest('#gate');
    if ((key === 'enter' || key === ' ') && onControl) return;
    if (key === ' ' || key === 'k') {
      e.preventDefault();
      if (this.state === 'ended' || this.creditsShown) this.goTop();
      else this.toggle();
    } else if (key === 'enter') {
      e.preventDefault();
      if (this.state === 'ended' || this.creditsShown) this.goTop();
      else if (this.state === 'playing') this.openMenu(true);
      else this.toggle();
    } else if (key === 'escape') {
      if (this.menuOpen) this.closeMenu();
      else if (this.state === 'playing') this.pause(false);
    } else if (key === 'm') {
      this.toggleMute();
    }
  }

  /** 画面のタップ: 演奏中は選択肢を出す (音は止めない)。一時停止中は続きから。終了後はトップへ */
  private onTap(): void {
    if (this.leaving) return;
    if (this.state === 'ended' || this.creditsShown) this.goTop();
    else if (this.state === 'playing') {
      if (this.menuOpen) this.closeMenu();
      else this.openMenu(false);
    } else if (this.state === 'paused') void this.resume();
  }

  private get menuOpen(): boolean {
    return !this.el.menu.hidden;
  }

  private openMenu(focus: boolean): void {
    const menu = this.el.menu;
    menu.hidden = false;
    requestAnimationFrame(() => menu.classList.add('is-visible'));
    if (focus) menu.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    this.armMenuTimer();
  }

  private armMenuTimer(): void {
    window.clearTimeout(this.menuTimer);
    this.menuTimer = window.setTimeout(() => this.closeMenu(), MENU_TIMEOUT);
  }

  private closeMenu(): void {
    window.clearTimeout(this.menuTimer);
    if (this.el.menu.contains(document.activeElement)) this.el.stage.focus({ preventScroll: true });
    this.el.menu.classList.remove('is-visible');
    this.el.menu.hidden = true;
  }

  private goTop(): void {
    this.leave(() => this.options.onTop());
  }

  /** 画面を暗くしてから次の画面へ (音はそのあいだに消える) */
  private leave(next: () => void): void {
    if (this.leaving) return;
    this.leaving = true;
    this.closeMenu();
    this.stopCountdown();
    this.el.veil.classList.remove('is-clear');
    this.engine?.fadeOut(0.6);
    window.setTimeout(next, this.reducedMotion ? 250 : 700);
  }

  /** 開始: ユーザー操作の中で AudioContext を作る (自動再生制限への対応) */
  private start(): void {
    if (this.state !== 'ready' || !this.work) return;
    const work = this.work;
    let engine: AudioEngine;
    try {
      engine = this.options.engine();
    } catch {
      this.fail('This browser cannot play Web Audio.');
      return;
    }
    void engine.resume();
    engine.fadeIn();
    this.engine = engine;
    this.transport = new Transport(engine, work.createCues(engine));
    const onAudioState = () => {
      // 着信などで OS に止められた場合 (iOS の "interrupted")
      if (this.state === 'playing' && engine.ctx.state !== 'running') this.pause(true);
    };
    engine.ctx.addEventListener('statechange', onAudioState);
    this.cleanups.push(() => engine.ctx.removeEventListener('statechange', onAudioState));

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

  private toggle(): void {
    if (this.state === 'playing') {
      this.closeMenu();
      this.pause(false);
    }
    else if (this.state === 'paused') void this.resume();
  }

  private pause(auto: boolean): void {
    if (this.state !== 'playing' || !this.engine || !this.transport) return;
    this.frozenTime = this.transport.now();
    this.state = 'paused';
    document.documentElement.dataset.state = 'paused';
    this.autoPaused = auto;
    void this.engine.suspend();
    this.closeMenu();
    this.showStatus(this.finePointer() ? 'Paused — click or press Space to continue' : 'Paused — tap to continue', 0);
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
      this.stopCountdown();
    } else {
      if (this.state === 'paused' && this.autoPaused) void this.resume();
      else this.requestFrame();
      if (this.state === 'ready') this.startLoop();
      if (this.state === 'ended' && !this.leaving) this.startCountdown();
    }
  }

  /** 終了後の待ち時間。何も操作がなければ次のランダム再生へ */
  private startCountdown(): void {
    this.stopCountdown();
    this.countdownLeft = NEXT_DELAY;
    const tick = () => {
      if (this.countdownLeft <= 0) {
        this.leave(() => this.options.onNext());
        return;
      }
      this.el.creditsNext.textContent = `Another piece begins in ${this.countdownLeft}`;
      this.countdownLeft -= 1;
      this.countdownTimer = window.setTimeout(tick, 1000);
    };
    tick();
  }

  private stopCountdown(): void {
    window.clearTimeout(this.countdownTimer);
    this.countdownTimer = 0;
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
        this.closeMenu();
        this.el.credits.hidden = false;
        requestAnimationFrame(() => this.el.credits.classList.add('is-visible'));
      }
      if (t >= work.endTime) {
        this.state = 'ended';
        document.documentElement.dataset.state = 'ended';
        this.frozenTime = work.endTime;
        this.transport?.stop();
        this.closeMenu();
        if (!document.hidden) this.startCountdown();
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
      menu: this.menuOpen,
      countdown: this.countdownTimer ? this.countdownLeft + 1 : null,
      musicTime: this.currentTime(),
      audioState: this.engine?.state ?? null,
      activeVoices: this.engine?.activeVoices ?? 0,
      quality: this.stage?.quality.level ?? null,
    };
  }

  private disposed = false;

  /** 作品の後片付け。音響系 (AudioContext) は Shell が持つので閉じない */
  dispose(): void {
    this.disposed = true;
    this.stopLoop();
    this.stopCountdown();
    window.clearTimeout(this.statusTimer);
    window.clearTimeout(this.menuTimer);
    for (const c of this.cleanups) c();
    this.transport?.dispose();
    this.engine?.stopAll();
    this.work?.dispose();
    this.stage?.dispose();
  }
}
