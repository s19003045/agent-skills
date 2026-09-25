#!/usr/bin/env node
/**
 * 檢查自架 Plane 的 compose 設定有沒有踩到已知的坑。只印規則名稱與結果，
 * 從不印出任何設定值（docker compose config 的輸出含所有展開後的機密）。
 *
 *   node check-compose.mjs <plane 目錄> [--env plane.env] [--override compose.override.yml ...]
 *
 * 預設：目錄裡的 docker-compose.yml；有 compose.override.yml 就一起讀；
 * env 檔依序找 plane.env、variables.env。需要 docker compose v2（不需要 daemon）。
 * 全部通過回 0，有任何一條失敗回 1。
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const dir = path.resolve(args.find((a) => !a.startsWith('--')) ?? '.');
const opt = (name) => {
  const out = [];
  args.forEach((a, i) => {
    if (a === name && args[i + 1]) out.push(path.resolve(dir, args[i + 1]));
  });
  return out;
};

const compose = path.join(dir, 'docker-compose.yml');
if (!existsSync(compose)) {
  console.error(`找不到 ${compose}`);
  process.exit(2);
}
const overrides = opt('--override');
if (overrides.length === 0 && existsSync(path.join(dir, 'compose.override.yml'))) {
  overrides.push(path.join(dir, 'compose.override.yml'));
}
const env =
  opt('--env')[0] ??
  ['plane.env', 'variables.env'].map((f) => path.join(dir, f)).find((f) => existsSync(f));

const cmd = ['compose', '--project-directory', dir, '-f', compose];
for (const o of overrides) cmd.push('-f', o);
if (env) cmd.push('--env-file', env);
cmd.push('config', '--format', 'json');

let config;
try {
  // stdout 只進記憶體，不印出。
  const out = execFileSync('docker', cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  config = JSON.parse(out);
} catch (err) {
  const msg = String(err.stderr ?? err.message).split('\n')[0];
  console.error(`docker compose 讀不了這份設定：${msg}`);
  process.exit(2);
}

const services = config.services ?? {};
const envOf = (name) => services[name]?.environment ?? {};
const results = [];
const rule = (id, title, ok, fix) => results.push({ id, title, ok, fix });

// 1. minio/minio 已從 Docker Hub 移除
const minioImage = services['plane-minio']?.image ?? '';
rule(
  'minio-image',
  'MinIO 映像拉得到（不是已下架的 minio/minio）',
  !/^(docker\.io\/)?minio\/minio(:|$)/.test(minioImage),
  '在 override 把 plane-minio 的 image 換成社群維護的版本（見 assets/compose.override.yml）',
);

// 2. proxy 只綁本機
const ports = services.proxy?.ports ?? [];
const exposed = ports.filter((p) => !['127.0.0.1', '::1', 'localhost'].includes(p.host_ip ?? ''));
rule(
  'proxy-loopback',
  'Plane 的 proxy 只綁 127.0.0.1（docker 公開的埠會繞過主機防火牆）',
  ports.length > 0 && exposed.length === 0,
  'override 用 `ports: !override` 改成 "127.0.0.1:<埠>:80"；沒有 !override 會變成附加而不是取代',
);

// 3. 後端等 MinIO
const waits = (name) => Object.keys(services[name]?.depends_on ?? {}).includes('plane-minio');
rule(
  'api-waits-minio',
  'api 與 worker 會等 plane-minio 啟動',
  waits('api') && waits('worker'),
  'override 幫 api、worker 加 depends_on: [plane-minio]',
);

// 4. 金鑰不是範本值
const PLACEHOLDER = /^(|change-this-key-on-deployment)$/;
const apiEnv = envOf('api');
rule(
  'secret-keys',
  'SECRET_KEY 與 LIVE_SERVER_SECRET_KEY 不是空的或範本值',
  !PLACEHOLDER.test(apiEnv.SECRET_KEY ?? '') && !PLACEHOLDER.test(envOf('live').LIVE_SERVER_SECRET_KEY ?? ''),
  '用 openssl rand -hex 32 產生，寫進 env 檔',
);

// 5. 改了資料庫／佇列密碼，連線字串也要跟著改
const urlPassword = (url) => {
  try {
    return decodeURIComponent(new URL(url).password);
  } catch {
    return null;
  }
};
rule(
  'db-url-matches',
  'DATABASE_URL 裡的密碼等於 POSTGRES_PASSWORD',
  urlPassword(apiEnv.DATABASE_URL ?? '') === (envOf('plane-db').POSTGRES_PASSWORD ?? ''),
  '改 POSTGRES_PASSWORD 時要一起設 DATABASE_URL（範本的預設值寫死 plane:plane）',
);
rule(
  'amqp-url-matches',
  'AMQP_URL 裡的密碼等於 RabbitMQ 的密碼',
  urlPassword(apiEnv.AMQP_URL ?? '') === (envOf('plane-mq').RABBITMQ_DEFAULT_PASS ?? ''),
  '改 RABBITMQ_PASSWORD 時要一起設 AMQP_URL',
);

// 6. 物件儲存不是範本帳密
rule(
  'minio-credentials',
  'MinIO 的帳密不是範本的 access-key／secret-key',
  apiEnv.AWS_ACCESS_KEY_ID !== 'access-key' && apiEnv.AWS_SECRET_ACCESS_KEY !== 'secret-key',
  '在 env 檔設 AWS_ACCESS_KEY_ID、AWS_SECRET_ACCESS_KEY',
);

// 7. 網址與 CORS 對得上
const web = apiEnv.WEB_URL ?? '';
rule(
  'web-url',
  'WEB_URL 是對外的 https 網址，CORS_ALLOWED_ORIGINS 包含它',
  web.startsWith('https://') && (apiEnv.CORS_ALLOWED_ORIGINS ?? '').split(',').includes(web),
  '設 WEB_URL=https://<網域>、CORS_ALLOWED_ORIGINS=https://<網域>',
);

for (const r of results) {
  console.log(`${r.ok ? '✓' : '✗'} ${r.id}：${r.title}${r.ok ? '' : `\n    → ${r.fix}`}`);
}
const failed = results.filter((r) => !r.ok).length;
console.log(failed ? `\n${failed} 項沒通過。` : '\n全部通過。');
process.exit(failed ? 1 : 0);
