/**
 * check-compose.mjs 與 check-live.mjs 的測試。
 *
 * compose 的部分用 Plane v1.4.2 的官方檔案（assets/plane-v1.4.2/）加上本 skill 的
 * assets/compose.override.yml，由真的 `docker compose config` 解析——所以
 * `!override` 取代與附加的差別也是真的 compose 行為。沒有 docker compose 時略過並說明。
 * check-live 接的是本機的假 Plane（只回 /api/instances/）。
 *
 *   node --test scripts/selfhost.test.mjs
 */
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASSETS = path.join(HERE, '..', 'assets');
const CHECK = path.join(HERE, 'check-compose.mjs');
const LIVE = path.join(HERE, 'check-live.mjs');
const work = mkdtempSync(path.join(tmpdir(), 'plane-selfhost-'));
after(() => rmSync(work, { recursive: true, force: true }));

const hasCompose = (() => {
  try {
    execFileSync('docker', ['compose', 'version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

// 容易辨認的假機密：用來確認檢查結果裡從不出現設定值。
const SECRETS = {
  SECRET_KEY: 'sk-test-7f3a9c',
  LIVE_SERVER_SECRET_KEY: 'live-test-51be20',
  POSTGRES_PASSWORD: 'dbpass-test-c0ffee',
  RABBITMQ_PASSWORD: 'mqpass-test-beef42',
  AWS_ACCESS_KEY_ID: 'minio-user-test',
  AWS_SECRET_ACCESS_KEY: 'minio-pass-test-a1b2',
};

let n = 0;
function planeDir({ override = true, env = {} } = {}) {
  const dir = path.join(work, `plane-${++n}`);
  cpSync(path.join(ASSETS, 'plane-v1.4.2'), dir, { recursive: true });
  if (override === true) cpSync(path.join(ASSETS, 'compose.override.yml'), path.join(dir, 'compose.override.yml'));
  else if (typeof override === 'string') writeFileSync(path.join(dir, 'compose.override.yml'), override);
  let text = readFileSync(path.join(dir, 'variables.env'), 'utf8');
  for (const [k, v] of Object.entries(env)) {
    text = new RegExp(`^${k}=`, 'm').test(text)
      ? text.replace(new RegExp(`^${k}=.*$`, 'm'), `${k}=${v}`)
      : `${text}\n${k}=${v}\n`;
  }
  writeFileSync(path.join(dir, 'plane.env'), text);
  return dir;
}

const goodEnv = {
  ...SECRETS,
  APP_DOMAIN: 'plane.example.org',
  WEB_URL: 'https://plane.example.org',
  CORS_ALLOWED_ORIGINS: 'https://plane.example.org',
  DATABASE_URL: `postgresql://plane:${SECRETS.POSTGRES_PASSWORD}@plane-db/plane`,
  AMQP_URL: `amqp://plane:${SECRETS.RABBITMQ_PASSWORD}@plane-mq:5672/plane`,
};

function check(dir) {
  const r = spawnSync(process.execPath, [CHECK, dir], { encoding: 'utf8' });
  return { code: r.status, out: r.stdout + r.stderr };
}
const failedRules = (out) => [...out.matchAll(/^✗ ([\w-]+)/gm)].map((m) => m[1]);

describe('check-compose', { skip: hasCompose ? false : '這台機器沒有 docker compose v2' }, () => {
  it('官方原檔：六個已知的坑都抓得到', () => {
    const { code, out } = check(planeDir({ override: false }));
    assert.equal(code, 1);
    assert.deepEqual(failedRules(out), [
      'minio-image',
      'proxy-loopback',
      'api-waits-minio',
      'secret-keys',
      'minio-credentials',
      'web-url',
    ]);
  });

  it('官方原檔 + 本 skill 的 override + 設好的 env：全部通過，而且不印出任何機密', () => {
    const { code, out } = check(planeDir({ env: goodEnv }));
    assert.equal(code, 0, out);
    for (const value of Object.values(SECRETS)) {
      assert.ok(!out.includes(value), `輸出裡出現了機密值 ${value}`);
    }
  });

  it('只改資料庫與佇列密碼、沒改連線字串：抓得到（範本的預設連線字串寫死 plane:plane）', () => {
    const { DATABASE_URL, AMQP_URL, ...rest } = goodEnv;
    const { code, out } = check(planeDir({ env: rest }));
    assert.equal(code, 1);
    assert.deepEqual(failedRules(out), ['db-url-matches', 'amqp-url-matches']);
  });

  it('override 的 ports 沒寫 !override：compose 會附加而不是取代，0.0.0.0 的綁定還在', () => {
    const appended = readFileSync(path.join(ASSETS, 'compose.override.yml'), 'utf8').replace(
      'ports: !override',
      'ports:',
    );
    const { out } = check(planeDir({ override: appended, env: goodEnv }));
    assert.deepEqual(failedRules(out), ['proxy-loopback']);
  });
});

describe('check-live', () => {
  async function fakePlane(body) {
    const server = createServer((req, res) => {
      if (req.url !== '/api/instances/') {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    return { url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
  }
  // execFile, not spawnSync: a blocking call would stop the fake server from answering.
  const live = async (body) => {
    const p = await fakePlane(body);
    const r = await new Promise((resolve) =>
      execFile(process.execPath, [LIVE, p.url], (err, stdout) =>
        resolve({ code: err ? err.code : 0, out: stdout }),
      ),
    );
    p.close();
    return r;
  };

  it('剛裝好：沒有管理員、開放註冊 → 1', async () => {
    const r = await live({ instance: { is_setup_done: false }, config: { enable_signup: true } });
    assert.equal(r.code, 1);
    assert.match(r.out, /第一個人會成為整台 Plane 的管理員/);
  });

  it('設定完成、已關註冊 → 0', async () => {
    const r = await live({ instance: { is_setup_done: true }, config: { enable_signup: false } });
    assert.equal(r.code, 0);
  });

  it('回應格式看不懂 → 2，不假裝沒事', async () => {
    const r = await live({ something: 'else' });
    assert.equal(r.code, 2);
  });
});
