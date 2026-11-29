/**
 * preflight.mjs 本身的測試。codex 與 agy 換成假的執行檔，照 2026-11-29 實測到的行為回應
 * （references/measurements.md）：agy 沒登入時印出登入網址、結束碼仍是 0；Codex 的模型清單在 models_cache.json。
 * 不連網、不花額度，CI 上也能跑。
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('./preflight.mjs', import.meta.url));
const SAMPLE = fileURLToPath(new URL('../assets/planted-bugs.ts', import.meta.url));
const dir = mkdtempSync(path.join(tmpdir(), 'relay-preflight-test-'));
after(() => rmSync(dir, { recursive: true, force: true }));

function exe(name, body) {
  const file = path.join(dir, name);
  writeFileSync(file, `#!/usr/bin/env node\n${body}\n`, { mode: 0o755 });
  return file;
}

// Fake codex: --version, login status, and exec writing FAKE_CODEX_REPLY to the -o file.
// FAKE_REJECT lists models answered with model_not_found ("default" = called without -m), as an
// older CLI does for a model only newer clients know. Every exec call is appended to FAKE_ARGS_LOG.
const CODEX = exe(
  'codex',
  `const fs = require('node:fs');
const a = process.argv.slice(2);
if (a[0] === '--version') { console.log('codex-cli 0.0.0-test'); process.exit(0); }
if (a[0] === 'login') { console.log(process.env.FAKE_LOGIN ?? 'Logged in using ChatGPT'); process.exit(0); }
if (a[0] === 'exec') {
  if (process.env.FAKE_ARGS_LOG) fs.appendFileSync(process.env.FAKE_ARGS_LOG, JSON.stringify(a) + '\\n');
  const model = a.includes('-m') ? a[a.indexOf('-m') + 1] : 'default';
  if ((process.env.FAKE_REJECT ?? '').split(',').includes(model)) {
    console.error('ERROR: {"type":"error","status":400,"error":{"message":"The model is not supported when using Codex with a ChatGPT account.","code":"model_not_found"}}');
    process.exit(1);
  }
  if (process.env.FAKE_CODEX_REPLY) fs.writeFileSync(a[a.indexOf('-o') + 1], process.env.FAKE_CODEX_REPLY);
  process.exit(0);
}
process.exit(2);`,
);

// Fake agy: --version, and -p printing FAKE_AGY_OUT with exit 0 whatever it says (as the real one does).
const AGY = exe(
  'agy',
  `const a = process.argv.slice(2);
if (a[0] === '--version') { console.log('1.5.20'); process.exit(0); }
if (a.includes('-p')) { process.stdout.write(process.env.FAKE_AGY_OUT ?? ''); process.exit(0); }
process.exit(2);`,
);

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const TOKEN = `${b64({ alg: 'none' })}.${b64({
  email: 'someone@example.com',
  'https://api.openai.com/auth': { chatgpt_plan_type: 'plus' },
})}.not-a-signature`;

function codexHome(name, configToml, clientVersion = '0.0.0') {
  const home = path.join(dir, name);
  mkdirSync(home, { recursive: true });
  writeFileSync(path.join(home, 'auth.json'), JSON.stringify({ auth_mode: 'chatgpt', tokens: { id_token: TOKEN } }));
  writeFileSync(path.join(home, 'config.toml'), configToml);
  writeFileSync(
    path.join(home, 'models_cache.json'),
    JSON.stringify({
      client_version: clientVersion,
      models: [
        { slug: 'gpt-a', visibility: 'list', priority: 2 },
        { slug: 'gpt-b', visibility: 'list', priority: 1 },
        { slug: 'gpt-hidden', visibility: 'hide', priority: 0 },
      ],
    }),
  );
  return home;
}

const GOOD_HOME = codexHome('good', 'model = "gpt-a"\n\n[features]\nskills = true\n');
const STALE_HOME = codexHome('stale', 'model = "gpt-old"\n\n[profiles.fast]\nmodel = "gpt-a"\n');
const TABLE_ONLY_HOME = codexHome('table-only', '[profiles.fast]\nmodel = "gpt-a"\n');
// The cache was last written by another, newer Codex on the machine (e.g. the desktop app's).
const OTHER_CLIENT_HOME = codexHome('other-client', 'model = "gpt-new"\n', '9.9.9');

const calls = (log) => readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const modelOf = (args) => (args.includes('-m') ? args[args.indexOf('-m') + 1] : 'default');
let logs = 0;
const newLog = () => path.join(dir, `codex-args-${++logs}.jsonl`);

function run(args, env = {}) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '', CODEX_BIN: CODEX, AGY_BIN: AGY, CODEX_HOME: GOOD_HOME, ...env },
  });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

const reply = (lines) => JSON.stringify({ findings: lines.map((line) => ({ line, severity: 'high', issue: 'x' })) });

describe('preflight.mjs', () => {
  it('both tools there, Codex signed in, model in the catalog: usable, and nothing secret is printed', () => {
    const r = run([]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /Logged in using ChatGPT/);
    assert.match(r.out, /方案：plus/);
    assert.match(r.out, /預設模型 gpt-a 在這支 Codex 的清單裡/);
    assert.match(r.out, /agy 1\.5\.20/);
    assert.match(r.out, /加 --live 確認/);
    assert.doesNotMatch(r.out, /someone@example\.com/);
    assert.ok(!r.out.includes(TOKEN.split('.')[1]), 'the token is never printed');
  });

  it('default model missing from the account catalog: names the -m to pass (by priority), still usable', () => {
    const r = run([], { CODEX_HOME: STALE_HOME });
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /gpt-old 不在這支 Codex 的清單裡/);
    assert.match(r.out, /加 -m gpt-b（可用：gpt-b、gpt-a）/);
    assert.doesNotMatch(r.out, /gpt-hidden/);
  });

  it('a model set only inside a table is not taken for the default', () => {
    const r = run([], { CODEX_HOME: TABLE_ONLY_HOME });
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /設定檔沒指定模型/);
  });

  it('a model list written by another Codex version is not taken as this CLI\'s', () => {
    const r = run([], { CODEX_HOME: OTHER_CLIENT_HOME });
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /模型清單是 Codex 9\.9\.9 抓的，這支是 0\.0\.0/);
    assert.match(r.out, /設定檔的預設模型：gpt-new/);
    assert.doesNotMatch(r.out, /在這支 Codex 的清單裡|不在這支 Codex 的清單裡/);
  });

  it('Codex not signed in: fails and says who signs in', () => {
    const r = run([], { FAKE_LOGIN: 'Not logged in' });
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /FAIL Codex 沒有登入/);
    assert.match(r.out, /codex login/);
  });

  it('a tool that is not installed is named, not skipped', () => {
    const r = run([], { CODEX_BIN: path.join(dir, 'no-codex'), AGY_BIN: path.join(dir, 'no-agy') });
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /找不到 .*no-codex/);
    assert.match(r.out, /找不到 .*no-agy/);
  });

  it('--live: agy asking for a sign-in fails even though it exits 0', () => {
    const r = run(['--live'], {
      FAKE_CODEX_REPLY: reply([9, 19]),
      FAKE_AGY_OUT:
        'Authentication required. Please visit the URL to log in:\n  https://accounts.google.com/o/oauth2/auth?x=1\n\n' +
        'Waiting for authentication (timeout 30s)...\nError: authentication timed out.\n',
    });
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /agy 沒有登入（它的結束碼是 0，不能只看結束碼）/);
  });

  it('--live: counts the planted bugs each side found; a known-bad default goes straight to the list', () => {
    const log = newLog();
    const r = run(['--live'], {
      CODEX_HOME: STALE_HOME,
      FAKE_ARGS_LOG: log,
      FAKE_CODEX_REPLY: reply([9, 19]),
      FAKE_AGY_OUT: `好的，以下是結果：\n\`\`\`json\n${reply([9, 12, 19])}\n\`\`\`\n`,
    });
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /Codex 回來了（\d+ 秒），預埋 3 個 bug 抓到 2 個：SQL 字串拼接、版號用字串比大小/);
    assert.match(r.out, /Codex 漏了：錯誤被吞掉回空陣列/);
    assert.match(r.out, /Gemini 回來了（\d+ 秒），預埋 3 個 bug 抓到 3 個/);
    const made = calls(log);
    assert.deepEqual(made.map(modelOf), ['gpt-b']);
    assert.ok(made[0].includes('read-only'), 'review runs read-only');
  });

  it('--live: default rejected by an older CLI → walks the list and names the -m that works', () => {
    const log = newLog();
    const r = run(['--live'], {
      CODEX_HOME: OTHER_CLIENT_HOME,
      FAKE_ARGS_LOG: log,
      FAKE_REJECT: 'default,gpt-b',
      FAKE_CODEX_REPLY: reply([9]),
      FAKE_AGY_OUT: reply([9]),
    });
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(calls(log).map(modelOf), ['default', 'gpt-b', 'gpt-a']);
    assert.match(r.out, /預設模型 gpt-new、gpt-b 被拒，-m gpt-a 可以：呼叫時都加 -m gpt-a/);
    assert.match(r.out, /這支 CLI 比寫設定檔的那個 Codex 舊/);
    assert.match(r.out, /Codex 回來了/);
  });

  it('--live: every model rejected → fails and says to update the CLI', () => {
    const r = run(['--live'], {
      CODEX_HOME: OTHER_CLIENT_HOME,
      FAKE_REJECT: 'default,gpt-a,gpt-b',
      FAKE_AGY_OUT: reply([9]),
    });
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /FAIL Codex 試過的模型都被拒（model_not_found）：預設模型 gpt-new、gpt-b、gpt-a/);
    assert.match(r.out, /更新 codex CLI/);
  });

  it('--live: no reply, a reply that is not the agreed JSON, or one that finds nothing, each fail', () => {
    const none = run(['--live'], { FAKE_AGY_OUT: reply([9]) });
    assert.equal(none.code, 1, none.out);
    assert.match(none.out, /FAIL Codex 沒有回覆/);

    const prose = run(['--live'], { FAKE_CODEX_REPLY: reply([9]), FAKE_AGY_OUT: 'I cannot help with that.' });
    assert.equal(prose.code, 1, prose.out);
    assert.match(prose.out, /FAIL Gemini 回了，但不是約定的 JSON/);

    const blind = run(['--live'], { FAKE_CODEX_REPLY: reply([2]), FAKE_AGY_OUT: reply([9]) });
    assert.equal(blind.code, 1, blind.out);
    assert.match(blind.out, /FAIL Codex 回了（\d+ 秒），但一個預埋的 bug 都沒抓到/);
  });

  it('the sample still has its three bugs on the lines the checker scores', () => {
    const lines = readFileSync(SAMPLE, 'utf8').split('\n');
    assert.match(lines[8], /owner_email = '\$\{ownerEmail\}'/, 'line 9: SQL built by string');
    assert.match(lines[11], /catch \{/, 'line 12: catch');
    assert.match(lines[12], /return \[\];/, 'line 13: swallowed into []');
    assert.match(lines[18], /return a > b;/, 'line 19: versions compared as strings');
  });
});
