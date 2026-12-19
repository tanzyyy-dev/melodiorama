// ブラウザでの動作確認 (Playwright)。
//
//   npm run build
//   npm run test:e2e                # vite preview を起動して検証
//   npm run test:e2e -- --url=http://localhost:5173/melodiorama/   # 既存のサーバーに対して検証
//   npm run test:e2e -- --browser=webkit                             # Safari 系エンジンで検証
//   npm run test:e2e -- --works=0006                                 # 作品ごとの検証を指定の作品だけに絞る
//     (作品を 1 つ追加しただけで共通部分を変えていないときは、追加した作品だけを検証すればよい。
//      共通の流れ (開始・一時停止・回転など) はその作品で確かめる)
//
// 必要なブラウザ: `npx playwright install chromium` (webkit も使う場合は webkit)
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium, webkit } from 'playwright-core';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? 'true'];
  }),
);
const browserName = args.browser ?? 'chromium';
const shotsDir = args.shots ?? 'test-results/e2e';
mkdirSync(shotsDir, { recursive: true });

let server = null;
let base = args.url;
if (!base) {
  const port = 4317;
  server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort'], { stdio: 'pipe' });
  base = `http://localhost:${port}/melodiorama/`;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('vite preview did not start')), 20000);
    server.stdout.on('data', (d) => {
      if (String(d).includes(String(port))) {
        clearTimeout(timer);
        resolve();
      }
    });
  });
}

const launcher = browserName === 'webkit' ? webkit : chromium;
const browser = await launcher.launch({
  args: browserName === 'chromium' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=user-gesture-required'] : [],
});

/** 登録済みの作品 ID (src/works/registry.ts と同じ) */
const WORK_IDS = ['0001', '0002', '0003', '0004', '0005', '0006', '0007', '0008', '0009', '0010', '0011', '0012', '0013', '0014', '0015'];
/** 各作品の開始時刻 (meta.startTime。開始時刻 0 は最初の音) */
const START_TIMES = { '0001': -4.2, '0002': -4.5, '0003': -7.2, '0004': -5, '0005': -4.5, '0006': -4, '0007': -4, '0008': -4.2, '0009': -4.2, '0010': -6, '0011': -7, '0012': -3.5, '0013': -4, '0014': -3, '0015': -4 };
/** 作品ごとの検証の対象 (--works=0005,0006 で絞り込む。省略時は全作品) */
const TARGETS = args.works ? args.works.split(',') : WORK_IDS;
for (const id of TARGETS) if (!WORK_IDS.includes(id)) throw new Error(`Unknown work id: ${id}`);
const only = (list) => list.filter(([id]) => TARGETS.includes(id));

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? '✔' : '✘'} ${name}${detail ? ` — ${detail}` : ''}`);
}

/** 既知の無害なログ (ソフトウェア描画環境固有の性能警告) */
const IGNORED = [/GPU stall due to ReadPixels/, /GL Driver Message/];

async function openPage(viewport, path) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: viewport.width < viewport.height });
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => {
    if ((m.type() === 'error' || m.type() === 'warning') && !IGNORED.some((r) => r.test(m.text()))) problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => problems.push(`requestfailed: ${r.url()}`));
  await page.goto(new URL(path, base).toString());
  return { context, page, problems };
}

const diag = (page) => page.evaluate(() => window.__melodiorama.diagnostics());
const waitState = (page, state, timeout = 30000) =>
  page.waitForFunction((s) => document.documentElement.dataset.state === s, state, { timeout });

try {
  // 1. トップ: セレクタ (既定はランダム再生のカード)
  {
    const { context, page, problems } = await openPage({ width: 390, height: 844 }, './');
    await waitState(page, 'top');
    const t0 = await diag(page);
    check('top page shows the selector with "Surprise me" first', t0.view === 'top' && t0.selected === 'random' && await page.isVisible('#selector'), JSON.stringify(t0));
    check('top page keeps no id in the URL', new URL(page.url()).searchParams.get('id') === null, page.url());
    const noPlayerUi = await page.evaluate(() => document.querySelectorAll('input[type=range], progress, audio[controls], video[controls]').length === 0);
    check('no conventional player controls in the DOM', noPlayerUi);
    const scroll = await page.evaluate(() => ({ h: document.scrollingElement.scrollHeight, w: document.scrollingElement.scrollWidth, ih: innerHeight, iw: innerWidth }));
    check('no unintended scrolling', scroll.h <= scroll.ih && scroll.w <= scroll.iw, JSON.stringify(scroll));
    // 左へ払うと次のカード、右へ払うと戻る
    const swipe = async (dx) => {
      await page.mouse.move(195 - dx / 2, 420);
      await page.mouse.down();
      for (let i = 1; i <= 8; i++) await page.mouse.move(195 - dx / 2 + (dx * i) / 8, 420);
      await page.mouse.up();
      await page.waitForTimeout(700);
      return (await diag(page)).selected;
    };
    const left = await swipe(-160);
    check('swiping left shows the next machine', left === WORK_IDS[0], left);
    const right = await swipe(160);
    const wrap = await swipe(160);
    check('swiping right goes back and wraps around', right === 'random' && wrap === WORK_IDS.at(-1), `${right}, ${wrap}`);
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(500);
    check('arrow keys move the selection', (await diag(page)).selected === 'random');
    await page.screenshot({ path: `${shotsDir}/top-phone.png` });

    // 2. 中央のカードのタップで、ランダムに選ばれた作品がそのまま始まる
    await page.mouse.click(195, 420);
    await waitState(page, 'playing', 30000);
    await page.waitForTimeout(800);
    const d0 = await diag(page);
    check('tapping "Surprise me" starts a random work without a second tap', d0.view === 'work' && WORK_IDS.includes(d0.id) && d0.audioState === 'running', JSON.stringify(d0));
    check('the playing work is written to the URL', new URL(page.url()).searchParams.get('id') === d0.id, page.url());
    check('gate is hidden when started from the selector', !(await page.isVisible('#gate')));
    await page.waitForTimeout(3000);
    const d1 = await diag(page);
    const advanced = d1.musicTime - d0.musicTime;
    check('music time follows wall time (frame-rate independent)', Math.abs(advanced - 3) < 0.35, `advanced ${advanced.toFixed(3)}s in 3s`);

    // 3. 演奏中のタップは止めずに選択肢を出す。「Pause」で止め、もう一度のタップで続きから
    await page.mouse.click(195, 300);
    await page.waitForTimeout(600);
    const m0 = await diag(page);
    await page.waitForTimeout(500);
    const m1 = await diag(page);
    check('tap shows the choices and keeps playing', m1.menu && m1.state === 'playing' && m1.musicTime > m0.musicTime && await page.isVisible('#menu'), JSON.stringify(m1));
    await page.click('#menu [data-action=pause]');
    await waitState(page, 'paused', 3000);
    const p0 = (await diag(page)).musicTime;
    await page.waitForTimeout(1000);
    const p1 = await diag(page);
    check('"Pause" stops sound and motion', p1.musicTime === p0 && p1.audioState === 'suspended' && !p1.menu, JSON.stringify(p1));
    await page.mouse.click(195, 300);
    await waitState(page, 'playing', 3000);
    await page.waitForTimeout(500);
    const r1 = await diag(page);
    check('tap while paused resumes from the same position', r1.musicTime > p0 && r1.musicTime - p0 < 1.0 && !r1.menu, `${p0.toFixed(2)} → ${r1.musicTime.toFixed(2)}`);
    await page.keyboard.press('Space');
    await waitState(page, 'paused', 3000);
    await page.keyboard.press('Space');
    await waitState(page, 'playing', 3000);
    check('Space pauses and resumes directly', true);
    await page.mouse.click(195, 300);
    await page.waitForTimeout(400);
    await page.mouse.click(195, 300);
    await page.waitForTimeout(500);
    check('a second tap dismisses the choices', !(await diag(page)).menu);
    await page.keyboard.press('m');
    const statusText = await page.textContent('#status');
    check('M toggles sound off', /Sound off/.test(statusText ?? ''), statusText ?? '');
    await page.keyboard.press('m');

    // 4. 画面の回転・リサイズ
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(400);
    const canvas = await page.evaluate(() => {
      const c = document.querySelector('canvas');
      return { cw: c.clientWidth, ch: c.clientHeight, iw: innerWidth, ih: innerHeight };
    });
    check('canvas follows rotation', canvas.cw === canvas.iw && canvas.ch === canvas.ih, JSON.stringify(canvas));
    await page.screenshot({ path: `${shotsDir}/rotated-landscape.png` });

    // 5. 裏に回ったら一時停止し、戻ったら同期を回復する
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(600);
    const h = await diag(page);
    check('hidden tab pauses audio', h.state === 'paused' && h.audioState === 'suspended', JSON.stringify(h));
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitState(page, 'playing', 3000);
    const v = await diag(page);
    check('returning tab resumes in sync', Math.abs(v.musicTime - h.musicTime) < 0.6, `${h.musicTime.toFixed(2)} → ${v.musicTime.toFixed(2)}`);

    // 6. 「Another piece」で別の作品、「All pieces」でトップへ
    const before = v.id;
    await page.mouse.click(422, 150);
    await page.waitForSelector('#menu.is-visible');
    await page.click('#menu [data-action=next]');
    await page.waitForFunction((id) => { const d = window.__melodiorama.diagnostics(); return d.id !== id && d.state === 'playing'; }, before, { timeout: 30000 });
    const n1 = await diag(page);
    check('"Another piece" plays a different work', n1.id !== before && WORK_IDS.includes(n1.id), `${before} → ${n1.id}`);
    check('only one canvas remains after switching', await page.evaluate(() => document.querySelectorAll('canvas').length) === 1);
    await page.waitForTimeout(1200);
    await page.mouse.click(422, 150);
    await page.waitForSelector('#menu.is-visible');
    await page.click('#menu [data-action=top]');
    await waitState(page, 'top', 5000);
    await page.waitForTimeout(1500);
    const top = await diag(page);
    check('"All pieces" returns to the selector and silences the work', top.view === 'top' && top.activeVoices === 0 && new URL(page.url()).searchParams.get('id') === null, JSON.stringify(top));
    check('no canvas is left on the top page', await page.evaluate(() => document.querySelectorAll('canvas').length) === 0);
    check('no console errors or warnings across the selector and playback', problems.length === 0, problems.join(' | '));
    await context.close();
  }

  // 7. 作品の URL を直接開くと、開始の案内から始まる
  {
    const { context, page } = await openPage({ width: 390, height: 844 }, `./?id=${TARGETS[0]}`);
    await waitState(page, 'ready');
    check('a bookmarked work URL shows its start gate', await page.isVisible('#gate'));
    await context.close();
  }

  // 8. 終盤から再生 → 終了表示 → タップでトップへ (資源が解放されること)
  for (const [i, [id, from]] of only([['0001', 126], ['0002', 204], ['0003', 96], ['0004', 140], ['0005', 110], ['0006', 155], ['0007', 208], ['0008', 136], ['0009', 61], ['0010', 34], ['0011', 214], ['0012', 58], ['0013', 116], ['0014', 61], ['0015', 222]]).entries()) {
    const { context, page, problems } = await openPage({ width: 1280, height: 720 }, `./?id=${id}&from=${from}`);
    await waitState(page, 'ready');
    await page.keyboard.press('Enter');
    await waitState(page, 'playing', 5000);
    await waitState(page, 'ended', 30000);
    const credits = await page.isVisible('#credits');
    check(`${id}: credits appear at the end`, credits);
    await page.waitForTimeout(2500);
    const e = await diag(page);
    check(`${id}: voices are released after the end`, e.activeVoices === 0, JSON.stringify(e));
    check(`${id}: a countdown to the next piece is shown`, e.countdown !== null && /Another piece begins in \d+/.test(await page.textContent('#credits-next') ?? ''), JSON.stringify(e));
    await page.screenshot({ path: `${shotsDir}/ended-${id}.png` });
    if (i === 0) {
      // 何もしなければ、操作なしで次のランダム再生へ移る (自動再生制限のもとで)
      await page.waitForFunction((cur) => { const d = window.__melodiorama.diagnostics(); return d.id !== cur && d.state === 'playing'; }, id, { timeout: 25000 });
      await page.waitForTimeout(1000);
      const next = await diag(page);
      check(`${id}: without input, another random work starts on its own`, next.id !== id && next.audioState === 'running' && next.musicTime < 0 && next.musicTime > START_TIMES[next.id] - 0.4, JSON.stringify(next));
    } else {
      await page.mouse.click(640, 300);
      await waitState(page, 'top', 5000);
      check(`${id}: tap after the end returns to the selector`, (await diag(page)).view === 'top');
    }
    check(`${id}: no console errors around the ending`, problems.length === 0, problems.join(' | '));
    await context.close();
  }

  // 9. 不正な作品 ID はトップへ
  {
    const { context, page, problems } = await openPage({ width: 820, height: 1180 }, './?id=9999');
    await waitState(page, 'top');
    check('unknown id falls back to the selector', new URL(page.url()).searchParams.get('id') === null, page.url());
    check('unknown id causes no errors', problems.length === 0, problems.join(' | '));
    await context.close();
  }
  for (const [name, vp] of [['desktop', { width: 1440, height: 900 }], ['tablet-landscape', { width: 1180, height: 820 }], ['phone-landscape', { width: 844, height: 390 }]]) {
    const { context, page } = await openPage(vp, './');
    await waitState(page, 'top');
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${shotsDir}/top-${name}.png` });
    await context.close();
  }

  // 10. 端末ごとの構図 (静止画)
  const viewports = {
    'phone-portrait': { width: 390, height: 844 },
    'phone-landscape': { width: 844, height: 390 },
    'tablet-portrait': { width: 820, height: 1180 },
    'tablet-landscape': { width: 1180, height: 820 },
    desktop: { width: 1440, height: 900 },
  };
  const moments = {
    '0001': [-4.2, 30, 95, 131],
    '0002': [-4.5, 30, 150, 214],
    '0003': [-7.2, 12, 33.6, 64, 104],
    '0004': [-5, 20, 60, 80, 129.5],
    '0005': [-4.5, 3, 12.8, 27.4, 60, 118],
    '0006': [-4, 8, 60, 106, 129.5, 150],
    '0007': [-4, -1.8, 9.17, 60.89, 124, 188, 216],
    '0008': [-4.2, 4.6, 58.4, 86.3, 119.2, 135.5, 139.9, 144.8],
    '0009': [-4.2, -1.5, 8.1, 23.1, 38.5, 53.6, 64.1, 70.7],
    '0010': [-6, -3.8, -2.4, 1.6, 6.3, 13.4, 22.2, 30.3, 39.8, 42.5],
    '0011': [-7, -3, 2, 9, 18, 30, 74, 102, 150, 226],
    '0012': [-3.5, 8.1, 23.5, 44.7, 60.2, 63],
    '0013': [-4, 23.4, 51.6, 72.68, 110.1],
    '0014': [-3, 8.2, 26.9, 46.95, 61.5],
    '0015': [-4, 9.37, 77.26, 125.14, 225.89],
  };
  for (const [id, times] of only(Object.entries(moments))) {
    for (const [name, vp] of Object.entries(viewports)) {
      let ok = true;
      for (const t of times) {
        const { context, page, problems } = await openPage(vp, `./?id=${id}&preview=${t}`);
        await waitState(page, 'preview');
        await page.waitForTimeout(1800);
        await page.screenshot({ path: `${shotsDir}/${id}-${name}-t${t}.png` });
        if (problems.length) {
          ok = false;
          check(`${id} ${name} t=${t} renders without errors`, false, problems.join(' | '));
        }
        await context.close();
      }
      if (ok) check(`${id} ${name} renders all sampled moments`, true);
    }
  }
} catch (err) {
  check('e2e run completed', false, String(err));
} finally {
  await browser.close();
  server?.kill();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed (${browserName})`);
process.exit(failed.length ? 1 : 0);
