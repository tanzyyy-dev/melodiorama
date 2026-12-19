// 音質の検証: 作品の音を OfflineAudioContext で最初から最後まで書き出し、
// ピーク・クリッピング・音量の推移を調べる。WAV も保存できる。
//
//   npm run dev  (別ターミナル)
//   node scripts/render-audio.mjs http://localhost:5173/melodiorama/ out.wav [作品ID (既定 0001)]
//   (WAV を保存しない場合は out.wav の代わりに - を指定)
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const base = process.argv[2] ?? 'http://localhost:5173/melodiorama/';
const out = process.argv[3] && process.argv[3] !== '-' ? process.argv[3] : null;
const id = process.argv[4] ?? '0001';
const browser = await chromium.launch();
const page = await browser.newPage();
// 描画や Vite の HMR から分離した同一オリジンで音声だけを評価する。
const harness = new URL('audio-render', base).toString();
await page.route(harness, (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Audio render</title>' }));
await page.goto(harness);
const result = await page.evaluate(async ([root, id]) => {
  const { AudioEngine } = await import(`${root}src/core/audio/engine.ts`);
  const sr = 48000;
  const pre = 4.5;
  let notes;
  let seconds;
  let makeCues;
  if (id === '0015') {
    const inst = await import(`${root}src/works/0015-midnight-spats/instrument.ts`);
    const { buildScore } = await import(`${root}src/works/0015-midnight-spats/score.ts`);
    const score = buildScore();
    notes = score.notes;
    seconds = pre + score.end + 6;
    const bank = await inst.renderSampleBank(notes);
    makeCues = (engine) => inst.createCues(engine, bank, notes);
  } else if (id === '0014') {
    const inst = await import(`${root}src/works/0014-rose-relay/instrument.ts`);
    const { buildScore } = await import(`${root}src/works/0014-rose-relay/score.ts`);
    const score = buildScore();
    notes = score.notes;
    seconds = pre + score.end + 6;
    const bank = await inst.renderSampleBank(notes);
    makeCues = (engine) => inst.createCues(engine, bank, notes);
  } else if (id === '0013') {
    const inst = await import(`${root}src/works/0013-medusa-choir/instrument.ts`);
    const { buildScore } = await import(`${root}src/works/0013-medusa-choir/score.ts`);
    const score = buildScore();
    notes = score.notes;
    seconds = pre + score.end + 6;
    const bank = await inst.renderSampleBank(notes);
    makeCues = (engine) => inst.createCues(engine, bank, notes);
  } else if (id === '0012') {
    const inst = await import(`${root}src/works/0012-tideclock/instrument.ts`);
    const { buildScore } = await import(`${root}src/works/0012-tideclock/score.ts`);
    const score = buildScore();
    notes = score.notes;
    seconds = pre + score.final + 10;
    const bank = inst.renderSampleBank(notes);
    makeCues = (engine) => inst.createCues(engine, bank, notes, score.bar);
  } else if (id === '0011') {
    const inst = await import(`${root}src/works/0011-fractal-canopy/instrument.ts`);
    const { buildScore } = await import(`${root}src/works/0011-fractal-canopy/score.ts`);
    const { buildMotion, TAIL } = await import(`${root}src/works/0011-fractal-canopy/motion.ts`);
    const score = buildScore();
    const motion = buildMotion(score);
    notes = score.notes;
    seconds = pre + score.final + TAIL;
    const bank = inst.renderSampleBank(notes);
    makeCues = (engine) => inst.createCues(engine, bank, motion.strikes);
  } else if (id === '0010') {
    const inst = await import(`${root}src/works/0010-toybox-parade/instrument.ts`);
    const { buildScore } = await import(`${root}src/works/0010-toybox-parade/score.ts`);
    const { buildMotion, TAIL } = await import(`${root}src/works/0010-toybox-parade/motion.ts`);
    const score = buildScore();
    const motion = buildMotion(score);
    notes = score.notes;
    seconds = pre + score.end + TAIL;
    const bank = inst.renderSampleBank(notes);
    makeCues = (engine) => inst.createCues(engine, bank, notes, motion.strikes);
  } else if (id === '0009') {
    const inst = await import(`${root}src/works/0009-sakura-automata/instrument.ts`);
    const { buildScore } = await import(`${root}src/works/0009-sakura-automata/score.ts`);
    const { TAIL } = await import(`${root}src/works/0009-sakura-automata/motion.ts`);
    const score = buildScore();
    notes = score.notes;
    seconds = pre + score.end + TAIL;
    const bank = inst.renderSampleBank(notes);
    makeCues = (engine) => inst.createCues(engine, bank, notes);
  } else if (id === '0008') {
    const inst = await import(`${root}src/works/0008-facet-engine/instrument.ts`);
    const { buildScore } = await import(`${root}src/works/0008-facet-engine/score.ts`);
    const { buildLayout } = await import(`${root}src/works/0008-facet-engine/layout.ts`);
    const { RING_OUT } = await import(`${root}src/works/0008-facet-engine/motion.ts`);
    const score = buildScore();
    notes = score.notes;
    seconds = pre + score.end + RING_OUT;
    const bank = inst.renderSampleBank(notes);
    const { panForPitch } = buildLayout(notes);
    makeCues = (engine) => inst.createCues(engine, bank, notes, panForPitch);
  } else if (id === '0007') {
    const inst = await import(`${root}src/works/0007-brass-aviary/instrument.ts`);
    const { buildScore } = await import(`${root}src/works/0007-brass-aviary/score.ts`);
    const { buildPipes } = await import(`${root}src/works/0007-brass-aviary/organ.ts`);
    const score = buildScore();
    notes = score.notes;
    seconds = pre + score.end + 6.2;
    const bank = inst.renderSampleBank(buildPipes(notes));
    makeCues = (engine) => inst.createCues(engine, bank, notes);
  } else if (id === '0006') {
    const inst = await import(`${root}src/works/0006-shuttle-harp/instrument.ts`);
    const { buildScore } = await import(`${root}src/works/0006-shuttle-harp/score.ts`);
    const { planDamping } = await import(`${root}src/works/0006-shuttle-harp/damper.ts`);
    const score = buildScore();
    notes = score.notes;
    const damping = planDamping(score);
    seconds = pre + notes.reduce((m, n) => Math.max(m, n.time), 0) + inst.TAIL_SECONDS + 3;
    const bank = await inst.renderSampleBank(notes);
    makeCues = (engine) => inst.createCues(engine, bank, notes, damping);
  } else if (id === '0005') {
    const inst = await import(`${root}src/works/0005-rolling-minuet/instrument.ts`);
    const { buildMinuetScore } = await import(`${root}src/works/0005-rolling-minuet/score.ts`);
    const { buildLayout } = await import(`${root}src/works/0005-rolling-minuet/layout.ts`);
    const { buildChoreography } = await import(`${root}src/works/0005-rolling-minuet/choreography.ts`);
    const score = buildMinuetScore();
    notes = score.timeline.notes;
    const choreo = buildChoreography(notes, buildLayout(notes));
    seconds = pre + score.timeline.lastNoteTime + inst.TAIL_SECONDS + 3;
    const bank = await inst.renderSampleBank(choreo.strikes);
    makeCues = (engine) => inst.createCues(engine, bank, choreo.strikes);
  } else if (id === '0004') {
    const inst = await import(`${root}src/works/0004-glass-reverie/instrument.ts`);
    const { buildTraumereiScore } = await import(`${root}src/works/0004-glass-reverie/score.ts`);
    const { buildLayout } = await import(`${root}src/works/0004-glass-reverie/layout.ts`);
    const { buildChoreography } = await import(`${root}src/works/0004-glass-reverie/choreography.ts`);
    const score = buildTraumereiScore();
    notes = score.timeline.notes;
    const layout = buildLayout(notes.map((n) => n.midi));
    const choreo = buildChoreography(notes, layout);
    seconds = pre + choreo.lastEnd + 16;
    const bank = await inst.renderSampleBank(layout.glasses);
    makeCues = (engine) => inst.createCues(engine, bank, choreo);
  } else if (id === '0003') {
    const inst = await import(`${root}src/works/0003-candle-pyramid/instrument.ts`);
    const { buildStilleNachtScore } = await import(`${root}src/works/0003-candle-pyramid/score.ts`);
    const { buildChoreography } = await import(`${root}src/works/0003-candle-pyramid/choreography.ts`);
    const score = buildStilleNachtScore();
    notes = score.timeline.notes;
    seconds = 7.5 + score.timeline.lastNoteTime + 8;
    const choreo = buildChoreography(score.verse, notes);
    const bank = await inst.renderSampleBank(choreo.teeth);
    makeCues = (engine) => inst.createCues(engine, bank, choreo);
  } else if (id === '0002') {
    const inst = await import(`${root}src/works/0002-lantern-lake/instrument.ts`);
    const { buildGymnopedieScore } = await import(`${root}src/works/0002-lantern-lake/score.ts`);
    const { buildChoreography } = await import(`${root}src/works/0002-lantern-lake/choreography.ts`);
    const score = buildGymnopedieScore();
    notes = score.timeline.notes;
    seconds = pre + score.timeline.lastNoteTime + 12;
    const bank = await inst.renderSampleBank(notes);
    const lanterns = buildChoreography(notes).lanterns;
    makeCues = (engine) => inst.createCues(engine, bank, notes, lanterns);
  } else {
    const inst = await import(`${root}src/works/0001-spiral-carillon/instrument.ts`);
    const { buildPreludeScore } = await import(`${root}src/works/0001-spiral-carillon/score.ts`);
    const score = buildPreludeScore();
    notes = score.timeline.notes;
    seconds = pre + score.timeline.lastNoteTime + 9;
    const bank = await inst.renderSampleBank(notes.map((n) => n.midi), sr);
    makeCues = (engine) => inst.createCues(engine, bank, notes);
  }
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sr), sr);
  const engine = new AudioEngine({ context: ctx, reverbWet: 0.3 });
  const cues = makeCues(engine);
  // 前奏 (負の時刻) の音も書き出せるよう、作品ごとの前奏の長さだけずらす
  const lead = id === '0003' ? 7.5 : pre;
  for (const c of cues) c.play(c.time + lead);
  const t0 = performance.now();
  const buf = await ctx.startRendering();
  const renderMs = performance.now() - t0;
  const L = buf.getChannelData(0);
  const R = buf.getChannelData(1);
  let peak = 0;
  let clipped = 0;
  for (let i = 0; i < L.length; i++) {
    const a = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    if (a > peak) peak = a;
    if (a >= 0.999) clipped++;
  }
  // 1 秒ごとの RMS (dBFS)
  const rmsDb = [];
  for (let s = 0; s + sr <= L.length; s += sr) {
    let sum = 0;
    for (let i = s; i < s + sr; i++) sum += (L[i] * L[i] + R[i] * R[i]) / 2;
    rmsDb.push(Math.round(10 * Math.log10(sum / sr + 1e-12) * 10) / 10);
  }
  // 16bit WAV
  const n = L.length;
  const wav = new DataView(new ArrayBuffer(44 + n * 4));
  const w = (o, s) => [...s].forEach((ch, i) => wav.setUint8(o + i, ch.charCodeAt(0)));
  w(0, 'RIFF'); wav.setUint32(4, 36 + n * 4, true); w(8, 'WAVE'); w(12, 'fmt ');
  wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 2, true);
  wav.setUint32(24, sr, true); wav.setUint32(28, sr * 4, true); wav.setUint16(32, 4, true); wav.setUint16(34, 16, true);
  w(36, 'data'); wav.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) {
    wav.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i])) * 32767, true);
    wav.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i])) * 32767, true);
  }
  const bytes = new Uint8Array(wav.buffer);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { seconds, renderMs, notes: notes.length, peak, clipped, rmsDb, wav: btoa(bin) };
}, [new URL(base).pathname, id]);
await browser.close();
const { wav, ...stats } = result;
console.log(JSON.stringify({ ...stats, rmsDb: stats.rmsDb.join(' ') }, null, 1));
if (out) {
  writeFileSync(out, Buffer.from(wav, 'base64'));
  console.log('wrote', out);
}
