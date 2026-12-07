/**
 * git 执行层(host 侧,child_process 同步调用):
 * 探测目录所属仓库、读工作区状态/diff/提交记录、执行选择性提交与推送。
 * 所有命令带超时并禁用凭据交互(GIT_TERMINAL_PROMPT=0)——要密码就失败,绝不挂死。
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_TIMEOUT = 15_000;

export interface GitResult {
  ok: boolean;
  stdout: string;
  stderr: string;
}

export function runGit(cwd: string, args: string[], input?: string, timeout = DEFAULT_TIMEOUT): GitResult {
  try {
    const res = spawnSync('git', args, {
      cwd,
      input,
      encoding: 'utf8',
      timeout,
      maxBuffer: 8 * 1024 * 1024,
      windowsHide: true,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    });
    if (res.error) return { ok: false, stdout: '', stderr: res.error.message };
    return { ok: res.status === 0, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
  } catch (e) {
    return { ok: false, stdout: '', stderr: (e as Error).message };
  }
}

/** dir 向上所属的 git 仓库根;不在任何仓库里返回 null */
export function findRepoRoot(dir: string): string | null {
  const res = runGit(dir, ['rev-parse', '--show-toplevel']);
  if (!res.ok) return null;
  const root = res.stdout.trim();
  return root ? path.normalize(root) : null;
}

export interface RepoInfo {
  root: string;
  /** 显示名:仓库目录 basename */
  name: string;
  branch: string;
  hasRemote: boolean;
}

export function repoInfo(root: string): RepoInfo {
  const branch = runGit(root, ['rev-parse', '--abbrev-ref', 'HEAD']);
  const remote = runGit(root, ['remote']);
  return {
    root,
    name: path.basename(root),
    branch: branch.ok ? branch.stdout.trim() : '',
    hasRemote: remote.ok && !!remote.stdout.trim(),
  };
}

/** 从候选目录探测不重复的 git 仓库,保持传入顺序(调用方把档案目录放最前) */
export function detectRepos(dirs: (string | null | undefined)[]): RepoInfo[] {
  const seen = new Set<string>();
  const out: RepoInfo[] = [];
  for (const dir of dirs) {
    if (!dir) continue;
    const root = findRepoRoot(dir);
    if (!root || seen.has(root.toLowerCase())) continue;
    seen.add(root.toLowerCase());
    out.push(repoInfo(root));
  }
  return out;
}

export interface ChangedFile {
  /** 相对仓库根的路径(git 输出即正斜杠) */
  file: string;
  /** porcelain 两字母状态:' M'=未暂存修改,'M '=已暂存,'??'=未跟踪,' D'=已删除… */
  xy: string;
}

/** 工作区变更清单;关掉 rename 识别,保证每条记录都是「XY path」单路径 */
export function statusFiles(root: string): ChangedFile[] {
  const res = runGit(root, ['-c', 'status.renames=false', 'status', '--porcelain', '-z', '-uall']);
  if (!res.ok) return [];
  const out: ChangedFile[] = [];
  for (const rec of res.stdout.split('\0')) {
    if (rec.length < 4) continue;
    out.push({ xy: rec.slice(0, 2), file: rec.slice(3) });
  }
  return out;
}

const PROMPT_TEXT_EXTENSIONS = new Set([
  '.md', '.mdx', '.txt', '.ts', '.tsx', '.js', '.mjs', '.cjs', '.json', '.jsonc',
  '.css', '.scss', '.astro', '.yml', '.yaml', '.toml', '.html', '.htm', '.svg',
]);

const ASSET_TEXT_EXTENSIONS = new Set(['.html', '.htm', '.svg']);

function isAssetTextFile(file: string): boolean {
  return ASSET_TEXT_EXTENSIONS.has(path.extname(file).toLowerCase());
}

/** 为新增的 HTML/SVG 资源生成紧凑摘要,避免 CSS/script 样板挤占正文预算 */
function summarizeAssetText(file: string, raw: string, budget: number): string {
  const norm = raw.replace(/\r\n/g, '\n').trim();
  if (!norm || budget <= 0) return '';
  const ext = path.extname(file).toLowerCase();
  const parts: string[] = [];

  if (ext === '.html' || ext === '.htm') {
    const title = norm.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.replace(/\s+/g, ' ').trim();
    if (title) parts.push(`标题: ${title}`);

    const headings: string[] = [];
    for (const m of norm.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi)) {
      const h = m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (h) headings.push(h);
      if (headings.length >= 3) break;
    }
    if (headings.length) parts.push(`小节: ${headings.join(' / ')}`);

    const bodySource = norm.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1] ?? norm;
    const textPreview = bodySource
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 300);
    if (textPreview) parts.push(`文本预览: ${textPreview}`);
  } else if (ext === '.svg') {
    const title = norm.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.replace(/\s+/g, ' ').trim();
    if (title) parts.push(`标题: ${title}`);
    const labels: string[] = [];
    for (const m of norm.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/gi)) {
      const t = m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (t) labels.push(t);
      if (labels.length >= 8) break;
    }
    if (labels.length) parts.push(`文本元素: ${labels.join(' | ')}`);
  }

  let out = parts.length ? parts.join('\n') : norm;
  if (out.length > budget) out = out.slice(0, budget) + '\n…(资源摘要已截断)';
  return out;
}

/** 给模型的改动上下文：优先保障文章/配置等主改动，HTML/SVG 演示资源放在其后以摘要形式补充。 */
export function diffForPrompt(root: string, files?: string[], max = 8000): string {
  const selected = files?.map((f) => f.replace(/\\/g, '/'));
  const wanted = selected?.length ? new Set(selected) : null;
  const allStatus = statusFiles(root);
  const trackedPool = selected?.length
    ? selected
    : allStatus.filter((f) => f.xy !== '??').map((f) => f.file);

  const primaryPaths = trackedPool.filter((f) => !isAssetTextFile(f));
  const assetPaths = trackedPool.filter((f) => isAssetTextFile(f));

  const runDiff = (paths: string[]): string => {
    if (!paths.length) return '';
    let res = runGit(root, ['diff', 'HEAD', '--', ...paths]);
    if (!res.ok) res = runGit(root, ['diff', '--cached', '--', ...paths]);
    return res.ok ? res.stdout.trim() : '';
  };

  const primaryTrackedRaw = runDiff(primaryPaths);
  const assetTrackedRaw = runDiff(assetPaths);

  const untracked = allStatus.filter(
    (f) => f.xy === '??' && (!wanted || wanted.has(f.file)),
  );
  const readUntracked = (f: ChangedFile): string | null => {
    const full = path.resolve(root, f.file);
    const rel = path.relative(root, full);
    if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
    try {
      const stat = fs.statSync(full);
      if (!stat.isFile() || stat.size > 512 * 1024) return null;
      const content = fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n').trim();
      return content || null;
    } catch {
      return null;
    }
  };

  const untrackedText = untracked.filter((f) => PROMPT_TEXT_EXTENSIONS.has(path.extname(f.file).toLowerCase()));
  const primaryDocs = untrackedText
    .filter((f) => !isAssetTextFile(f.file))
    .map((f) => ({ file: f.file, content: readUntracked(f) }))
    .filter((x): x is { file: string; content: string } => x.content !== null);
  const assetDocs = untrackedText
    .filter((f) => isAssetTextFile(f.file))
    .map((f) => ({ file: f.file, content: readUntracked(f) }))
    .filter((x): x is { file: string; content: string } => x.content !== null);

  const hasAssets = !!assetTrackedRaw || assetDocs.length > 0;
  const assetReserve = hasAssets ? Math.min(1800, Math.floor(max * 0.25)) : 0;
  const primaryLimit = Math.max(0, max - assetReserve);

  const primaryDocNeed = primaryDocs.reduce((sum, d) => sum + d.content.length + 48, 0);
  const primaryTrackedCap = primaryDocs.length
    ? Math.max(Math.min(1200, Math.floor(primaryLimit * 0.55)), primaryLimit - Math.min(primaryDocNeed, Math.floor(primaryLimit * 0.5)))
    : primaryLimit;
  const primaryTrackedPart =
    primaryTrackedRaw.length > primaryTrackedCap
      ? primaryTrackedRaw.slice(0, primaryTrackedCap) + '\n…(diff 已截断)'
      : primaryTrackedRaw;

  const remPrimary = Math.max(0, primaryLimit - (primaryTrackedPart ? primaryTrackedPart.length + 2 : 0));
  const perPrimary = primaryDocs.length ? Math.max(160, Math.floor(remPrimary / primaryDocs.length) - 48) : 0;
  const primaryExcerpts = primaryDocs.map((d) => {
    const body = d.content.length > perPrimary ? d.content.slice(0, perPrimary) + '\n…(新增文件内容已截断)' : d.content;
    return `--- 新增文件 ${d.file} ---\n${body}`;
  });
  let primaryText = [primaryTrackedPart, ...primaryExcerpts].filter(Boolean).join('\n\n');
  if (primaryText.length > primaryLimit) {
    primaryText = primaryText.slice(0, primaryLimit) + '\n…(主改动已截断)';
  }

  const assetBudget = Math.max(0, max - (primaryText ? primaryText.length + 2 : 0));
  const assetTrackedCap = assetDocs.length ? Math.floor(assetBudget * 0.45) : assetBudget;
  const assetTrackedPart =
    assetTrackedRaw.length > assetTrackedCap
      ? assetTrackedRaw.slice(0, assetTrackedCap) + '\n…(资源 diff 已截断)'
      : assetTrackedRaw;

  const remAsset = Math.max(0, assetBudget - (assetTrackedPart ? assetTrackedPart.length + 2 : 0));
  const perAsset = assetDocs.length ? Math.max(120, Math.floor(remAsset / assetDocs.length) - 48) : 0;
  const assetExcerpts = assetDocs
    .map((d) => {
      const summary = summarizeAssetText(d.file, d.content, perAsset);
      return summary ? `--- 新增资源 ${d.file} ---\n${summary}` : '';
    })
    .filter(Boolean);

  const out = [primaryText, assetTrackedPart, ...assetExcerpts].filter(Boolean).join('\n\n');
  return out.length > max ? out.slice(0, max) + '\n…(改动内容已截断)' : out;
}
/** 最近 n 条提交标题,作为 AI 生成提交信息的风格样例;空仓库返回 [] */
export function recentLog(root: string, n = 10): string[] {
  const res = runGit(root, ['log', `-${n}`, '--pretty=%s']);
  if (!res.ok) return [];
  return res.stdout
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * 选择性提交:未跟踪文件先 add 让 git 认识,再用 pathspec 提交(git commit -F - -- <files>)。
 * pathspec 提交只取选中文件的工作区内容,别处在暂存区里的改动不会被卷进来;
 * message 走 stdin,多行与引号无需转义。失败抛中文错。
 */
export function commit(root: string, files: string[], message: string): string {
  const selected = statusFiles(root).filter((f) => files.includes(f.file));
  if (!selected.length) throw new Error('选中的文件已不在变更列表里,请刷新后重试');
  const untracked = selected.filter((f) => f.xy === '??').map((f) => f.file);
  if (untracked.length) {
    const add = runGit(root, ['add', '--', ...untracked]);
    if (!add.ok) throw new Error(`git add 失败:${add.stderr.trim() || '未知原因'}`);
  }
  const res = runGit(root, ['commit', '-F', '-', '--', ...selected.map((f) => f.file)], message);
  if (!res.ok) {
    throw new Error(`git commit 失败:${res.stderr.trim() || res.stdout.trim() || '未知原因'}`);
  }
  return res.stdout.trim();
}

/** 推送当前分支;网络较慢,超时放宽到 60s。失败把 stderr 抛给用户 */
export function push(root: string): string {
  const res = runGit(root, ['push'], undefined, 60_000);
  if (!res.ok) {
    throw new Error(`git push 失败:${res.stderr.trim() || '远端拒绝或需要登录凭据'}`);
  }
  return res.stderr.trim() || res.stdout.trim(); // push 的进度信息走 stderr
}
