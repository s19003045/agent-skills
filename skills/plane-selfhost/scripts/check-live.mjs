#!/usr/bin/env node
/**
 * 檢查一台正在跑的 Plane：是否已經有人完成初次設定、是否還開放任何人註冊。
 * Plane 的初次設定頁（/god-mode/）是「先到先得」：第一個打開的人成為整台的管理員。
 *
 *   node check-live.mjs <Plane 的網址，例如 http://127.0.0.1:18080>
 *
 * 讀的是公開、不需登入的 GET /api/instances/。
 * 回 0：已設定、已關閉公開註冊。回 1：有風險。回 2：連不上或回應看不懂。
 */
const base = (process.argv[2] ?? '').replace(/\/+$/, '');
if (!base) {
  console.error('用法：node check-live.mjs <Plane 網址>');
  process.exit(2);
}

let data;
try {
  const res = await fetch(`${base}/api/instances/`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  data = await res.json();
} catch (err) {
  console.error(`讀不到 ${base}/api/instances/：${err.message}`);
  process.exit(2);
}

const setupDone = data?.instance?.is_setup_done;
const signup = data?.config?.enable_signup;
if (typeof setupDone !== 'boolean' || typeof signup !== 'boolean') {
  console.error('回應裡沒有 instance.is_setup_done 或 config.enable_signup，Plane 的版本可能改了格式');
  process.exit(2);
}

let risky = 0;
if (setupDone) {
  console.log('✓ 初次設定已完成（已經有 instance admin）');
} else {
  risky++;
  console.log('✗ 還沒有 instance admin：現在打開 /god-mode/ 的第一個人會成為整台 Plane 的管理員。');
  console.log('    → 先在反向代理限制來源（只允許你自己），再去完成設定');
}
if (!signup) {
  console.log('✓ 已關閉公開註冊');
} else {
  risky++;
  console.log('✗ 任何人都可以註冊帳號');
  console.log('    → god-mode 的驗證設定裡關掉「允許任何人註冊」，改成只能受邀加入');
}
process.exit(risky ? 1 : 0);
