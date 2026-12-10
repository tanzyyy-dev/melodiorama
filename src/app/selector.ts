import type { WorkEntry } from '../works/registry';
import { cardLook, snapTarget, wrapIndex, wrapOffset } from './carousel';

export const RANDOM = 'random';

/**
 * トップページのセレクタ。先頭の「Surprise me」(ランダム再生) と各作品のカードを円環状に並べる。
 * 左右のスワイプ・ドラッグ・横スクロール・矢印キー・脇のカードのタップで送り、中央のカードのタップで再生する。
 */
export class Selector {
  private readonly root = document.getElementById('selector')!;
  private readonly track = document.getElementById('selector-track')!;
  private readonly live = document.getElementById('selector-live')!;
  private readonly cards: HTMLButtonElement[];
  private readonly ids: string[];
  private pos = 0;
  private drag: { id: number; x: number; start: number; lastX: number; lastT: number; v: number; moved: boolean } | null = null;
  private suppressClick = false;
  private wheel = 0;
  private wheelTimer = 0;
  private readonly cleanups: (() => void)[] = [];
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  constructor(works: readonly WorkEntry[], private readonly onChoose: (id: string) => void) {
    const thumbs = (id: string) => `${import.meta.env.BASE_URL}thumbs/${id}.jpg`;
    this.ids = [RANDOM, ...works.map((w) => w.id)];
    this.cards = this.ids.map((id, i) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'card';
      card.dataset.id = id;
      card.setAttribute('aria-roledescription', 'slide');
      const art = document.createElement('span');
      art.className = 'card__art';
      const text = document.createElement('span');
      text.className = 'card__text';
      const title = document.createElement('span');
      title.className = 'card__title';
      const piece = document.createElement('span');
      piece.className = 'card__piece';
      if (id === RANDOM) {
        card.classList.add('card--random');
        for (const w of works.slice(0, 9)) {
          const img = document.createElement('img');
          img.src = thumbs(w.id);
          img.alt = '';
          img.decoding = 'async';
          art.append(img);
        }
        const mark = document.createElement('span');
        mark.className = 'card__mark';
        mark.textContent = '?';
        art.append(mark);
        title.textContent = 'Surprise me';
        piece.textContent = `One of ${works.length} machines, chosen by chance`;
        card.setAttribute('aria-label', `Surprise me — play one of ${works.length} machines chosen by chance`);
      } else {
        const w = works[i - 1];
        const img = document.createElement('img');
        img.src = thumbs(w.id);
        img.alt = '';
        img.loading = i <= 2 || i >= works.length ? 'eager' : 'lazy';
        img.decoding = 'async';
        art.append(img);
        title.textContent = w.title;
        const em = document.createElement('em');
        em.textContent = w.piece;
        piece.append(em, document.createElement('br'), w.composer);
        card.setAttribute('aria-label', `${w.title} — ${w.piece}, ${w.composer}`);
      }
      text.append(title, piece);
      card.append(art, text);
      this.track.append(card);
      return card;
    });
    if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      document.getElementById('selector-hint')!.textContent = 'Drag or use ← → to browse · click to play';
    }
    this.bind();
    this.layout(false);
  }

  show(): void {
    this.root.hidden = false;
    document.documentElement.dataset.state = 'top';
    requestAnimationFrame(() => this.root.classList.add('is-visible'));
    this.layout(false);
    this.cards[this.current()].focus({ preventScroll: true });
  }

  hide(): void {
    this.root.classList.remove('is-visible');
    this.root.hidden = true;
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  /** 中央のカードの作品 ID (Surprise me なら 'random') */
  get selected(): string {
    return this.ids[this.current()];
  }

  private current(): number {
    return wrapIndex(this.pos, this.ids.length);
  }

  private bind(): void {
    const on = (target: EventTarget, type: string, fn: (e: Event) => void, opts?: AddEventListenerOptions) => {
      target.addEventListener(type, fn, opts);
      this.cleanups.push(() => target.removeEventListener(type, fn, opts));
    };
    on(this.track, 'pointerdown', (e) => this.onDown(e as PointerEvent));
    on(this.track, 'pointermove', (e) => this.onMove(e as PointerEvent));
    on(this.track, 'pointerup', (e) => this.onUp(e as PointerEvent));
    on(this.track, 'pointercancel', (e) => this.onUp(e as PointerEvent));
    on(this.track, 'wheel', (e) => this.onWheel(e as WheelEvent), { passive: false });
    on(this.track, 'click', (e) => this.onClick(e as MouseEvent));
    on(document.getElementById('selector-prev')!, 'click', () => this.go(Math.round(this.pos) - 1));
    on(document.getElementById('selector-next')!, 'click', () => this.go(Math.round(this.pos) + 1));
    on(window, 'keydown', (e) => this.onKey(e as KeyboardEvent));
    on(window, 'resize', () => this.layout(false));
  }

  private onKey(e: KeyboardEvent): void {
    if (!this.visible || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      this.go(Math.round(this.pos) - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      this.go(Math.round(this.pos) + 1);
    }
    // Enter / Space は中央のカード (button) にフォーカスがあるので、ボタンの click として届く
  }

  private onDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    this.drag = { id: e.pointerId, x: e.clientX, start: this.pos, lastX: e.clientX, lastT: e.timeStamp, v: 0, moved: false };
    this.suppressClick = false;
  }

  private onMove(e: PointerEvent): void {
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) > 6) {
      d.moved = true;
      this.track.setPointerCapture(e.pointerId);
      this.root.classList.add('is-dragging');
    }
    if (!d.moved) return;
    const spacing = this.spacing();
    const dt = Math.max(16, e.timeStamp - d.lastT);
    d.v = 0.6 * d.v + 0.4 * (-(e.clientX - d.lastX) / spacing) / (dt / 1000);
    d.lastX = e.clientX;
    d.lastT = e.timeStamp;
    this.pos = d.start - dx / spacing;
    this.layout(false);
  }

  private onUp(e: PointerEvent): void {
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    this.drag = null;
    this.root.classList.remove('is-dragging');
    if (!d.moved) return;
    this.suppressClick = true;
    const stale = e.timeStamp - d.lastT > 120;
    this.go(snapTarget(this.pos, d.start, stale ? 0 : d.v));
  }

  private onWheel(e: WheelEvent): void {
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
    if (!delta) return;
    e.preventDefault();
    this.wheel += delta;
    window.clearTimeout(this.wheelTimer);
    this.wheelTimer = window.setTimeout(() => (this.wheel = 0), 180);
    if (Math.abs(this.wheel) > 60) {
      this.go(Math.round(this.pos) + Math.sign(this.wheel));
      this.wheel = 0;
    }
  }

  private onClick(e: MouseEvent): void {
    if (this.suppressClick) {
      this.suppressClick = false;
      return;
    }
    const card = (e.target as HTMLElement).closest<HTMLButtonElement>('.card');
    if (!card) return;
    const i = this.cards.indexOf(card);
    const offset = Math.round(wrapOffset(i, this.pos, this.ids.length));
    if (offset !== 0) {
      this.go(Math.round(this.pos) + offset);
      return;
    }
    this.onChoose(this.ids[i]);
  }

  private go(target: number): void {
    this.pos = target;
    this.layout(true);
    const i = this.current();
    const card = this.cards[i];
    if (this.visible) card.focus({ preventScroll: true });
    this.live.textContent = `${i + 1} of ${this.ids.length}: ${card.getAttribute('aria-label') ?? ''}`;
  }

  private spacing(): number {
    const w = this.cards[0].offsetWidth || 280;
    return w * (window.innerWidth > w * 2.2 ? 1.02 : 1.06);
  }

  private layout(animate: boolean): void {
    const n = this.ids.length;
    const spacing = this.spacing();
    this.root.classList.toggle('is-animating', animate && !this.reducedMotion.matches);
    const center = this.current();
    for (const [i, card] of this.cards.entries()) {
      const look = cardLook(wrapOffset(i, this.pos, n));
      card.style.transform = `translate(-50%, -50%) translateX(${(look.x * spacing).toFixed(1)}px) scale(${look.scale.toFixed(3)})`;
      card.style.opacity = look.opacity.toFixed(3);
      card.style.zIndex = String(look.z);
      card.style.visibility = look.opacity > 0.01 ? 'visible' : 'hidden';
      const isCenter = i === center;
      card.tabIndex = isCenter ? 0 : -1;
      card.classList.toggle('is-current', isCenter);
      card.setAttribute('aria-current', isCenter ? 'true' : 'false');
    }
  }

  dispose(): void {
    for (const c of this.cleanups) c();
  }
}
