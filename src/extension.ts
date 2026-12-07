import fs from 'node:fs';
import path from 'node:path';
import * as vscode from 'vscode';
import { addIcon, initProfile, lucideIconBody } from './core';
import { articleImageDir, articleImageRef, buildHtmlDemoFence, copyDemoIn, copyImageIn, createDemoFile } from './core/images';
import { initAi } from './ai';
import { openSettings } from './webviews/settings';
import { disposePreviewLog, disposeServer, listServers, openPostPreview, openSitePreview, previewLog, reapOrphanServers, startJunctionWatch, startPreview, stopJunctionWatch, stopServer } from './preview';
import { SidebarProvider } from './sidebar';
import { ensureJunctions, getProfile, getTemplateDir, guard, initUtil, openFile, pickHtmlDemos, pickImages, setTemplateDir, workspaceRoot } from './util';
import { openCategoryForm } from './webviews/category';
import { openLinkForm } from './webviews/link';
import { openNewPostForm } from './webviews/newPost';
import { openPostsCenter, refreshPostsCenter } from './webviews/postsCenter';
import { openPublish } from './webviews/publish';
import { openSiteConfigForm } from './webviews/siteConfig';

async function addIconCommand(context: vscode.ExtensionContext): Promise<void> {
  const profile = getProfile();
  const name = await vscode.window.showInputBox({
    title: '新增 Lucide 图标',
    prompt: '输入 lucide.dev 上的图标名(kebab-case),补录进 Icon.astro',
    placeHolder: '如:braces',
    validateInput: (v) =>
      /^[a-z0-9-]+$/.test(v) ? null : '图标名只能是小写字母、数字和连字符',
  });
  if (!name) return;
  const iconsDir = path.join(context.extensionPath, 'dist', 'lucide-icons');
  const body = lucideIconBody(iconsDir, name);
  if (!body) {
    vscode.window.showErrorMessage(`lucide-static 里没有「${name}」,去 https://lucide.dev/icons 核对名字`);
    return;
  }
  addIcon(profile.iconFile, name, body);
  vscode.window.showInformationMessage(`图标 ${name} 已补录进 Icon.astro,分类/链接表单立即可用`);
}

/** 写作中插图:选图 → 复制到 posts/image/<文章名>/ → 光标处插入相对引用 */
async function insertImageCommand(): Promise<void> {
  const profile = getProfile();
  const editor = vscode.window.activeTextEditor;
  if (!editor || editor.document.languageId !== 'markdown') {
    vscode.window.showInformationMessage('先打开一篇 Markdown 文章');
    return;
  }
  const file = editor.document.fileName;
  const rel = path.relative(profile.postsDir, file);
  if (rel.startsWith('..')) {
    vscode.window.showInformationMessage('当前文件不在文章目录(posts/)里');
    return;
  }
  const slug = path.basename(file, '.md');
  const picked = await pickImages(true);
  if (!picked?.length) return;
  const dir = articleImageDir(profile.postsDir, slug);
  const lines = picked.map((src) => {
    const name = copyImageIn(src, dir);
    const alt = path.basename(name, path.extname(name));
    return `![${alt}](${articleImageRef(slug, name)})`;
  });
  await editor.edit((eb) => eb.insert(editor.selection.active, lines.join('\n') + '\n'));
  vscode.window.showInformationMessage(`已复制 ${lines.length} 张图片到 image/${slug}/ 并插入引用`);
}

/** 写作中插入 HTML 演示:选择已有文件或新建空白演示 → 落盘到 demos/<文章名>/ → 光标处插入 html demo 围栏 */
async function insertHtmlDemoCommand(): Promise<void> {
  const profile = getProfile();
  const editor = vscode.window.activeTextEditor;
  if (!editor || editor.document.languageId !== 'markdown') {
    vscode.window.showInformationMessage('先打开一篇 Markdown 文章');
    return;
  }
  const file = editor.document.fileName;
  const rel = path.relative(profile.postsDir, file);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    vscode.window.showInformationMessage('当前文件不在文章目录(posts/)里');
    return;
  }
  const mode = await vscode.window.showQuickPick(
    [
      { label: '$(file-code) 选择已有 HTML 文件…', description: '复制到文章 demos/ 目录并插入围栏', action: 'pick' as const },
      { label: '$(add) 新建空白 HTML 演示…', description: '生成交互起步模板并插入围栏', action: 'create' as const },
    ],
    { title: '插入 HTML 演示', placeHolder: '选择外置演示的来源方式' },
  );
  if (!mode) return;

  const articleDir = path.dirname(file);
  const slug = path.basename(file, '.md');
  const dir = path.join(articleDir, 'demos', slug);
  const toRef = (fileName: string) => './' + path.relative(articleDir, path.join(dir, fileName)).split(path.sep).join('/');

  if (mode.action === 'pick') {
    const picked = await pickHtmlDemos(true);
    if (!picked?.length) return;
    const blocks = picked.map((src) => {
      const name = copyDemoIn(src, dir);
      const defaultTitle = path.basename(name, path.extname(name));
      return buildHtmlDemoFence(toRef(name), defaultTitle);
    });
    await editor.edit((eb) => eb.insert(editor.selection.active, blocks.join('\n\n') + '\n'));
    vscode.window.showInformationMessage(`已复制 ${blocks.length} 个 HTML 演示到 demos/${slug}/ 并插入引用`);
    return;
  }

  const rawName = await vscode.window.showInputBox({
    title: '新建空白 HTML 演示',
    prompt: '输入演示文件名(英文小写、数字、连字符或下划线,将自动补 .html)',
    placeHolder: '如: attention-heatmap',
    validateInput: (v) =>
      /^[a-z0-9][a-z0-9-_]*(?:\.html?)?$/i.test(v.trim())
        ? null
        : '文件名须以字母或数字开头,只含字母、数字、连字符或下划线',
  });
  if (!rawName) return;
  const demoTitle = await vscode.window.showInputBox({
    title: '演示标题(可选)',
    prompt: '用于卡片顶栏显示,可直接回车跳过',
    placeHolder: '如: 注意力权重热力图',
  });
  if (demoTitle === undefined) return;

  const fileName = createDemoFile(dir, rawName, demoTitle || undefined);
  const fence = buildHtmlDemoFence(toRef(fileName), demoTitle || undefined);
  await editor.edit((eb) => eb.insert(editor.selection.active, fence + '\n'));
  const action = await vscode.window.showInformationMessage(
    `已创建 demos/${slug}/${fileName} 并插入引用`,
    '打开 HTML 文件',
  );
  if (action === '打开 HTML 文件') {
    await openFile(path.join(dir, fileName));
  }
}

interface ProfilePick extends vscode.QuickPickItem {
  dir?: string;
  browse?: boolean;
}

const PROFILE_REQUIRED = ['site.ts', 'links.ts', 'posts'];

/** 一个目录是不是有效档案:同时包含 site.ts / links.ts / posts/ */
function isProfileDir(dir: string): boolean {
  return PROFILE_REQUIRED.every((p) => fs.existsSync(path.join(dir, p)));
}

/** 扫描工作区根目录往下最多两层,找出所有有效档案目录(跳过依赖/构建/模板内部目录) */
const SCAN_SKIP = new Set(['node_modules', 'dist', 'out', '.git', 'src', 'editor']);
function scanProfiles(root: string): string[] {
  const found: string[] = [];
  const walk = (dir: string, depth: number) => {
    if (depth > 2) return;
    if (isProfileDir(dir)) {
      found.push(dir);
      return; // 档案目录不再向下钻
    }
    if (depth === 2) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (!e.isDirectory() || e.name.startsWith('.') || SCAN_SKIP.has(e.name)) continue;
      walk(path.join(dir, e.name), depth + 1);
    }
  };
  walk(root, 0);
  return found.sort();
}

/** 点击「档案:xxx」→ 快速选择切换当前档案;选择持久化到 workspaceState,重载后仍生效 */
async function switchProfileCommand(
  context: vscode.ExtensionContext,
  refreshAll: () => void,
): Promise<void> {
  const root = workspaceRoot();
  let templateDir = root;
  try {
    templateDir = getTemplateDir();
  } catch {
    /* 模板未识别时按工作区根处理 */
  }
  const showcase = path.join(templateDir, 'src', 'profiles', 'showcase');
  const envDir = process.env.SITE_PROFILE_DIR;

  const items: ProfilePick[] = [];
  for (const dir of scanProfiles(root)) {
    const rel = path.relative(root, dir) || '.';
    const isCurrent = dir === envDir;
    items.push({
      label: `${isCurrent ? '$(check) ' : '$(folder) '} ${path.basename(dir)}`,
      description: isCurrent ? '当前档案' : undefined,
      detail: rel,
      dir,
    });
  }
  if (envDir && !items.some((i) => i.dir === envDir) && fs.existsSync(envDir)) {
    items.push({ label: '$(check) 当前自定义目录', description: '当前档案', detail: envDir, dir: envDir });
  }
  items.push({
    label: '$(package) showcase',
    description: '内置示例档案',
    detail: path.relative(templateDir, showcase),
    dir: showcase,
  });
  items.push({
    label: '$(folder-opened) 选择其他目录…',
    description: '需要包含 site.ts / links.ts / posts/',
    browse: true,
  });

  const picked = await vscode.window.showQuickPick(items, {
    title: '切换档案',
    placeHolder: '扩展读写的文章与配置都来自当前档案;dev server 会在下次启动时跟随',
  });
  if (!picked) return;

  let dir = picked.dir;
  if (picked.browse) {
    const res = await vscode.window.showOpenDialog({
      canSelectFiles: false,
      canSelectFolders: true,
      canSelectMany: false,
      openLabel: '选为档案目录',
    });
    if (!res?.length) return;
    dir = res[0].fsPath;
  }
  if (!dir) return;
  const missing = ['site.ts', 'links.ts', 'posts'].filter((p) => !fs.existsSync(path.join(dir, p)));
  if (missing.length) {
    // 任意目录可初始化为档案:内置骨架只补缺的,已有文件不动
    const answer = await vscode.window.showWarningMessage(
      `「${path.basename(dir)}」还不是档案(缺少 ${missing.join('、')})。初始化为档案?会补齐 site.ts / links.ts / posts/ / images/,已有文件不动`,
      { modal: true },
      '初始化',
    );
    if (answer !== '初始化') return;
    const created = initProfile(dir, path.join(context.extensionPath, 'templates', 'profile'));
    vscode.window.showInformationMessage(`档案骨架已就绪:${created.join('、') || '无需新增'}`);
  }
  process.env.SITE_PROFILE_DIR = dir;
  await context.workspaceState.update('towardsLight.profileDir', dir);
  // 切换即停:旧档案的预览 server 继续跑着必然显示错乱内容,主动停掉;
  // 不自动重启——「起」永远由用户点「启动预览」发起
  let stopped = 0;
  let tpl: string | null = null;
  try {
    tpl = getTemplateDir();
  } catch {
    /* 模板未识别时按全部 server 处理 */
  }
  for (const s of [...listServers()]) {
    if (tpl && s.templateDir !== tpl) continue;
    if (s.profileDir === dir) continue;
    previewLog().appendLine(`[${s.port}] 档案已切换,主动停止旧档案的预览 server`);
    stopServer(s);
    stopped++;
  }
  refreshAll();
  const profile = getProfile();
  const dirName = profile.dir.split(/[\\/]/).pop();
  vscode.window.showInformationMessage(
    `已切换到档案「${dirName}」${stopped ? `,已停止 ${stopped} 个旧档案预览` : ''}。点「启动预览」查看新档案`,
  );
}

/** 手动选择模板目录;校验后持久化 */
async function selectTemplateDirCommand(refreshAll: () => void): Promise<void> {
  const res = await vscode.window.showOpenDialog({
    canSelectFiles: false,
    canSelectFolders: true,
    canSelectMany: false,
    openLabel: '选为模板目录',
  });
  if (!res?.length) return;
  await setTemplateDir(res[0].fsPath);
  refreshAll();
  startJunctionWatch(); // 感知轮询重新锚定到新模板
  vscode.window.showInformationMessage(`模板目录已设为:${res[0].fsPath}`);
}

/** 启动预览:拉起(或复用)当前 模板+档案 组合的 dev server,给出地址 */
async function startPreviewCommand(): Promise<void> {
  const rec = await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: '正在启动 dev server…' },
    () => startPreview(),
  );
  const url = `http://localhost:${rec.port}/`;
  const action = await vscode.window.showInformationMessage(
    `预览已启动:${url}`,
    '在面板中打开',
    '在浏览器打开',
    '复制地址',
  );
  if (action === '在面板中打开') await openSitePreview(rec);
  else if (action === '在浏览器打开') await vscode.env.openExternal(vscode.Uri.parse(url));
  else if (action === '复制地址') await vscode.env.clipboard.writeText(url);
}

export function activate(context: vscode.ExtensionContext): void {
  initUtil(context);
  initAi(context);
  // 上次会话拉起的 dev server 可能已成孤儿,按 PID 账本回收
  reapOrphanServers();
  // 恢复上次选择的档案
  const savedDir = context.workspaceState.get<string>('towardsLight.profileDir');
  if (savedDir && fs.existsSync(path.join(savedDir, 'site.ts'))) {
    process.env.SITE_PROFILE_DIR = savedDir;
  }
  // 指向自检:junction 缺失(并发切换残骸、外部清理)就地补齐;然后挂变更感知
  try {
    const fixed = ensureJunctions();
    if (fixed) previewLog().appendLine(`[self-check] ${fixed}`);
  } catch (e) {
    vscode.window.showWarningMessage(`${(e as Error).message}(可在模板目录手动运行 node scripts/use-profile.mjs)`);
  }
  startJunctionWatch();

  const sidebar = new SidebarProvider();
  const refreshAll = () => {
    sidebar.refresh();
    refreshPostsCenter();
    watchPosts();
  };
  // 刷新防抖:保存一篇文章会同时触发「文档保存」和「文件监视器」,合并成一次;
  // 切编辑器/标签页只走侧栏(文章列表没变时 refresh 内部走指纹缓存的轻路径)
  let sbTimer: ReturnType<typeof setTimeout> | undefined;
  let allTimer: ReturnType<typeof setTimeout> | undefined;
  const scheduleSidebar = () => {
    clearTimeout(sbTimer);
    sbTimer = setTimeout(() => sidebar.refresh(), 120);
  };
  const scheduleAll = () => {
    clearTimeout(allTimer);
    allTimer = setTimeout(refreshAll, 150);
  };
  let watcher: vscode.FileSystemWatcher | undefined;
  function watchPosts(): void {
    watcher?.dispose();
    watcher = undefined;
    try {
      watcher = vscode.workspace.createFileSystemWatcher(
        new vscode.RelativePattern(getProfile().postsDir, '**/*.md'),
      );
      watcher.onDidCreate(scheduleAll);
      watcher.onDidChange(scheduleAll);
      watcher.onDidDelete(scheduleAll);
    } catch {
      /* 工作区未打开时不挂监听 */
    }
  }
  watchPosts();
  // 侧栏属性面板跟随活动编辑器/标签页;保存文章后状态刷新(防抖合并重复触发)
  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor(scheduleSidebar),
    vscode.window.tabGroups.onDidChangeTabGroups(scheduleSidebar),
    vscode.workspace.onDidSaveTextDocument(scheduleAll),
  );

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('towardsLightHome', sidebar, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    sidebar.listenServers(),
    vscode.commands.registerCommand('towardsLight.refreshPosts', () => refreshAll()),
    vscode.commands.registerCommand('towardsLight.switchProfile', guard(() => switchProfileCommand(context, refreshAll))),
    vscode.commands.registerCommand('towardsLight.selectTemplateDir', guard(() => selectTemplateDirCommand(refreshAll))),
    vscode.commands.registerCommand('towardsLight.startPreview', guard(() => startPreviewCommand())),
    vscode.commands.registerCommand('towardsLight.showServerLog', () => previewLog().show()),
    vscode.commands.registerCommand('towardsLight.stopServerAt', (port: number) => {
      const rec = listServers().find((s) => s.port === port);
      if (rec) stopServer(rec);
    }),
    vscode.commands.registerCommand('towardsLight.openPostsCenter', guard(() => openPostsCenter())),
    vscode.commands.registerCommand('towardsLight.publish', guard(() => openPublish())),
    vscode.commands.registerCommand('towardsLight.newPost', guard(() => openNewPostForm(() => refreshAll()))),
    vscode.commands.registerCommand(
      'towardsLight.openPostPreview',
      guard(async () => {
        const file = vscode.window.activeTextEditor?.document.fileName.endsWith('.md')
          ? vscode.window.activeTextEditor?.document.fileName
          : undefined;
        await openPostPreview(file);
      }),
    ),
    vscode.commands.registerCommand('towardsLight.editSiteConfig', guard(() => openSiteConfigForm())),
    vscode.commands.registerCommand('towardsLight.addCategory', guard(() => openCategoryForm())),
    vscode.commands.registerCommand('towardsLight.addLink', guard(() => openLinkForm())),
    vscode.commands.registerCommand('towardsLight.addIcon', guard(() => addIconCommand(context))),
    vscode.commands.registerCommand('towardsLight.aiSettings', guard(() => openSettings())),
    vscode.commands.registerCommand('towardsLight.openSettings', guard(() => openSettings())),
    vscode.commands.registerCommand('towardsLight.insertImage', guard(() => insertImageCommand())),
    vscode.commands.registerCommand('towardsLight.insertHtmlDemo', guard(() => insertHtmlDemoCommand())),
    vscode.commands.registerCommand('towardsLight.openSiteFile', guard(() => openFile(getProfile().siteFile))),
    vscode.commands.registerCommand('towardsLight.openLinksFile', guard(() => openFile(getProfile().linksFile))),
  );

  context.subscriptions.push({
    dispose: () => {
      watcher?.dispose();
      clearTimeout(sbTimer);
      clearTimeout(allTimer);
    },
  });
}

export function deactivate(): void {
  stopJunctionWatch();
  disposeServer();
  disposePreviewLog();
}
