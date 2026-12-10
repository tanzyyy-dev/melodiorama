import { createReverbImpulse, type ReverbOptions } from './reverb';

export interface AudioEngineOptions {
  /** 既存のコンテキストを使う (品質検証で OfflineAudioContext に書き出すときなど) */
  context?: AudioContext | OfflineAudioContext;
  /** 残響に送る量 (0..1) */
  reverbWet?: number;
  reverb?: Partial<ReverbOptions>;
}

export interface VoiceParams {
  /** 出力ゲイン */
  gain: number;
  /** -1 (左) .. 1 (右) */
  pan: number;
  /** ローパスのカットオフ (Hz)。省略時はフィルタなし */
  cutoff?: number;
  /** 再生速度 (1 = 原音) */
  playbackRate?: number;
  /**
   * 持続音: バッファの [start, end] (秒) を繰り返し再生し、release() で止めるまで鳴らし続ける。
   * 止め忘れを防ぐため maxDuration 秒後には必ず止まる。
   */
  loop?: { start: number; end: number; maxDuration: number };
}

/** 発音中のボイス。ダンパー (止音) の制御に使う */
export interface Voice {
  readonly when: number;
  /** when 以降に指定時定数で減衰させて止める */
  release(at: number, timeConstant?: number): void;
}

type IOSNavigator = Navigator & { audioSession?: { type: string } };

/**
 * Web Audio の出力系統を管理する。
 *
 *   voice ─┬─> dryBus ─────────────┐
 *          └─> reverbSend ─> convolver ─┴─> compressor ─> master ─> mute ─> destination
 *
 * ・すべての発音は AudioContext の時刻で事前に予約する (描画負荷の影響を受けない)
 * ・一時停止は AudioContext 自体の suspend で行うため、音と映像の時計が同時に止まる
 */
const MASTER_GAIN = 1.08;

export class AudioEngine {
  readonly ctx: AudioContext | OfflineAudioContext;
  private readonly dryBus: GainNode;
  private readonly reverbSend: GainNode;
  private readonly convolver: ConvolverNode;
  private readonly compressor: DynamicsCompressorNode;
  private readonly master: GainNode;
  private readonly muteGain: GainNode;
  private readonly active = new Set<AudioScheduledSourceNode>();
  private muted = false;
  private disposed = false;

  constructor(options: AudioEngineOptions = {}) {
    // iOS: 消音スイッチがオンでも鑑賞できるよう「再生」セッションを要求する
    const nav = navigator as IOSNavigator;
    if (nav.audioSession) {
      try {
        nav.audioSession.type = 'playback';
      } catch {
        /* 未対応環境では無視 */
      }
    }
    // 'playback' は遅延よりも安定性と省電力を優先する指定。
    // すべての発音を先行予約し、映像は出力時刻で合わせるので遅延は問題にならない。
    this.ctx = options.context ?? new AudioContext({ latencyHint: 'playback' });
    const ctx = this.ctx;

    this.dryBus = ctx.createGain();
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = options.reverbWet ?? 0.3;
    this.convolver = ctx.createConvolver();
    const [l, r] = createReverbImpulse(ctx.sampleRate, options.reverb);
    const ir = ctx.createBuffer(2, l.length, ctx.sampleRate);
    ir.copyToChannel(l, 0);
    ir.copyToChannel(r, 1);
    this.convolver.buffer = ir;

    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -16;
    this.compressor.knee.value = 12;
    this.compressor.ratio.value = 3;
    this.compressor.attack.value = 0.006;
    this.compressor.release.value = 0.25;

    this.master = ctx.createGain();
    this.master.gain.value = MASTER_GAIN;
    this.muteGain = ctx.createGain();

    this.dryBus.connect(this.compressor);
    this.reverbSend.connect(this.convolver);
    this.convolver.connect(this.compressor);
    this.compressor.connect(this.master);
    this.master.connect(this.muteGain);
    this.muteGain.connect(ctx.destination);
  }

  get state(): AudioContextState {
    return this.ctx.state;
  }

  get isMuted(): boolean {
    return this.muted;
  }

  /** 発音中の音源数 (テスト・診断用) */
  get activeVoices(): number {
    return this.active.size;
  }

  async resume(): Promise<void> {
    if (this.ctx instanceof AudioContext && this.ctx.state !== 'running') await this.ctx.resume();
  }

  async suspend(): Promise<void> {
    if (this.ctx instanceof AudioContext && this.ctx.state === 'running') await this.ctx.suspend();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    const now = this.ctx.currentTime;
    const g = this.muteGain.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.setTargetAtTime(muted ? 0 : 1, now, 0.05);
  }

  /** 作品を離れるときに全体の音量を下げる (急に途切れさせない) */
  fadeOut(seconds: number): void {
    const now = this.ctx.currentTime;
    const g = this.master.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.setTargetAtTime(0, now, seconds / 4);
  }

  /** 次の作品の開始時に音量を戻す */
  fadeIn(): void {
    const now = this.ctx.currentTime;
    const g = this.master.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(MASTER_GAIN, now);
  }

  /** バッファを指定時刻に鳴らす */
  playBuffer(buffer: AudioBuffer, when: number, params: VoiceParams): Voice {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    if (params.playbackRate) src.playbackRate.value = params.playbackRate;

    const amp = ctx.createGain();
    amp.gain.value = params.gain;
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, params.pan));

    let head: AudioNode = src;
    let filter: BiquadFilterNode | null = null;
    if (params.cutoff) {
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = Math.min(params.cutoff, ctx.sampleRate * 0.45);
      filter.Q.value = 0.5;
      src.connect(filter);
      head = filter;
    }
    head.connect(amp);
    amp.connect(panner);
    panner.connect(this.dryBus);
    panner.connect(this.reverbSend);

    let endAt = when + buffer.duration / (params.playbackRate ?? 1);
    if (params.loop) {
      src.loop = true;
      src.loopStart = params.loop.start;
      src.loopEnd = params.loop.end;
      endAt = when + params.loop.maxDuration;
    }
    src.start(when);
    src.stop(endAt);
    this.track(src, [filter, amp, panner]);

    let stopAt = endAt;
    return {
      when,
      release: (at: number, timeConstant = 0.08) => {
        const t = Math.max(at, when);
        if (t >= stopAt) return;
        amp.gain.setTargetAtTime(0, t, timeConstant);
        const newStop = t + timeConstant * 8;
        if (newStop < stopAt) {
          stopAt = newStop;
          try {
            src.stop(newStop);
          } catch {
            /* 既に停止済み */
          }
        }
      },
    };
  }

  private track(src: AudioScheduledSourceNode, chain: (AudioNode | null)[]): void {
    this.active.add(src);
    src.onended = () => {
      this.active.delete(src);
      src.disconnect();
      for (const n of chain) n?.disconnect();
    };
  }

  /** 予約済み・発音中の音をすべて止める (再生し直し時) */
  stopAll(): void {
    for (const src of this.active) {
      try {
        src.stop();
      } catch {
        /* 未開始のノードでも例外にしない */
      }
    }
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    this.stopAll();
    if (this.ctx instanceof AudioContext) await this.ctx.close();
  }
}

/** Float32Array (モノラル) から AudioBuffer を作る */
export function toAudioBuffer(ctx: BaseAudioContext, data: Float32Array<ArrayBuffer>, sampleRate: number): AudioBuffer {
  const buf = ctx.createBuffer(1, data.length, sampleRate);
  buf.copyToChannel(data, 0);
  return buf;
}
