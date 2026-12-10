import {
  ACESFilmicToneMapping,
  PCFShadowMap,
  SRGBColorSpace,
  Vector2,
  WebGLRenderer,
  WebGLRenderTarget,
  HalfFloatType,
  type PerspectiveCamera,
  type Scene,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FrameBudget, QUALITY_PROFILES, type QualityLevel, type QualityProfile } from './quality';

export interface BloomSettings {
  strength: number;
  radius: number;
  threshold: number;
}

export interface Viewport {
  width: number;
  height: number;
  aspect: number;
  pixelRatio: number;
}

/**
 * WebGL の描画面を管理する。作品は Scene と Camera を渡すだけでよい。
 * ・画面サイズ・回転への追従
 * ・品質段階 (解像度、ブルーム、影) の切り替え
 * ・フレーム時間に応じた自動的な品質低下
 */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private scene: Scene | null = null;
  private camera: PerspectiveCamera | null = null;
  private profile: QualityProfile;
  private readonly budget = new FrameBudget();
  private bloomSettings: BloomSettings = { strength: 0.8, radius: 0.5, threshold: 0.85 };
  private viewport: Viewport = { width: 1, height: 1, aspect: 1, pixelRatio: 1 };
  private readonly onQualityChange: ((p: QualityProfile) => void)[] = [];

  constructor(
    private readonly container: HTMLElement,
    level: QualityLevel,
  ) {
    this.profile = QUALITY_PROFILES[level];
    this.renderer = new WebGLRenderer({
      antialias: false, // MSAA はポストエフェクト側のレンダーターゲットで行う
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
    });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.canvas = this.renderer.domElement;
    this.canvas.setAttribute('aria-hidden', 'true');
    container.appendChild(this.canvas);
    this.applyProfile();
  }

  get quality(): QualityProfile {
    return this.profile;
  }

  get size(): Viewport {
    return this.viewport;
  }

  onQuality(cb: (p: QualityProfile) => void): void {
    this.onQualityChange.push(cb);
  }

  setScene(scene: Scene, camera: PerspectiveCamera): void {
    this.scene = scene;
    this.camera = camera;
    this.rebuildComposer();
  }

  setBloom(settings: BloomSettings): void {
    this.bloomSettings = settings;
    if (this.bloomPass) {
      this.bloomPass.strength = settings.strength;
      this.bloomPass.radius = settings.radius;
      this.bloomPass.threshold = settings.threshold;
    }
  }

  /** コンテナの大きさに合わせる。サイズが変わったら true */
  resize(): boolean {
    const w = Math.max(1, Math.round(this.container.clientWidth));
    const h = Math.max(1, Math.round(this.container.clientHeight));
    const pr = Math.min(window.devicePixelRatio || 1, this.profile.maxPixelRatio);
    const changed = w !== this.viewport.width || h !== this.viewport.height || pr !== this.viewport.pixelRatio;
    if (!changed) return false;
    this.viewport = { width: w, height: h, aspect: w / h, pixelRatio: pr };
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(w, h);
    }
    return true;
  }

  render(frameMs: number): void {
    if (!this.scene || !this.camera) return;
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
    if (this.budget.sample(frameMs)) this.degrade();
  }

  /** 品質を 1 段階下げる */
  degrade(): void {
    if (this.profile.level === 0) return;
    this.profile = QUALITY_PROFILES[(this.profile.level - 1) as QualityLevel];
    this.applyProfile();
    this.rebuildComposer();
    this.viewport = { ...this.viewport, width: 0 };
    this.resize();
    for (const cb of this.onQualityChange) cb(this.profile);
  }

  private applyProfile(): void {
    this.renderer.shadowMap.enabled = this.profile.shadows;
  }

  private rebuildComposer(): void {
    this.composer?.dispose();
    this.composer = null;
    this.bloomPass = null;
    if (!this.scene || !this.camera || !this.profile.bloom) return;
    const size = this.renderer.getSize(new Vector2());
    const target = new WebGLRenderTarget(size.x, size.y, {
      type: HalfFloatType,
      samples: this.profile.antialias ? 4 : 0,
    });
    const composer = new EffectComposer(this.renderer, target);
    composer.setPixelRatio(this.renderer.getPixelRatio());
    composer.setSize(size.x, size.y);
    composer.addPass(new RenderPass(this.scene, this.camera));
    const b = this.bloomSettings;
    // ブルームは半解像度で十分 (UnrealBloomPass 内部でさらに縮小される)
    this.bloomPass = new UnrealBloomPass(new Vector2(size.x / 2, size.y / 2), b.strength, b.radius, b.threshold);
    composer.addPass(this.bloomPass);
    composer.addPass(new OutputPass());
    this.composer = composer;
  }

  dispose(): void {
    this.composer?.dispose();
    this.renderer.dispose();
    // 作品を切り替えるたびに描画器を作り直すので、WebGL のコンテキストを確実に手放す
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}
