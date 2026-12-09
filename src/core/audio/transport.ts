import type { AudioEngine } from './engine';

/** タイムライン上の発音予約。play は AudioContext 時刻 when で呼ばれる */
export interface AudioCue {
  readonly time: number;
  play(when: number): void;
}

export interface TransportOptions {
  /** 何秒先まで予約するか */
  lookahead?: number;
  /** 予約処理の間隔 (ミリ秒) */
  intervalMs?: number;
}

/**
 * 音楽時刻の基準となるトランスポート。
 *
 * ・音楽時刻 t は AudioContext の時計から導出する。描画のフレームレートに依存しない。
 * ・発音は lookahead 秒先まで Web Audio に予約する (A Tale of Two Clocks 方式)。
 * ・映像用の now() は getOutputTimestamp() を使い「スピーカーから実際に出ている音」の
 *   時刻を返す。出力遅延の大きい端末 (Bluetooth 等) でも映像が音に合う。
 */
export class Transport {
  private origin = 0;
  private cueIndex = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastNow = -Infinity;
  private readonly lookahead: number;
  private readonly intervalMs: number;
  private running = false;

  constructor(
    private readonly engine: AudioEngine,
    private readonly cues: readonly AudioCue[],
    options: TransportOptions = {},
  ) {
    this.lookahead = options.lookahead ?? 0.8;
    this.intervalMs = options.intervalMs ?? 100;
    for (let i = 1; i < cues.length; i++) {
      if (cues[i].time < cues[i - 1].time) throw new Error('cues must be sorted by time');
    }
  }

  get isRunning(): boolean {
    return this.running;
  }

  /** 音楽時刻 fromTime から再生を開始する */
  start(fromTime: number): void {
    this.stop();
    const ctx = this.engine.ctx;
    this.origin = ctx.currentTime + 0.12 - fromTime;
    this.cueIndex = this.cues.findIndex((c) => c.time >= fromTime);
    if (this.cueIndex < 0) this.cueIndex = this.cues.length;
    this.lastNow = fromTime;
    this.running = true;
    this.tick();
    this.timer = setInterval(() => this.tick(), this.intervalMs);
  }

  /** 予約を止め、鳴っている音を消す */
  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    if (this.running) this.engine.stopAll();
    this.running = false;
  }

  /** 定期的に呼ばれ、lookahead 内の発音を予約する */
  tick(): void {
    if (!this.running) return;
    const ctx = this.engine.ctx;
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const horizon = now + this.lookahead;
    while (this.cueIndex < this.cues.length) {
      const cue = this.cues[this.cueIndex];
      const when = this.origin + cue.time;
      if (when > horizon) break;
      // 大きく遅れた発音 (長時間のスリープ等) は鳴らさない: まとめて鳴ると不快なため
      if (when >= now - 0.05) cue.play(Math.max(when, now));
      this.cueIndex++;
    }
  }

  /** AudioContext 時刻 → 音楽時刻 */
  toMusicTime(contextTime: number): number {
    return contextTime - this.origin;
  }

  /** 音楽時刻 → AudioContext 時刻 */
  toContextTime(musicTime: number): number {
    return musicTime + this.origin;
  }

  /**
   * 現在スピーカーから聞こえている音の音楽時刻。
   * 単調増加を保証する (再開始時のみリセット)。
   */
  now(perfNow: number = performance.now()): number {
    const ctx = this.engine.ctx;
    let contextTime = ctx.currentTime;
    // OfflineAudioContext やテスト用の偽物にも対応するため、機能の有無で判定する
    const rt = ctx as Partial<AudioContext>;
    const ts = typeof rt.getOutputTimestamp === 'function' ? rt.getOutputTimestamp.call(ctx) : null;
    if (ts && ts.contextTime !== undefined && ts.performanceTime !== undefined && ts.contextTime > 0) {
      let ext = 0;
      if (ctx.state === 'running') {
        // currentTime は数ミリ〜数十ミリ秒単位で進むため、性能時計で補間する
        ext = Math.min(0.1, Math.max(0, (perfNow - ts.performanceTime) / 1000));
      }
      contextTime = ts.contextTime + ext;
    } else {
      const latency = (rt.outputLatency || 0) + (rt.baseLatency || 0);
      contextTime = Math.max(0, contextTime - latency);
    }
    const t = this.toMusicTime(contextTime);
    if (t > this.lastNow) this.lastNow = t;
    return this.lastNow;
  }

  dispose(): void {
    this.stop();
  }
}
