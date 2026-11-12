#!/usr/bin/env node
/**
 * 檢查一個 repo 的專案文件有沒有悄悄爛掉——這幾種壞法不會有人主動發現，agent 只會很有自信地照舊的路走：
 *   1. 說明書與索引指到的檔案已經搬走或改名（agent 找不到就自己猜，或乾脆跳過那條規則）。
 *   2. 索引頁漏列了同一個資料夾裡的文件（新劇本寫了，但沒有人會被指過去）。
 *   3. 文件大到 agent 只會分段讀（提醒用，不算錯）。
 * 不需要安裝任何 agent，只看檔案與 git。
 *
 *   node check-docs.mjs [repo 目錄] [--all]
 *     預設檢查 agent 找路用的那幾份：根目錄的 AGENTS.md、CLAUDE.md，以及每個 README.md／index.md。
 *     --all：docs/ 底下每一份 .md 的指向都檢查（範例與歷史紀錄多的專案會比較吵）。
 *
 * 結束碼：0 沒有問題（可能有提醒）；1 有指向不存在的檔案，或索引漏列。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Codex 讀 AGENTS.md 的預設上限；細節與實測在 shared-agent-instructions。 */
export const CODEX_LIMIT = 32 * 1024;
/** 超過這個大小的文件，agent 一般不會整份讀進來，而是找標題再讀那一段。 */
export const LARGE_DOC_BYTES = 100 * 1024;

const FILE_EXT = /\.(md|mdx|txt|json|ya?ml|toml|ts|tsx|js|mjs|cjs|sh|sql|py|html|css)$/i;
const PLACEHOLDER = /^(x{2,}|y{2,}|foo|bar|baz|example|\.{3}|…)(\.[\w]+)?$/i;
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'build', '.next', 'vendor', 'coverage']);

function git(cwd, ...args) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return null;
  }
}

function walk(root, dir = root, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(root, full, out);
    else out.push(path.relative(root, full).split(path.sep).join('/'));
  }
  return out;
}

/** repo 裡的檔案（含還沒 commit、沒被忽略的），以及由它們推得的資料夾。 */
function listRepo(root) {
  const fromGit = git(root, 'ls-files', '--cached', '--others', '--exclude-standard');
  const files = (fromGit === null ? walk(root) : fromGit.split('\n').filter(Boolean))
    // ls-files 也列出已刪除但還沒 commit 的檔案；以工作目錄為準。
    .filter((f) => existsSync(path.join(root, f)));
  const dirs = new Set();
  for (const f of files) {
    const parts = f.split('/');
    for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join('/'));
  }
  return { files, dirs };
}

/**
 * 拿掉不算指向的部分：``` 與 ~~~ 圍起來的區塊（指令、目錄樹、範例），以及 ~~刪除線~~（講已經刪掉的東西的歷史）。
 */
function stripFences(text) {
  return text
    .replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[ \t]*$/gm, '')
    .replace(/~~(?!~)[^\n]*?~~/g, '');
}

/**
 * 從一份 markdown 取出「看起來是 repo 內路徑」的指向。
 * - `行內程式碼`：有斜線、而且第一段是根目錄真的有的東西，或結尾是檔案副檔名；或沒有斜線的 *.md。
 *   `text/html`、`owner/repo`、`a.b` 這類不是路徑的字不會被當成指向。
 * - [文字](連結)：相對連結一律算（網址、#錨點、/ 開頭的站內網址不算）。
 */
export function extractPointers(text, topLevel) {
  const body = stripFences(text);
  const out = [];
  for (const m of body.matchAll(/`([^`\n]+)`/g)) {
    let p = m[1].trim();
    if (/[\s<>*{}$|=()'"@,，、]/.test(p)) continue;
    if (/^(\/|~|-|https?:|[a-z]+:\/\/)/i.test(p)) continue;
    p = p.replace(/#.*$/, '').replace(/:\d+(-\d+)?$/, '');
    if (!p || p === '.' || p === '..') continue;
    // `providers/xxx/gitlab.ts`、`foo/bar.md` 這類佔位寫法不是真的指向。
    if (p.split('/').some((seg) => PLACEHOLDER.test(seg))) continue;
    if (p.includes('/')) {
      const first = p.replace(/^\.\//, '').split('/')[0];
      if (!topLevel.has(first) && !FILE_EXT.test(p.replace(/\/$/, ''))) continue;
      if (!/^[\w.@+-]+(\/[\w.@+-]*)*$/.test(p.replace(/^\.\//, ''))) continue;
    } else if (!/^[\w.+-]+\.mdx?$/i.test(p)) {
      continue;
    }
    out.push({ ref: p, kind: 'code' });
  }
  // 行內程式碼裡的 [文字](連結) 是在示範寫法，不是連結。
  for (const m of body.replace(/`[^`\n]+`/g, '').matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) {
    let p = m[1];
    if (/^(#|\/|[a-z][a-z0-9+.-]*:)/i.test(p)) continue;
    // 沒有副檔名也沒有斜線的（`(url)`、`(link)`）多半是佔位字。
    if (!p.includes('/') && !p.includes('.')) continue;
    p = p.replace(/[#?].*$/, '');
    try {
      p = decodeURIComponent(p);
    } catch {
      // 留原樣：壞掉的跳脫本身就會讓下面找不到檔案
    }
    if (p) out.push({ ref: p.replace(/:\d+(-\d+)?$/, ''), kind: 'link' });
  }
  return out;
}

/**
 * 指向找得到嗎：先看相對於寫它的那份文件、再看相對於 repo 根目錄；
 * `行內程式碼` 另外接受「repo 裡某個檔案的路徑以它結尾」——說明書常寫 `domain/level.ts` 這種省略前綴的寫法，
 * agent 用搜尋找得到，所以不算壞。markdown 連結不放寬：它是給人點的，點下去就是那個相對位置。
 */
function candidatesFor(ref, kind, docRel) {
  const clean = ref.replace(/^\.\//, '').replace(/\/$/, '');
  const out = [path.posix.normalize(path.posix.join(path.posix.dirname(docRel), clean))];
  if (kind === 'code') out.push(path.posix.normalize(clean));
  return [...new Set(out)].filter((c) => !c.startsWith('..'));
}

/** 這些 repo 內的路徑哪幾個被 .gitignore 擋掉。不是 git repo 時一個也沒有。 */
function ignoredPaths(root, paths) {
  if (!paths.length) return new Set();
  try {
    const out = execFileSync('git', ['check-ignore', '--no-index', '--stdin'], {
      cwd: root,
      input: `${paths.join('\n')}\n`,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    return new Set(out.split('\n').filter(Boolean));
  } catch (error) {
    // 結束碼 1 = 一個都沒被忽略；其他（不是 git repo）也當作沒有。
    return new Set((error.stdout ?? '').split('\n').filter(Boolean));
  }
}

export function resolves(ref, kind, docRel, repo) {
  const clean = ref.replace(/^\.\//, '').replace(/\/$/, '');
  for (const c of candidatesFor(ref, kind, docRel)) {
    if (c === '' || c === '.' || repo.fileSet.has(c) || repo.dirs.has(c)) return true;
  }
  if (kind === 'code' && !clean.startsWith('..')) {
    const suffix = `/${clean}`;
    return repo.files.some((f) => f.endsWith(suffix)) || [...repo.dirs].some((d) => d.endsWith(suffix));
  }
  return false;
}

export function checkRepo(dir, { all = false } = {}) {
  const start = path.resolve(dir);
  const root = git(start, 'rev-parse', '--show-toplevel')?.trim() || start;
  const { files, dirs } = listRepo(root);
  const repo = { files, fileSet: new Set(files), dirs };
  const topLevel = new Set(files.map((f) => f.split('/')[0]));
  const problems = [];
  const notes = [];

  const md = files.filter((f) => /\.mdx?$/i.test(f));

  // 索引頁：資料夾裡的 README.md／index.md 指到同一個資料夾的三份以上文件，就當它是這個資料夾的目錄。
  // 只講一件事的 README（一份報告、一台機器的說明）不是索引，指向也不在預設檢查範圍。
  const indexes = new Map();
  for (const rel of md.filter((f) => /(^|\/)(README|index)\.mdx?$/i.test(f))) {
    const folder = path.posix.dirname(rel);
    const siblings = md.filter(
      (f) =>
        path.posix.dirname(f) === folder &&
        f !== rel &&
        !/^(CHANGELOG|LICENSE|CLAUDE|AGENTS)\.md$/i.test(path.posix.basename(f)),
    );
    if (siblings.length < 3) continue;
    const text = stripFences(readFileSync(path.join(root, rel), 'utf8'));
    const mentioned = siblings.filter((f) => {
      const escaped = path.posix.basename(f).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(^|[\\s(\`/\\[])${escaped}([\\s)\`#:,，。、]|$)`, 'm').test(text);
    });
    if (mentioned.length >= 3) indexes.set(rel, { folder, siblings, mentioned });
  }

  // 檔名或資料夾以日期開頭的是紀錄（驗收、會議、研究）：寫的是當時的樣子，之後不改，也不檢查。
  const isRecord = (f) => f.split('/').some((seg) => /^\d{4}-\d{2}/.test(seg));
  const targets = md.filter(
    (f) =>
      f === 'AGENTS.md' ||
      f === 'CLAUDE.md' ||
      indexes.has(f) ||
      (all && f.startsWith('docs/') && !isRecord(f)),
  );

  if (!files.includes('AGENTS.md')) {
    notes.push('根目錄沒有 AGENTS.md：agent 開工時沒有一份「先讀這裡」。見 SKILL.md 的骨架。');
  }

  // 1. 指向
  const broken = [];
  for (const rel of targets) {
    const text = readFileSync(path.join(root, rel), 'utf8');
    for (const { ref, kind } of extractPointers(text, topLevel)) {
      if (!resolves(ref, kind, rel, repo)) broken.push({ rel, ref, kind });
    }
  }
  // 被 .gitignore 擋掉的路徑本來就不在 repo 裡（照範例複製出來的設定、機密、產出物），找不到不算壞。
  // `行內程式碼` 可以省略前綴，所以每個資料夾底下的同名路徑都要問。
  const ignoreCandidates = ({ rel, ref, kind }) => {
    const own = candidatesFor(ref, kind, rel);
    if (kind !== 'code') return own;
    const clean = ref.replace(/^\.\//, '').replace(/\/$/, '');
    return [...own, ...[...repo.dirs].map((d) => `${d}/${clean}`)];
  };
  const ignored = ignoredPaths(root, [...new Set(broken.flatMap(ignoreCandidates))]);
  const missingByDoc = new Map();
  for (const b of broken) {
    const { rel, ref } = b;
    if (ignoreCandidates(b).some((c) => ignored.has(c))) continue;
    const label = ref.replace(/\/$/, '');
    missingByDoc.set(rel, new Set([...(missingByDoc.get(rel) ?? []), label]));
  }
  for (const [rel, refs] of missingByDoc) {
    problems.push(
      `${rel} 指到不存在的檔案：${[...refs].join('、')}。搬了就改指向；` +
        '刻意寫的範例改用 <角括號> 標成佔位；已經刪掉、只是在講歷史的，用 ~~刪除線~~ 標起來。',
    );
  }

  // 2. 索引漏列
  for (const [rel, { folder, siblings, mentioned }] of indexes) {
    const unlisted = siblings.filter((f) => !mentioned.includes(f)).map((f) => path.posix.basename(f));
    if (unlisted.length) {
      problems.push(
        `${rel} 是 ${folder === '.' ? '根目錄' : folder} 的索引，但沒有列到：${unlisted.join('、')}。agent 只會被指到列出來的那幾份。`,
      );
    }
  }

  // 3. 大小
  if (files.includes('AGENTS.md')) {
    const bytes = statSync(path.join(root, 'AGENTS.md')).size;
    const left = CODEX_LIMIT - bytes;
    if (left < 0) {
      notes.push(`AGENTS.md ${bytes} bytes，超過 Codex 讀得到的 ${CODEX_LIMIT}：後面 ${-left} bytes 的規則對 Codex 不存在（細節見 shared-agent-instructions）。`);
    } else if (bytes >= CODEX_LIMIT * 0.9) {
      notes.push(`AGENTS.md ${bytes} bytes，離 Codex 的上限只剩 ${left} bytes：下一條規則要先把別的內容搬到 docs/ 才放得進去。`);
    }
  }
  const large = md
    .filter((f) => f !== 'AGENTS.md')
    .map((f) => ({ f, bytes: statSync(path.join(root, f)).size }))
    .filter((x) => x.bytes > LARGE_DOC_BYTES)
    .sort((a, b) => b.bytes - a.bytes);
  for (const { f, bytes } of large) {
    const headings = (stripFences(readFileSync(path.join(root, f), 'utf8')).match(/^#{2,3} /gm) ?? []).length;
    notes.push(
      `${f} ${Math.round(bytes / 1024)} KB、${headings} 個二三級標題：agent 只會找標題再讀那一段。` +
        '標題要有固定的編號（例如「## M12 · …」），說明書指到章節而不是整份。',
    );
  }

  return { root, checked: targets.length, problems, notes };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const all = args.includes('--all');
  const dir = args.find((a) => !a.startsWith('--')) ?? '.';
  const { root, checked, problems, notes } = checkRepo(dir, { all });
  console.log(`檢查 ${root}（${checked} 份文件的指向）`);
  for (const p of problems) console.log(`  ✗ ${p}`);
  for (const n of notes) console.log(`  ! ${n}`);
  if (!problems.length) console.log(notes.length ? '  沒有壞掉的指向（上面是提醒）' : '  ✓ 沒有問題');
  process.exit(problems.length ? 1 : 0);
}
