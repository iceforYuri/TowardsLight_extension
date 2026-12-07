import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import * as vscode from 'vscode';
import { resolveProfileImagePath } from './core/images';
import { ProfileInfo, resolveProfile } from './core/profile';

export function workspaceRoot(): string {
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) throw new Error('请先打开博客项目文件夹');
  return folder.uri.fsPath;
}

let extContext: vscode.ExtensionContext | undefined;

/** activate 时调用一次,让工具层能读写 workspaceState */
export function initUtil(context: vscode.ExtensionContext): void {
  extContext = context;
}

/** workspaceState 存取(供 preview 等模块持久化进程账本) */
export function stateStore(): vscode.Memento {
  if (!extContext) throw new Error('扩展尚未激活');
  return extContext.workspaceState;
}

/** 一个目录是不是 TowardsLight 模板:有 package.json 和档案切换钩子 */
export function isTemplateDir(dir: string): boolean {
  return (
    fs.existsSync(path.join(dir, 'package.json')) &&
    fs.existsSync(path.join(dir, 'scripts', 'use-profile.mjs'))
  );
}

/**
 * 当前模板目录:用户选择(workspaceState)> 工作区根自动识别。
 * 都认不出来时抛错,由预览区引导用户手动选择。
 */
export function getTemplateDir(): string {
  const saved = extContext?.workspaceState.get<string>('towardsLight.templateDir');
  if (saved && isTemplateDir(saved)) return saved;
  const root = workspaceRoot();
  if (isTemplateDir(root)) return root;
  throw new Error('没认出来模板目录(需要包含 package.json 和 scripts/use-profile.mjs),请在预览区手动选择');
}

export async function setTemplateDir(dir: string): Promise<void> {
  if (!extContext) throw new Error('扩展尚未激活');
  if (!isTemplateDir(dir)) {
    throw new Error(`「${dir}」不是 TowardsLight 模板:缺少 package.json 或 scripts/use-profile.mjs`);
  }
  await extContext.workspaceState.update('towardsLight.templateDir', dir);
}

/**
 * 激活自检:模板的 src/profiles/active 与 public/images 两个 junction 必须完好,
 * 缺失(并发切换被打断、外部清理等)时跑一遍 use-profile 补齐。
 * 返回修复说明;无需修复返回 null;修不好抛错。
 */
export function ensureJunctions(): string | null {
  const template = getTemplateDir(); // 未识别时抛错,由调用方决定吞掉
  const active = path.join(template, 'src', 'profiles', 'active');
  const images = path.join(template, 'public', 'images');
  // existsSync 会穿透 junction 检查目标,目标丢了也算缺失
  const missing = [active, images].filter((p) => !fs.existsSync(p));
  if (!missing.length) return null;
  const names = missing.map((p) => path.relative(template, p)).join('、');
  const profile = getProfile();
  const res = spawnSync(
    process.execPath,
    [path.join(template, 'scripts', 'use-profile.mjs')],
    { cwd: template, env: { ...process.env, SITE_PROFILE_DIR: profile.dir } },
  );
  const still = [active, images].filter((p) => !fs.existsSync(p));
  if (res.status !== 0 || still.length) {
    throw new Error(
      `指向缺失(${names}),自动修复失败:${res.stderr?.toString().trim() || res.stdout?.toString().trim() || '未知原因'}`,
    );
  }
  return `指向缺失(${names}),已按当前档案自动补齐`;
}

/** 解析当前档案;失败时弹出错误并继续抛出,由调用方决定要不要吞掉 */
export function getProfile(): ProfileInfo {
  const root = workspaceRoot();
  try {
    const profile = resolveProfile(root);
    // 图标表在模板侧;模板目录被改到别处时跟随
    try {
      const template = getTemplateDir();
      if (template !== root) {
        profile.iconFile = path.join(template, 'src', 'components', 'Icon.astro');
      }
    } catch {
      /* 模板未识别时沿用工作区根的默认路径 */
    }
    return profile;
  } catch (e) {
    vscode.window.showErrorMessage(`档案解析失败:${(e as Error).message}`);
    throw e;
  }
}

/**
 * 表单提交前的档案守卫:表单在打开那一刻锁定档案,
 * 若侧边栏绑定后来被切换,拒绝写入——宁可重开表单,不写错档案。
 */
export function assertProfileUnchanged(opened: ProfileInfo): void {
  const now = getProfile();
  if (now.dir === opened.dir) return;
  const base = (p: string) => p.split(/[\\/]/).pop();
  throw new Error(
    `档案绑定已切换:本表单打开时是「${base(opened.dir)}」,现在是「${base(now.dir)}」。为避免写错档案,请关闭本表单后重新打开`,
  );
}

export async function openFile(file: string): Promise<void> {
  const doc = await vscode.workspace.openTextDocument(file);
  await vscode.window.showTextDocument(doc);
}

/** 系统原生图片选择框;取消返回 undefined */
export async function pickImages(multi = false): Promise<string[] | undefined> {
  const res = await vscode.window.showOpenDialog({
    canSelectFiles: true,
    canSelectFolders: false,
    canSelectMany: multi,
    filters: { 图片: ['svg', 'png', 'jpg', 'jpeg', 'webp', 'avif', 'gif'] },
    openLabel: '选择图片',
  });
  return res?.map((u) => u.fsPath);
}

/** 系统原生 HTML 演示文件选择框;取消返回 undefined */
export async function pickHtmlDemos(multi = false): Promise<string[] | undefined> {
  const res = await vscode.window.showOpenDialog({
    canSelectFiles: true,
    canSelectFolders: false,
    canSelectMany: multi,
    filters: { HTML演示: ['html', 'htm'] },
    openLabel: '选择 HTML 文件',
  });
  return res?.map((u) => u.fsPath);
}

/** 包装命令执行,把核心层抛出的中文错误弹给用户 */
export function guard<T extends unknown[]>(fn: (...args: T) => unknown): (...args: T) => void {
  return (...args) => {
    try {
      const r = fn(...args);
      if (r instanceof Promise) {
        r.catch((e) => vscode.window.showErrorMessage((e as Error).message));
      }
    } catch (e) {
      vscode.window.showErrorMessage((e as Error).message);
    }
  };
}

/**
 * 把 site.ts 或文章 frontmatter 里的图片引用解析成 webview 可用的 URI(用于表单缩略图)。
 * /images/ 开头 → 档案 imagesDir;image/ 或 ./image/ 开头 → postsDir 下的文章级相对路径。
 * 解析不到或文件不存在返回 null。
 */
export function resolveImageUri(
  webview: vscode.Webview,
  profile: ProfileInfo,
  ref: string,
  articleFile?: string,
): string | null {
  const file = resolveProfileImagePath(profile, ref, articleFile);
  if (!file) return null;
  try {
    if (!fs.statSync(file).isFile()) return null;
  } catch {
    return null;
  }
  return webview.asWebviewUri(vscode.Uri.file(file)).toString();
}
