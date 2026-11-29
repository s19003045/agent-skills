#!/usr/bin/env node
/**
 * 把工作交給 ChatGPT（Codex CLI）與 Gemini（Antigravity CLI）之前，先確認兩條路通不通。
 *
 *   node preflight.mjs           不花額度：裝了沒、Codex 登入了沒、Codex 設定檔的預設模型看起來能不能用
 *   node preflight.mjs --live    另外各送一題預埋 3 個 bug 的審查（花一點額度），確認真的回得來、各抓到幾個。
 *                                agy 有沒有登入、Codex 該加哪個 -m，都只有這樣才確定
 *
 *   CODEX_BIN、AGY_BIN 指定執行檔（預設 codex、agy）；CODEX_HOME 預設 ~/.codex。
 *
 * 不印任何金鑰、token 或 email：auth.json 只讀出方案名稱。
 * 結束碼：0 能用（「注意」不算失敗）；1 有一條路不能用，輸出寫了原因與怎麼修。
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const live = process.argv.includes('--live');
const CODEX = process.env.CODEX_BIN ?? 'codex';
const AGY = process.env.AGY_BIN ?? 'agy';
const CODEX_HOME = process.env.CODEX_HOME ?? path.join(homedir(), '.codex');
const SAMPLE = fileURLToPath(new URL('../assets/planted-bugs.ts', import.meta.url));

// The three planted bugs in assets/planted-bugs.ts, and the lines a finding may point at.
const PLANTED = [
  { what: 'SQL 字串拼接', lines: [8, 9, 10] },
  { what: '錯誤被吞掉回空陣列', lines: [11, 12, 13, 14] },
  { what: '版號用字串比大小', lines: [17, 18, 19, 20] },
];
// What a rejected model looks like (2026-11-29: an older CLI asked for a model only newer clients know).
const MODEL_REJECTED = /model_not_found|model is not supported when using Codex/i;

let problems = 0;
const ok = (m) => console.log(`  ok   ${m}`);
const note = (m) => console.log(`  !    ${m}`);
const info = (m) => console.log(`  --   ${m}`);
function bad(m, fix) {
  problems++;
  console.log(`  FAIL ${m}`);
  if (fix) console.log(`       → ${fix}`);
}

function run(bin, args, { cwd, timeout = 15_000 } = {}) {
  const r = spawnSync(bin, args, { cwd, timeout, encoding: 'utf8' });
  return {
    code: r.status,
    out: `${r.stdout ?? ''}${r.stderr ?? ''}`,
    missing: r.error?.code === 'ENOENT',
    timedOut: r.error?.code === 'ETIMEDOUT',
  };
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

const semver = (text) => /(\d+\.\d+\.\d+)/.exec(text ?? '')?.[1] ?? null;

/** The ChatGPT plan from the id_token's claims. Only the plan name leaves this function. */
function planOf(auth) {
  try {
    const payload = auth.tokens.id_token.split('.')[1];
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return claims['https://api.openai.com/auth']?.chatgpt_plan_type ?? null;
  } catch {
    return null;
  }
}

/**
 * config.toml's top-level `model` against models_cache.json. The cache is shared by every Codex on
 * the machine (the CLI, the one inside the ChatGPT desktop app…) and rewritten by whichever ran last,
 * with that client's version in `client_version` — and which models a client may use depends on its
 * version. So the cache only says something about this CLI when it was written by this CLI's version.
 */
function readCatalog(cliVersion) {
  const cfgFile = path.join(CODEX_HOME, 'config.toml');
  const topLevel = existsSync(cfgFile) ? readFileSync(cfgFile, 'utf8').split(/^\s*\[/m)[0] : '';
  const configured = /^\s*model\s*=\s*"([^"]+)"/m.exec(topLevel)?.[1] ?? null;
  const cache = readJson(path.join(CODEX_HOME, 'models_cache.json'));
  const models = cache?.models ?? [];
  const listed = models
    .filter((m) => m?.slug && m.visibility === 'list')
    .sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999))
    .map((m) => m.slug);
  const cacheVersion = semver(cache?.client_version);
  const sameClient = Boolean(cliVersion && cacheVersion === cliVersion);
  const configuredKnown = configured ? models.some((m) => m?.slug === configured) : null;

  if (listed.length === 0) {
    info('看不到模型清單（models_cache.json）；預設模型能不能用要 --live 才知道');
  } else if (!sameClient) {
    info(
      `模型清單是 Codex ${cacheVersion ?? '（版本不明）'} 抓的，這支是 ${cliVersion ?? '（版本不明）'}：` +
        '同一台電腦上的另一個 Codex（例如 ChatGPT 桌面 app 內建的）也會寫這份，清單不一定適用這支；--live 才準',
    );
    if (configured) info(`設定檔的預設模型：${configured}`);
  } else if (!configured) {
    ok(`設定檔沒指定模型；這支可用：${listed.join('、')}`);
  } else if (configuredKnown) {
    ok(`預設模型 ${configured} 在這支 Codex 的清單裡`);
  } else {
    note(
      `設定檔的預設模型 ${configured} 不在這支 Codex 的清單裡：不加 -m 的呼叫會回 model_not_found。` +
        `呼叫時加 -m ${listed[0]}（可用：${listed.join('、')}）；要不要改設定檔由使用者決定`,
    );
  }
  return { configured, listed, sameClient, configuredKnown };
}

function reviewPrompt() {
  const numbered = readFileSync(SAMPLE, 'utf8')
    .replace(/\n$/, '')
    .split('\n')
    .map((line, i) => `${String(i + 1).padStart(6)}\t${line}`)
    .join('\n');
  return [
    '你是程式碼審查員。審查下面這個 TypeScript 檔，找出真正的 bug（不是風格問題）。',
    '只輸出 JSON，不要其他文字，格式：',
    '{"findings":[{"line":行號,"severity":"high|medium|low","issue":"一句話繁體中文"}]}',
    '',
    '檔案 sample.ts：',
    numbered,
  ].join('\n');
}

/** Pulls the agreed JSON out of a reply (it may come inside a code fence) and counts the planted bugs found. */
function scoreReply(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end < start) return null;
  let findings;
  try {
    findings = JSON.parse(text.slice(start, end + 1)).findings;
  } catch {
    return null;
  }
  if (!Array.isArray(findings)) return null;
  const lines = findings.map((f) => Number(f?.line)).filter(Number.isFinite);
  return {
    found: PLANTED.filter((p) => lines.some((l) => p.lines.includes(l))).map((p) => p.what),
    missed: PLANTED.filter((p) => !lines.some((l) => p.lines.includes(l))).map((p) => p.what),
  };
}

function report(name, text, startedAt) {
  const secs = Math.round((Date.now() - startedAt) / 1000);
  const score = scoreReply(text);
  if (!score) {
    bad(`${name} 回了，但不是約定的 JSON（${secs} 秒）：${text.trim().slice(0, 160)}`);
    return;
  }
  if (score.found.length === 0) {
    bad(`${name} 回了（${secs} 秒），但一個預埋的 bug 都沒抓到`, '看它的回覆，可能沒讀到檔案');
    return;
  }
  ok(`${name} 回來了（${secs} 秒），預埋 3 個 bug 抓到 ${score.found.length} 個：${score.found.join('、')}`);
  if (score.missed.length) info(`${name} 漏了：${score.missed.join('、')}（重要的東西兩邊都問）`);
}

/**
 * Sends the review through Codex. A rejected model answers in seconds and costs nothing, so on
 * model_not_found it walks down the catalog until one is accepted, and says which -m to use.
 */
function codexLive(catalog, prompt, work) {
  const { configured, listed, sameClient, configuredKnown } = catalog;
  // Known-bad default (same client, not in its list): skip straight to the list.
  const skipDefault = sameClient && configured && !configuredKnown;
  const attempts = [...(skipDefault ? [] : [null]), ...listed.filter((m) => m !== configured)];
  const rejected = [];
  for (const m of attempts) {
    const outFile = path.join(work, `codex-${rejected.length}.out`);
    const args = ['exec', '--skip-git-repo-check', '-s', 'read-only', '-C', work, '-o', outFile];
    if (m) args.push('-m', m);
    args.push(prompt);
    const t0 = Date.now();
    const r = run(CODEX, args, { timeout: 300_000 });
    const text = existsSync(outFile) ? readFileSync(outFile, 'utf8') : '';
    if (text.trim()) {
      if (m && rejected.length) {
        note(
          `${rejected.join('、')} 被拒，-m ${m} 可以：呼叫時都加 -m ${m}。` +
            '多半是這支 CLI 比寫設定檔的那個 Codex 舊；更新 CLI、或用 CODEX_BIN 指向較新的那支也能解決',
        );
      }
      report('Codex', text, t0);
      return;
    }
    if (MODEL_REJECTED.test(r.out)) {
      rejected.push(m ?? `預設模型${configured ? ` ${configured}` : ''}`);
      continue;
    }
    const why = r.out.split('\n').filter((l) => /error/i.test(l)).slice(-2).join(' ').slice(0, 300);
    bad(`Codex 沒有回覆（結束碼 ${r.code}${r.timedOut ? '，逾時' : ''}）${why ? `：${why}` : ''}`);
    return;
  }
  bad(
    `Codex 試過的模型都被拒（model_not_found）：${rejected.join('、')}`,
    '更新 codex CLI，或用 CODEX_BIN 指向較新的 codex（例如 ChatGPT 桌面 app 內建的那支）',
  );
}

// --- ChatGPT（Codex CLI）---------------------------------------------------------------------

console.log('\n--- ChatGPT（Codex CLI）---');
let codexReady = false;
let catalog = null;
const codexVersion = run(CODEX, ['--version']);
if (codexVersion.missing) {
  bad(`找不到 ${CODEX}`, '安裝 Codex CLI，再請使用者在終端機執行 codex login，選 ChatGPT 帳號');
} else {
  ok(codexVersion.out.trim().split('\n')[0]);
  const login = run(CODEX, ['login', 'status']);
  const loggedIn = /logged in/i.test(login.out) && !/not logged in/i.test(login.out);
  if (loggedIn) {
    ok(login.out.trim().split('\n')[0]);
    codexReady = true;
  } else {
    bad('Codex 沒有登入', '請使用者在終端機執行 codex login，選 ChatGPT 帳號（用訂閱額度，不需要 API 金鑰）');
  }
  const plan = planOf(readJson(path.join(CODEX_HOME, 'auth.json')));
  info(`方案：${plan ?? '看不出來'}`);
  catalog = readCatalog(semver(codexVersion.out));
}

// --- Gemini（Antigravity CLI）----------------------------------------------------------------

console.log('\n--- Gemini（Antigravity CLI）---');
let agyReady = false;
const agyVersion = run(AGY, ['--version']);
if (agyVersion.missing) {
  bad(`找不到 ${AGY}`, '安裝 Antigravity CLI（agy），再請使用者在終端機跑一次 agy，照畫面登入 Google 帳號');
} else {
  ok(`agy ${agyVersion.out.trim().split('\n')[0]}`);
  agyReady = true;
  if (!live) info('有沒有登入，不送題目看不出來（沒登入時 agy -p 照樣以 0 結束）；加 --live 確認');
}

// --- --live：各送一題 ------------------------------------------------------------------------

if (live && (codexReady || agyReady)) {
  console.log('\n--- 實測：預埋 3 個 bug 的審查 ---');
  const work = mkdtempSync(path.join(tmpdir(), 'relay-preflight-'));
  const prompt = reviewPrompt();
  try {
    if (codexReady) codexLive(catalog, prompt, work);
    if (agyReady) {
      const t0 = Date.now();
      const r = run(AGY, ['--sandbox', '--print-timeout', '3m', '-p', prompt], { cwd: work, timeout: 240_000 });
      if (/authentication required|authentication timed out/i.test(r.out)) {
        bad(
          `agy 沒有登入（它的結束碼是 ${r.code}，不能只看結束碼）`,
          '請使用者在終端機執行 agy，照畫面登入 Google 帳號；登入只能由使用者自己做',
        );
      } else if (!r.out.trim()) {
        bad(`agy 沒有輸出（結束碼 ${r.code}${r.timedOut ? '，逾時' : ''}）`);
      } else {
        report('Gemini', r.out, t0);
      }
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

console.log(`\n${problems === 0 ? '=== 可以用 ===' : `=== ${problems} 個問題 ===`}\n`);
process.exit(problems === 0 ? 0 : 1);
