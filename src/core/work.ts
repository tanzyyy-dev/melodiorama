import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import type { AudioEngine } from './audio/engine';
import type { AudioCue } from './audio/transport';
import type { BloomSettings, Viewport } from './render/stage';
import type { QualityProfile } from './render/quality';

/**
 * 作品 (楽曲 + 演奏装置) とアプリケーション本体の間の約束事。
 *
 * アプリケーション側は「いつ・どの時刻を描くか」だけを決め、
 * 作品側は「音楽時刻 t のときに装置がどう見えるか / どの音を鳴らすか」だけを決める。
 */
export interface WorkMeta {
  /** 4 桁の作品 ID。公開後は変更しない */
  readonly id: string;
  /** 作品 (演奏装置) の名前 */
  readonly title: string;
  /** 楽曲名 */
  readonly piece: string;
  /** 作曲者 */
  readonly composer: string;
  /** 作曲年などの補足 */
  readonly pieceNote: string;
  /** 開始前に表示する一言 */
  readonly tagline: string;
  /**
   * 開始の案内に使う動詞句 ("Tap to …" / "Click to …" に続く)。
   * 省略時は "wind the machine"
   */
  readonly startAction?: string;
}

export interface WorkSetupContext {
  /** 環境マップの生成などに使う描画器 (描画そのものはアプリ側が行う) */
  readonly renderer: WebGLRenderer;
  readonly quality: QualityProfile;
  readonly reducedMotion: boolean;
}

/** 毎フレーム作品に渡される情報 */
export interface FrameState {
  /** 音楽時刻 (秒)。最初の発音が 0。開始前は startTime */
  readonly t: number;
  /** 環境演出用の時刻 (秒)。一時停止中は進まない */
  readonly ambientTime: number;
  /** 再生が始まっているか (開始前の待機画面では false) */
  readonly started: boolean;
  readonly viewport: Viewport;
  readonly reducedMotion: boolean;
}

export interface WorkInstance {
  readonly meta: WorkMeta;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly bloom: BloomSettings;
  /** 再生開始時の音楽時刻 (前奏の演出のため負の値) */
  readonly startTime: number;
  /** 作品が完全に終わる音楽時刻 (余韻を含む) */
  readonly endTime: number;
  /** 終了表示 (クレジット) を出し始める音楽時刻 */
  readonly creditsTime: number;
  /**
   * 音の準備 (音色の生成など)。ユーザー操作の前に呼ばれるため、
   * AudioContext は使わず OfflineAudioContext や純粋な計算で行うこと。
   */
  prepareAudio(): Promise<void>;
  /** AudioEngine 上で鳴らす発音予約の一覧 (時刻順) */
  createCues(engine: AudioEngine): AudioCue[];
  /** 音楽時刻 t の状態を描く。t だけから決まる純粋な関数として実装する */
  update(frame: FrameState): void;
  /** 描画品質が変わったとき */
  setQuality(quality: QualityProfile): void;
  dispose(): void;
}

export interface WorkModule {
  readonly meta: WorkMeta;
  create(ctx: WorkSetupContext): WorkInstance;
}
