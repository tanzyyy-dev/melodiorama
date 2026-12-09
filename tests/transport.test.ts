import { describe, expect, it, vi } from 'vitest';
import type { AudioEngine } from '../src/core/audio/engine';
import { Transport, type AudioCue } from '../src/core/audio/transport';

function fakeEngine() {
  const ctx = { currentTime: 10, state: 'running' as AudioContextState };
  const engine = { ctx, stopAll: vi.fn() } as unknown as AudioEngine & { ctx: typeof ctx };
  return engine;
}

describe('transport', () => {
  it('schedules cues inside the lookahead window at their exact context time', () => {
    vi.useFakeTimers();
    const engine = fakeEngine();
    const played: [number, number][] = [];
    const cues: AudioCue[] = [0, 0.5, 1, 2, 5].map((time) => ({ time, play: (when) => played.push([time, when]) }));
    const tr = new Transport(engine, cues, { lookahead: 1, intervalMs: 50 });
    tr.start(0);
    // origin = 10 + 0.12 → 0 と 0.5 が窓 (〜11.0) に入る
    expect(played.map((p) => p[0])).toEqual([0, 0.5]);
    expect(played[0][1]).toBeCloseTo(10.12);
    engine.ctx.currentTime = 11.15;
    tr.tick();
    expect(played.map((p) => p[0])).toEqual([0, 0.5, 1, 2]);
    expect(played[3][1]).toBeCloseTo(12.12);
    tr.stop();
    vi.useRealTimers();
  });

  it('skips cues that are far too late instead of bunching them up', () => {
    vi.useFakeTimers();
    const engine = fakeEngine();
    const played: number[] = [];
    const cues: AudioCue[] = [0, 0.1, 3].map((time) => ({ time, play: () => played.push(time) }));
    const tr = new Transport(engine, cues, { lookahead: 0.2 });
    tr.start(0);
    engine.ctx.currentTime = 12.5; // 長いスリープから復帰した
    tr.tick();
    expect(played).toEqual([0]);
    tr.stop();
    vi.useRealTimers();
  });

  it('does not schedule while the context is suspended', () => {
    vi.useFakeTimers();
    const engine = fakeEngine();
    const played: number[] = [];
    const tr = new Transport(engine, [{ time: 0.5, play: () => played.push(0.5) }], { lookahead: 0.1 });
    engine.ctx.state = 'suspended';
    tr.start(0);
    engine.ctx.currentTime = 10.6;
    tr.tick();
    expect(played).toEqual([]);
    engine.ctx.state = 'running';
    tr.tick();
    expect(played).toEqual([0.5]);
    tr.stop();
    vi.useRealTimers();
  });

  it('derives a monotonic music clock from the audio clock', () => {
    vi.useFakeTimers();
    const engine = fakeEngine();
    const tr = new Transport(engine, []);
    tr.start(-4);
    engine.ctx.currentTime = 12.12;
    expect(tr.now()).toBeCloseTo(-2);
    engine.ctx.currentTime = 12.0; // 時計が戻っても映像は戻さない
    expect(tr.now()).toBeCloseTo(-2);
    expect(tr.toContextTime(tr.toMusicTime(15))).toBeCloseTo(15);
    tr.stop();
    vi.useRealTimers();
  });

  it('uses the output timestamp so visuals match what is heard', () => {
    vi.useFakeTimers();
    const engine = fakeEngine();
    const ctx = engine.ctx as unknown as Record<string, unknown>;
    ctx.getOutputTimestamp = () => ({ contextTime: 11.0, performanceTime: 1000 });
    const tr = new Transport(engine, []);
    tr.start(0); // origin = 10.12
    expect(tr.now(1000)).toBeCloseTo(0.88);
    expect(tr.now(1050)).toBeCloseTo(0.93);
    // 補間は 100ms までに制限する
    expect(tr.now(5000)).toBeCloseTo(0.98);
    tr.stop();
    vi.useRealTimers();
  });

  it('rejects unsorted cues', () => {
    const engine = fakeEngine();
    expect(() => new Transport(engine, [{ time: 1, play() {} }, { time: 0, play() {} }])).toThrow();
  });
});
