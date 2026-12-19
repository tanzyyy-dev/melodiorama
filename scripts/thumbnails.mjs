// セレクタのカードに使うサムネイルを、各作品の静止画モード (?preview=時刻) から作る。
//
//   npm run build
//   node scripts/thumbnails.mjs                 # vite preview を起動して全作品を書き出す
//   node scripts/thumbnails.mjs --works=0010    # 指定の作品だけ
//
// 出力: public/thumbs/NNNN.jpg (縦 3:4、カードの絵の部分と同じ比)。作品を追加したら MOMENTS に時刻を足す。
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

/** 作品ごとの、見どころの音楽時刻 */
const MOMENTS = {
  '0001': 30, '0002': 150, '0003': 33.6, '0004': 60, '0005': 27.4,
  '0006': 60, '0007': 60.89, '0008': 86.3, '0009': 23.1, '0010': 13.4, '0011': 30, '0012': 8.1, '0013': 72.68,
  '0014': 46.95,
  '0015': 9.37,
};

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const [k, v] = a.replace(/^--/, '').split('=');
  return [k, v ?? 'true'];
}));
const targets = args.works ? args.works.split(',') : Object.keys(MOMENTS);
mkdirSync('public/thumbs', { recursive: true });

let server = null;
let base = args.url;
if (!base) {
  const port = 4318;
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

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  for (const id of targets) {
    if (!(id in MOMENTS)) throw new Error(`No thumbnail moment for ${id}`);
    const page = await browser.newPage({ viewport: { width: 480, height: 640 }, deviceScaleFactor: 1 });
    await page.goto(new URL(`./?id=${id}&preview=${MOMENTS[id]}&quality=2`, base).toString());
    await page.waitForFunction(() => document.documentElement.dataset.state === 'preview', null, { timeout: 60000 });
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `public/thumbs/${id}.jpg`, type: 'jpeg', quality: 78 });
    console.log(`wrote public/thumbs/${id}.jpg`);
    await page.close();
  }
} finally {
  await browser.close();
  server?.kill();
}
