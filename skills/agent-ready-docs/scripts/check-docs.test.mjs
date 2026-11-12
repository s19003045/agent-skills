/**
 * check-docs.mjs 的測試。每一種壞法與每一種「看起來壞、其實沒壞」都用真的 git repo 重現：
 * 搬走的檔案、省略前綴的路徑、佔位與範例、被 .gitignore 擋掉的設定檔、索引漏列、
 * 只講一件事的 README、日期開頭的紀錄、還沒 commit 的新增與刪除、不是 git repo。
 *
 *   node --test scripts/check-docs.test.mjs
 */
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CHECK = path.join(HERE, 'check-docs.mjs');
const work = mkdtempSync(path.join(tmpdir(), 'agent-ready-docs-'));
after(() => rmSync(work, { recursive: true, force: true }));

let counter = 0;
function repo(files, { git: useGit = true, commit = true } = {}) {
  const dir = path.join(work, `repo-${++counter}`);
  mkdirSync(dir);
  if (useGit) git(dir, 'init', '-q');
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    writeFileSync(path.join(dir, rel), content);
  }
  if (useGit && commit) {
    git(dir, 'add', '-A');
    git(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'x');
  }
  return dir;
}

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' });
}

function run(dir, ...flags) {
  const r = spawnSync(process.execPath, [CHECK, dir, ...flags], { encoding: 'utf8' });
  return { code: r.status, out: r.stdout + r.stderr };
}

const BASE = {
  'CLAUDE.md': '@AGENTS.md\n',
  'docs/BUILD_PLAN.md': '# Plan\n\n## M1 · First slice\n',
  'docs/IDEAS.md': '# Ideas\n',
};

describe('check-docs.mjs：指向', () => {
  it('說明書指到的檔案都在：通過', () => {
    const dir = repo({
      ...BASE,
      'AGENTS.md': '# Rules\n\n開工前讀 `docs/BUILD_PLAN.md`；想到的點子寫進 [IDEAS](docs/IDEAS.md)。\n',
    });
    const r = run(dir);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /沒有問題/);
  });

  it('指到已經搬走的檔案：失敗，並說出是哪一個', () => {
    const dir = repo({ ...BASE, 'AGENTS.md': '先讀 `docs/SPEC.md` 與 `docs/BUILD_PLAN.md`。\n' });
    const r = run(dir);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /AGENTS\.md 指到不存在的檔案：docs\/SPEC\.md/);
    assert.doesNotMatch(r.out, /BUILD_PLAN/);
  });

  it('省略前綴的路徑（`domain/level.ts`）只要 repo 裡有就算數', () => {
    const dir = repo({
      ...BASE,
      'apps/api/src/domain/level.ts': 'export {};\n',
      'AGENTS.md': '規則只在 `domain/level.ts`，資料夾是 `apps/api/src/domain/`。\n',
    });
    assert.equal(run(dir).code, 0);
  });

  it('佔位、範例、圍起來的程式碼、刪除線與非路徑的字都不算指向', () => {
    const dir = repo({
      ...BASE,
      'AGENTS.md': [
        '只有 `providers/xxx/gitlab.ts` 能碰外部 API；skill 放 `skills/<name>/SKILL.md`。',
        '回應是 `application/json`，repo 是 `owner/repo`，版本 `2026.09.10`，指令 `npm run verify`。',
        '連結寫成 `[文字](url)`；主機上的 `/etc/app/env` 與 `~/.config/app` 不在 repo 裡。',
        '~~`scripts/old-deploy.sh`~~（2026-01-01 刪除）',
        '',
        '```',
        'docs/not-real.md',
        'cat `docs/also-not-real.md`',
        '```',
        '',
      ].join('\n'),
    });
    const r = run(dir);
    assert.equal(r.code, 0, r.out);
  });

  it('被 .gitignore 擋掉的路徑（照範例複製的設定、機密）不算壞，省略前綴也一樣', () => {
    const dir = repo({
      ...BASE,
      '.gitignore': 'infra/edge/tunnel/config.yml\n.env\n',
      'infra/edge/tunnel/config.yml.example': 'id: <tunnel>\n',
      'AGENTS.md': '`cp tunnel/config.yml.example` 成 `tunnel/config.yml`；本機的 `.env` 不進 git，`infra/edge/tunnel/config.yml` 也是。\n',
    });
    const r = run(dir);
    assert.equal(r.code, 0, r.out);
  });

  it('markdown 連結照相對位置算，不放寬成「repo 裡某處有」', () => {
    const dir = repo({
      ...BASE,
      'apps/api/src/domain/level.ts': 'export {};\n',
      'AGENTS.md': '見 [分級](level.ts)。\n',
    });
    const r = run(dir);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /level\.ts/);
  });

  it('還沒 commit 的新文件算數；刪了還沒 commit 的不算', () => {
    const dir = repo({ ...BASE, 'docs/RUNBOOK.md': '# Runbook\n', 'AGENTS.md': '指令在 `docs/RUNBOOK.md`。\n' });
    writeFileSync(path.join(dir, 'docs/HANDOVER.md'), '# Handover\n');
    writeFileSync(path.join(dir, 'AGENTS.md'), '指令在 `docs/RUNBOOK.md`，交接看 `docs/HANDOVER.md`。\n');
    assert.equal(run(dir).code, 0);
    rmSync(path.join(dir, 'docs/RUNBOOK.md'));
    const r = run(dir);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /AGENTS\.md 指到不存在的檔案：docs\/RUNBOOK\.md/);
  });

  it('不是 git repo 也能檢查', () => {
    const dir = repo({ ...BASE, 'AGENTS.md': '先讀 `docs/BUILD_PLAN.md` 與 `docs/GONE.md`。\n' }, { git: false });
    const r = run(dir);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /docs\/GONE\.md/);
  });
});

describe('check-docs.mjs：索引', () => {
  const playbooks = {
    'docs/playbooks/deploy.md': '# 佈署\n',
    'docs/playbooks/backup.md': '# 備份\n',
    'docs/playbooks/rotate-secret.md': '# 換機密\n',
  };

  it('索引頁列了資料夾裡每一份：通過', () => {
    const dir = repo({
      ...BASE,
      ...playbooks,
      'AGENTS.md': '常見任務見 `docs/playbooks/README.md`。\n',
      'docs/playbooks/README.md': '| 對方說 | 劇本 |\n|---|---|\n| 上線 | [deploy.md](deploy.md) |\n| 備份 | [backup.md](backup.md) |\n| 換 token | `rotate-secret.md` |\n',
    });
    const r = run(dir);
    assert.equal(r.code, 0, r.out);
  });

  it('新寫的劇本沒加進索引：失敗，並列出漏掉的', () => {
    const dir = repo({
      ...BASE,
      ...playbooks,
      'docs/playbooks/disk-full.md': '# 磁碟滿了\n',
      'AGENTS.md': '常見任務見 `docs/playbooks/README.md`。\n',
      'docs/playbooks/README.md': '- [deploy.md](deploy.md)\n- [backup.md](backup.md)\n- [rotate-secret.md](rotate-secret.md)\n',
    });
    const r = run(dir);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /docs\/playbooks 的索引，但沒有列到：disk-full\.md/);
  });

  it('索引頁裡壞掉的連結也會被抓到', () => {
    const dir = repo({
      ...BASE,
      ...playbooks,
      'AGENTS.md': '常見任務見 `docs/playbooks/README.md`。\n',
      'docs/playbooks/README.md': '- [deploy.md](deploy.md)\n- [backup.md](backup.md)\n- [rotate-secret.md](rotate-secret.md)\n- [restore.md](restore.md)\n',
    });
    const r = run(dir);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /docs\/playbooks\/README\.md 指到不存在的檔案：restore\.md/);
  });

  it('只講一件事的 README 不是索引：不檢查漏列，預設也不檢查它的指向', () => {
    const dir = repo({
      ...BASE,
      ...playbooks,
      'AGENTS.md': '# Rules\n',
      'docs/playbooks/README.md': '這個資料夾放劇本，先讀 [deploy.md](deploy.md)。\n',
      'infra/edge/README.md': '另一個 repo 的 `plugins/app/plugin.json` 要跟著改。\n',
      'infra/edge/setup.sh': '#!/bin/sh\n',
    });
    const r = run(dir);
    assert.equal(r.code, 0, r.out);
  });
});

describe('check-docs.mjs：--all 與紀錄', () => {
  it('--all 才檢查 docs/ 底下的一般文件；日期開頭的紀錄一律不檢查', () => {
    const dir = repo({
      ...BASE,
      'AGENTS.md': '# Rules\n',
      'docs/TESTING.md': '測試資料在 `tests/fixtures/pii.ts`。\n',
      'docs/acceptance/2026-01-02-review.md': '當時的設定在 `infra/old/backends.conf`。\n',
      'docs/research/2026-01-03-topic/notes.md': '看 `hooks/hooks.json`。\n',
    });
    assert.equal(run(dir).code, 0);
    const r = run(dir, '--all');
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /docs\/TESTING\.md 指到不存在的檔案：tests\/fixtures\/pii\.ts/);
    assert.doesNotMatch(r.out, /backends\.conf|hooks\.json/);
  });
});

describe('check-docs.mjs：大小提醒', () => {
  it('AGENTS.md 接近 Codex 的上限：提醒剩幾 bytes，不算失敗', () => {
    const body = `# Rules\n${'x'.repeat(31000)}\n`;
    const dir = repo({ ...BASE, 'AGENTS.md': body });
    const r = run(dir);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, new RegExp(`只剩 ${32768 - Buffer.byteLength(body)} bytes`));
  });

  it('很大的文件：提醒 agent 只會分段讀', () => {
    const plan = `# Plan\n${Array.from({ length: 40 }, (_, i) => `## M${i} · slice\n${'y'.repeat(3000)}\n`).join('')}`;
    const dir = repo({ ...BASE, 'docs/BUILD_PLAN.md': plan, 'AGENTS.md': '先讀 `docs/BUILD_PLAN.md`。\n' });
    const r = run(dir);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /docs\/BUILD_PLAN\.md \d+ KB、40 個二三級標題/);
  });

  it('沒有 AGENTS.md：提醒，不算失敗', () => {
    const dir = repo({ 'README.md': '# Project\n' });
    const r = run(dir);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /沒有 AGENTS\.md/);
  });
});
