import { toAudioBuffer, type AudioEngine } from '../../core/audio/engine';
import type { AudioCue } from '../../core/audio/transport';
import { CUT_TC, TAIL_TAUS, TAIL_TC, attackOf, decayOf, registerOf, type Choreography } from './choreography';
import type { Glass } from './layout';

/**
 * グラスの音色を加算合成で作る (外部サンプル不使用)。
 *
 * 縁をこする指 (ここでは妖精) は、ガラスにくっついては滑る「スティックスリップ」で振動を送り続ける。
 * そのため音は、こすっている間ずっと同じ大きさで鳴り続ける持続音で、倍音は基音の整数倍に並ぶ
 * (くっつく・滑るの繰り返しが基音の周期に同期するため)。
 *
 * ・基音が主で、2〜4 倍音は弱い。大きな鉢は、小さなスピーカーでも聞こえるよう 2 倍音をやや強く
 * ・縁の振動は 2 つのごく近い振動数に分かれる (グラスの厚さや形のわずかなむら) ので、ゆっくりうなる
 * ・こすり始めは attackOf の時定数で立ち上がり、こするのをやめると decayOf の時定数で減衰する
 *   (映像のグラスの響き rubLevel と同じ式)
 *
 * 持続部分はループ再生する。ループの長さの中に各成分がちょうど整数回入るよう、振動数を
 * 1/ループ長 (Hz) の単位にそろえる (最低音でも 4 セント未満のずれ)。
 */
export const SAMPLE_RATE = 22050;
/** ループの始まり (立ち上がりが終わった後) */
export const LOOP_START = 1.4;

export function loopSeconds(midi: number): number {
  return midi < 58 ? 4 : 2;
}

export interface GlassPartial {
  ratio: number;
  amp: number;
  /** うなりの相手 (基音から少しずれた成分) の振動数差 (Hz)。0 ならなし */
  beat: number;
}

export function glassPartials(glass: Glass): GlassPartial[] {
  const reg = registerOf(glass.midi);
  const bowl = glass.kind === 'bowl';
  return [
    { ratio: 1, amp: 1, beat: 0.5 + 1.0 * reg },
    { ratio: 2, amp: bowl ? 0.34 : 0.16, beat: 0 },
    { ratio: 3, amp: bowl ? 0.12 : 0.06, beat: 0 },
    { ratio: 4, amp: bowl ? 0.05 : 0.025, beat: 0 },
  ];
}

export function synthesizeGlass(glass: Glass, sampleRate = SAMPLE_RATE): { data: Float32Array<ArrayBuffer>; loopStart: number; loopEnd: number } {
  const L = loopSeconds(glass.midi);
  const loopStart = Math.round(LOOP_START * sampleRate) / sampleRate;
  const length = Math.round((LOOP_START + L) * sampleRate);
  const out = new Float32Array(length);
  const q = (f: number) => Math.max(1, Math.round(f * L)) / L;
  const limit = sampleRate * 0.45;
  const comps: { f: number; amp: number; phase: number }[] = [];
  glassPartials(glass).forEach((p, k) => {
    const f = q(glass.frequency * p.ratio);
    if (f < limit) comps.push({ f, amp: p.amp, phase: k * 1.3 });
    if (p.beat > 0) {
      const fb = q(glass.frequency * p.ratio + p.beat);
      if (fb !== f && fb < limit) comps.push({ f: fb, amp: p.amp * 0.3, phase: 2.1 });
    }
  });
  for (const c of comps) {
    const w = (2 * Math.PI * c.f) / sampleRate;
    const cw = Math.cos(w);
    const sw = Math.sin(w);
    let re = Math.cos(c.phase);
    let im = Math.sin(c.phase);
    for (let i = 0; i < length; i++) {
      out[i] += im * c.amp;
      const nr = re * cw - im * sw;
      im = re * sw + im * cw;
      re = nr;
    }
  }
  // 実効値をそろえる (低い鉢はやや大きく: 小さなスピーカーと等ラウドネスの補正)
  const s0 = Math.round(loopStart * sampleRate);
  let sum = 0;
  for (let i = s0; i < length; i++) sum += out[i] * out[i];
  const reg = registerOf(glass.midi);
  const k = (0.15 * (1.25 - 0.45 * reg)) / (Math.sqrt(sum / (length - s0)) || 1);
  // 立ち上がり: 1 - exp(-t / attack)。ループの始まりでは 1 にそろえる
  const a = attackOf(glass.midi);
  const floor = Math.exp(-LOOP_START / a);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const env = t >= LOOP_START ? 1 : (1 - Math.exp(-t / a)) / (1 - floor);
    out[i] *= k * Math.min(1, env);
  }
  return { data: out, loopStart, loopEnd: loopStart + L };
}

export interface SampleBank {
  sampleRate: number;
  glasses: { data: Float32Array<ArrayBuffer>; loopStart: number; loopEnd: number }[];
}

export async function renderSampleBank(glasses: readonly Glass[], sampleRate = SAMPLE_RATE): Promise<SampleBank> {
  const out: SampleBank['glasses'] = [];
  for (const g of glasses) {
    out.push(synthesizeGlass(g, sampleRate));
    await new Promise((r) => setTimeout(r, 0));
  }
  return { sampleRate, glasses: out };
}

export const RUB_GAIN = 0.5;

export function createCues(engine: AudioEngine, bank: SampleBank, choreo: Choreography): AudioCue[] {
  const ctx = engine.ctx;
  const buffers = bank.glasses.map((g) => toAudioBuffer(ctx, g.data, bank.sampleRate));
  const cues: AudioCue[] = [];
  for (const rub of choreo.rubs) {
    const g = rub.glass;
    const b = bank.glasses[g.index];
    const decay = decayOf(g.midi);
    const held = rub.end - rub.start;
    const tail = held + TAIL_TAUS * decay;
    const cut = rub.next ? rub.next.start - rub.start : Infinity;
    cues.push({
      time: rub.start,
      play: (when: number) => {
        const voice = engine.playBuffer(buffers[g.index], when, {
          gain: RUB_GAIN * rub.velocity,
          pan: g.x / 3.2,
          loop: { start: b.loopStart, end: b.loopEnd, maxDuration: tail + 10 * TAIL_TC },
        });
        // こするのをやめると減衰し、同じグラスが次にこすられると前の響きは新しい振動に置き換わる。
        // release は呼ぶたびに、その時刻から新しい時定数で減衰させる (engine.ts)。時刻順に呼ぶ
        voice.release(when + held, decay);
        if (cut < tail) voice.release(when + cut, CUT_TC);
        else voice.release(when + tail, TAIL_TC);
      },
    });
  }
  cues.sort((a, b) => a.time - b.time);
  return cues;
}
