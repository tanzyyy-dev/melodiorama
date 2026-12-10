# Melodiorama

**Music in motion.**

Melodiorama は、美しい音楽と、それを奏でる独創的な機械仕掛けの演奏装置を鑑賞する Web アート作品です。
音楽プレイヤーでもゲームでもなく、音と映像が一体になった「動く彫刻」を、ブラウザだけで楽しめます。

- 公開 URL: https://tanzyyy-dev.github.io/melodiorama/
- 作品 0001 固定: https://tanzyyy-dev.github.io/melodiorama/?id=0001
- 作品 0002 固定: https://tanzyyy-dev.github.io/melodiorama/?id=0002
- 作品 0003 固定: https://tanzyyy-dev.github.io/melodiorama/?id=0003

## 収録作品

| ID | 作品 | 楽曲 |
| --- | --- | --- |
| 0001 | **Spiral Carillon**（螺旋のカリヨン） | J. S. バッハ《平均律クラヴィーア曲集 第1巻》前奏曲 第1番 ハ長調 BWV 846 |
| 0002 | **Lantern Lake**（灯籠の湖） | E. サティ《3 つのジムノペディ》より 第1番 |
| 0003 | **Candle Pyramid**（ろうそくのピラミッド） | F. X. グルーバー《きよしこの夜》（1818 年の初演の形） |

**Spiral Carillon** — 46 本の調律された金属バーを、半音ごとに 7.5° ずつ回しながら一周の螺旋に積み上げた、ガラスケースの中の自動演奏装置。
バーの長さが音高を決めます（両端自由の棒の振動数は長さの 2 乗に反比例するので、低い音ほど長いバー）。
すべての音は、バーの真上のガラス管から放されて重力で落ちる鉄球が、バーの端を打って鳴らします。
約 220 個の鉄球は閉じた循環をします。打ったあとはガラスケースで跳ね返ってフェルト張りの漏斗に落ち、中心へ転がって溜めの穴へ。
中央のコイル式リフト（ゼンマイで回る、球を持ち上げる唯一の部品）が 1 個ずつ頂上へ運び、球は樋から分配の輪へ転がります。
輪は全部の管の口の上を通り、弾倉に空きのある管の口だけ蓋が開いて球を受け入れます。どこにも入らなかった球は溢れ管から漏斗へ戻ります。
巻き鍵は最初に 2 回転巻かれ、演奏のあいだ、ゼンマイがほどけるのに合わせてゆっくり戻っていきます。
光は頂上のランプと部屋の照明だけで、部品が自ら光ることはありません。

**Lantern Lake** — 月夜の静かな湖が楽器になる、法則のない幻想空間の作品（[設計メモ](src/works/0002-lantern-lake/DESIGN.md)）。
低音は、月から湖の中心へ降りる光の柱の中を降りてくる光の雫。湖面に触れた瞬間に鳴り、波紋が広がります。
和音は、その波紋が届いた瞬間に灯る蓮の灯籠。18 個の灯籠が低い音から順に輪になって浮かんでいます。
旋律は、月から降りてきた光の精が、湖の上に螺旋状に浮かぶ星の鈴に触れて鳴らします。鈴の螺旋をたどると音階になり、光の精の軌跡が旋律線を空中に描きます。
響き終えた灯籠の灯は空へ昇って星になり、曲が終わるころには、和音の音の数だけの新しい星が月のまわりに残ります。

**Candle Pyramid** — クリスマスピラミッド（ろうそくの上昇気流で羽根車が回る木の飾り）に円盤式オルゴールを組み込み、二重のガラス球（スノードーム）で覆った物理的な装置（[設計メモ](src/works/0003-candle-pyramid/DESIGN.md)）。
8 本のろうそくに火が灯ると、温まった空気が最上部の羽根車をゆっくり回し始め、同じ軸の真鍮の円盤も回ります。
円盤に植えた 277 本のピンが、静止した鋼の櫛歯（25 本）を弾いて鳴らします。歯の長さが音高を決めます（片持ち梁の振動数は長さの 2 乗に反比例するので、低い音ほど長い歯）。
円盤 1 周がちょうど 1 節。縁の止めピンが 1 周に 1 回、星形の止め車を 1 段送り、そのカムが 1 節目の前に櫛を下ろし、3 節目のあとに持ち上げて演奏を終えます。
同じ止め車のカムが、2 節目の頭で中央の柱（下段）の、3 節目の頭で上段の摩擦クラッチをつなぎます。梁に吊った歯車箱が、下段を主軸の 3 倍の速さで、上段を 3.6 倍の速さで逆向きに回します。
ガラス球の 2 枚のガラスのあいだには液体と雪片が入っていて、円盤の縁の歯車で回るポンプが、底に積もった雪片を揚げ管で吹き上げます。雪片は液体の中をゆっくり沈み、底の溝を滑って吸い込み口に戻ります。
演奏が終わると段は止まり、雪は底に沈みます。ろうそくは灯ったまま、羽根車は回り続けます。

## 鑑賞のしかた

- 画面のどこかをタップ（クリック / Enter）すると演奏が始まります（0001 はゼンマイが巻かれ、0002 は月の光が湖に降りてき、0003 はろうそくに火が灯ります）。
- 演奏中にタップ / クリック / Space / K で一時停止・再開、Esc で一時停止、M で消音を切り替えます。
- 終わったあとにタップすると、もう一度最初から演奏します。
- URL の `?id=0001`（`?id=0002`、`?id=0003`）を保存すれば、いつでも同じ作品を鑑賞できます（ID なしでアクセスすると登録作品からランダムに選ばれ、URL に ID が書き込まれます）。
- OS の「視差効果を減らす / 動きを減らす」設定を有効にすると、カメラが固定されます（装置の演奏そのものは変わりません）。

## 技術スタック

| 用途 | 採用技術 |
| --- | --- |
| 言語・ビルド | TypeScript 6 / Vite 8 |
| 3D 描画 | Three.js r187（WebGL2、ポストエフェクトに UnrealBloom） |
| 音響 | Web Audio API（音色は加算合成で事前生成、残響は手続き的に生成したインパルス応答） |
| テスト | Vitest（単体テスト）/ Playwright（ブラウザ検証・音質検証スクリプト） |
| 静的解析 | TypeScript strict / ESLint（typescript-eslint） |
| 公開 | GitHub Actions → GitHub Pages |

外部 API・サーバー・データベース・外部アセット（画像・音源・フォント）は一切使用しません。すべて静的ファイルで動作します。
選定理由は [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) を参照してください。

## ローカル開発

Node.js 22.12 以上（CI は 24）が必要です。

```sh
npm ci
npm run dev        # http://localhost:5173/melodiorama/
```

開発・検証用の URL パラメータ（一般の鑑賞者には案内しません）:

| パラメータ | 内容 |
| --- | --- |
| `preview=<秒>` | 音を鳴らさず、指定した音楽時刻の静止画を描く（構図確認用） |
| `from=<秒>` | 最初の再生をその音楽時刻から始める（終盤の確認用） |
| `quality=0\|1\|2` | 描画品質を固定する（0: 低、1: 中、2: 高） |

## ビルドとテスト

```sh
npm run typecheck  # 型チェック
npm run lint       # ESLint
npm test           # 単体テスト (Vitest)
npm run build      # 型チェック + 本番ビルド (dist/)
npm run preview    # ビルド結果をサブパス /melodiorama/ で確認
npm run check      # 上記をまとめて実行

# ブラウザでの動作確認 (要: npx playwright install chromium webkit)
npm run build && npm run test:e2e
npm run test:e2e -- --browser=webkit

# 音質検証: 全曲を書き出してピーク・クリッピング・音量推移を表示 (npm run dev を起動した状態で)
node scripts/render-audio.mjs http://localhost:5173/melodiorama/ out.wav 0002   # 末尾は作品 ID (既定 0001)
```

## デプロイ

`main` ブランチへ push すると、GitHub Actions（[.github/workflows/deploy.yml](.github/workflows/deploy.yml)）が
型チェック・Lint・単体テスト・ビルドを行い、成功した場合のみ GitHub Pages へ公開します。
リポジトリの Settings → Pages → Source は「GitHub Actions」に設定しておく必要があります。

## ディレクトリ構成

```
index.html                  画面の骨格 (開始案内・キャプション・終了表示)
public/                     そのまま配信するファイル (第三者ライセンス表記)
src/
  main.ts                   起動: URL から作品を選び App を作る
  styles.css                UI の見た目 (控えめな文字だけ)
  app/
    app.ts                  ライフサイクル (開始・一時停止・復帰・終了・再生し直し・描画ループ)
    selectWork.ts           作品 ID の解釈とランダム選択
  core/                     作品をまたいで使う共通処理
    work.ts                 作品とアプリの間の約束事 (WorkModule / WorkInstance)
    math.ts                 補間・再現可能な乱数・積分表
    timeline/               音符の型、テンポマップ
    audio/                  AudioEngine (出力系統)、Transport (先行予約と音楽時計)、残響
    render/                 Stage (WebGL・ブルーム・品質)、品質推定、画面比に応じた構図計算
    motion/                 放物線の逆算など、発音時刻に合わせる動きの部品
  works/
    registry.ts             公開作品の一覧 (ID → 遅延読み込み)
    0001-spiral-carillon/   作品 0001 (楽譜・音色・振り付け・装置・カメラ)
    0002-lantern-lake/      作品 0002 (幻想空間。設計メモ DESIGN.md)
    0003-candle-pyramid/    作品 0003 (物理的な装置。設計メモ DESIGN.md)
tests/                      単体テスト
scripts/                    ブラウザ検証 (e2e.mjs)・音質検証 (render-audio.mjs)
docs/                       設計・制作ルール・権利情報
```

## ドキュメント

- [AGENTS.md](AGENTS.md) — このリポジトリで作業する人・エージェントのための共通ルール
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — システム構成と同期方式
- [docs/WORK_CREATION_GUIDE.md](docs/WORK_CREATION_GUIDE.md) — 新しい作品の作り方
- [docs/DESIGN_GUIDELINES.md](docs/DESIGN_GUIDELINES.md) — 鑑賞体験とデザインの基準
- [docs/ASSET_LICENSES.md](docs/ASSET_LICENSES.md) — 楽曲・素材の出典と権利確認

## ライセンス

楽曲はいずれもパブリックドメインです（詳細は [docs/ASSET_LICENSES.md](docs/ASSET_LICENSES.md)）。
同梱している第三者ソフトウェアのライセンスは [public/THIRD_PARTY_LICENSES.txt](public/THIRD_PARTY_LICENSES.txt) にあります。
本リポジトリのソースコードは [MIT License](LICENSE) で公開しています。
