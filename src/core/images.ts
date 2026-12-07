import fs from 'node:fs';
import path from 'node:path';
import { postSlug } from './frontmatter';

export const IMAGE_EXTS = ['svg', 'png', 'jpg', 'jpeg', 'webp', 'avif', 'gif'] as const;
export const DEMO_EXTS = ['html', 'htm'] as const;

export interface ArticleAssets {
  imageDirs: string[];
  demoDirs: string[];
  demoFiles: string[];
}

function uniqueFileName(destDir: string, base: string, ext: string): string {
  let name = `${base}${ext}`;
  let n = 1;
  while (fs.existsSync(path.join(destDir, name))) {
    n++;
    name = `${base}-${n}${ext}`;
  }
  return name;
}

function copyAssetIn(srcFile: string, destDir: string): string {
  fs.mkdirSync(destDir, { recursive: true });
  const ext = path.extname(srcFile);
  const base = path.basename(srcFile, ext);
  const name = uniqueFileName(destDir, base, ext);
  fs.copyFileSync(srcFile, path.join(destDir, name));
  return name;
}

/**
 * 复制图片进目标目录;撞名自动加 -2/-3 后缀(不覆盖,正文可能正引用旧图)。
 * 返回落盘后的文件名(不含目录)。
 */
export function copyImageIn(srcFile: string, destDir: string): string {
  return copyAssetIn(srcFile, destDir);
}

/** 复制 HTML 演示文件进目标目录;撞名自动加 -2/-3 后缀,返回落盘后的文件名。 */
export function copyDemoIn(srcFile: string, destDir: string): string {
  return copyAssetIn(srcFile, destDir);
}

/**
 * 在目标目录创建一个可独立预览且兼容 TL Demo Kit 的空白交互 HTML 演示模板。
 * 文件名仅保留安全 ASCII characters,撞名自动追加 -2/-3,返回实际落盘文件名。
 */
export function createDemoFile(destDir: string, rawName: string, title?: string): string {
  fs.mkdirSync(destDir, { recursive: true });
  const stripped = path.basename(rawName.trim()).replace(/\.(?:html?|md)$/i, '');
  const base =
    stripped
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^[-_]+|[-_]+$/g, '') || 'demo';
  const name = uniqueFileName(destDir, base, '.html');
  const displayTitle = title?.trim() || base;
  const safeTitle = displayTitle
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const html = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${safeTitle}</title>
    <style>
      :root {
        color-scheme: light dark;
      }
      body {
        margin: 0;
        font-family: var(--blog-font-ui, system-ui, -apple-system, sans-serif);
        color: var(--blog-text, #1f1e1c);
        background: transparent;
      }
      .demo-stage {
        padding: 16px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }
      .demo-title {
        font-size: 13px;
        font-weight: 600;
      }
      @media (prefers-color-scheme: dark) {
        body {
          color: var(--blog-text, #e8e6e1);
        }
      }
    </style>
  </head>
  <body>
    <div class="tl-demo">
      <div class="demo-stage">
        <span class="demo-title">${safeTitle}</span>
        <button type="button" class="tl-btn tl-btn-primary" id="demoAction">计数: 0</button>
      </div>
    </div>
    <script>
      let count = 0;
      const btn = document.getElementById('demoAction');
      btn?.addEventListener('click', () => {
        count += 1;
        btn.textContent = \`计数: \${count}\`;
      });
    </script>
  </body>
</html>
`;
  fs.writeFileSync(path.join(destDir, name), html, 'utf8');
  return name;
}

/** 构造 Markdown `html demo` 外置引用代码块 */
export function buildHtmlDemoFence(ref: string, title?: string): string {
  const cleanRef = ref.trim().replace(/\\/g, '/').replace(/[\r\n"]/g, '');
  const cleanTitle = title?.trim().replace(/[\r\n]+/g, ' ').replace(/"/g, "'");
  const titleAttr = cleanTitle ? ` title="${cleanTitle}"` : '';
  return `\`\`\`html demo src="${cleanRef}"${titleAttr}\n\`\`\``;
}

/** 文章级图片目录:posts/image/<文章名>/ */
export function articleImageDir(postsDir: string, slug: string): string {
  return path.join(postsDir, 'image', slug);
}

/** 文章级 HTML 演示目录:posts/demos/<文章名>/ */
export function articleDemoDir(postsDir: string, slug: string): string {
  return path.join(postsDir, 'demos', slug);
}

/** 文章级 HTML 演示相对引用:./demos/<文章名>/<文件> */
export function articleDemoRef(slug: string, fileName: string): string {
  return `./demos/${slug}/${fileName}`;
}

function isStrictInside(parentDir: string, targetPath: string): boolean {
  const rel = path.relative(path.resolve(parentDir), path.resolve(targetPath));
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function resolveArticleImageDir(articleFile: string, ref: string): string | null {
  let target = ref.trim();
  if (!target || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(target)) return null;
  target = target.split(/[?#]/, 1)[0];
  try {
    target = decodeURIComponent(target);
  } catch {
    return null;
  }
  return path.dirname(path.resolve(path.dirname(articleFile), target));
}

/**
 * 提取 Markdown 中 `html demo` 围栏代码块声明的 `src` 属性。
 * 规则与博客构建插件 remark-html-demo.mjs 对齐:支持 ``` 与 ~~~、双引号/单引号/无引号属性。
 */
export function extractHtmlDemoSrcs(markdown: string): string[] {
  const lines = markdown.split(/\r?\n/);
  const srcs: string[] = [];
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  for (const line of lines) {
    if (!inFence) {
      const open = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
      if (!open) continue;
      const char = open[1][0];
      const info = open[2] ?? '';
      // CommonMark: 反引号围栏的 info 字符串不能再包含反引号
      if (char === '`' && info.includes('`')) continue;
      inFence = true;
      fenceChar = char;
      fenceLen = open[1].length;

      const langMatch = info.match(/^\s*([^\s]+)(?:\s+([\s\S]*))?$/);
      if (langMatch && langMatch[1].toLowerCase() === 'html' && langMatch[2] && /^\s*demo(?:\s+|$)/i.test(langMatch[2])) {
        const rest = langMatch[2].replace(/^\s*demo(?:\s+|$)/i, '');
        const attrRe = /([a-zA-Z_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+))/g;
        let m: RegExpExecArray | null;
        while ((m = attrRe.exec(rest)) !== null) {
          if (m[1].toLowerCase() === 'src') {
            const val = (m[2] ?? m[3] ?? m[4] ?? '').trim();
            if (val) srcs.push(val);
            break;
          }
        }
      }
    } else if (new RegExp(`^ {0,3}${fenceChar}{${fenceLen},}[ \\t]*$`).test(line)) {
      inFence = false;
    }
  }
  return srcs;
}

/** 校验并解析文章引用的外置 .html/.htm 路径;不要求文件存在(删除改动也能选中) */
function resolveArticleDemoFile(postsDir: string, articleFile: string, ref: string): string | null {
  const trimmed = ref.trim();
  if (
    !trimmed ||
    /^(?:https?:)?\/\//i.test(trimmed) ||
    /^(?:data|file|javascript):/i.test(trimmed) ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('\\') ||
    /^[A-Za-z]:/.test(trimmed) ||
    path.isAbsolute(trimmed)
  ) {
    return null;
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    return null;
  }
  if (
    !decoded ||
    decoded.startsWith('/') ||
    decoded.startsWith('\\') ||
    /^[A-Za-z]:/.test(decoded) ||
    path.isAbsolute(decoded)
  ) {
    return null;
  }
  const articleDir = path.dirname(articleFile);
  const absPath = path.resolve(articleDir, decoded);
  if (!isStrictInside(articleDir, absPath) || !isStrictInside(postsDir, absPath)) {
    return null;
  }
  if (!/\.html?$/i.test(absPath)) return null;
  return absPath;
}

/** 提取单篇文章引用的所有合法本地 HTML 演示文件路径(去重) */
export function articleDemoFiles(postsDir: string, articleFile: string): string[] {
  let text = '';
  try {
    text = fs.readFileSync(articleFile, 'utf8');
  } catch {
    return [];
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const src of extractHtmlDemoSrcs(text)) {
    const abs = resolveArticleDemoFile(postsDir, articleFile, src);
    if (!abs) continue;
    const key = abs.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(abs);
  }
  return out;
}

/**
 * Directories that can contain assets for one article.
 * The conventional <slug> directory is retained, and directories referenced by
 * Markdown/HTML images are added so legacy or shortened folder names still work.
 */
export function articleImageDirs(postsDir: string, articleFile: string, cover?: string): string[] {
  const imageRoot = path.resolve(postsDir, 'image');
  const slug = postSlug(articleFile, postsDir);
  const dirs = new Set<string>([articleImageDir(postsDir, slug)]);
  let text = '';
  try {
    text = fs.readFileSync(articleFile, 'utf8');
  } catch {
    return [...dirs];
  }
  const refs: string[] = [];
  for (const m of text.matchAll(/!\[[^\]]*\]\(\s*(?:<([^>]+)>|([^\s)]+))/g)) {
    if (m[1] || m[2]) refs.push(m[1] ?? m[2]);
  }
  for (const m of text.matchAll(/<img\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/gi)) {
    if (m[1] || m[2]) refs.push(m[1] ?? m[2]);
  }
  if (cover) refs.push(cover);
  for (const ref of refs) {
    const dir = resolveArticleImageDir(articleFile, ref);
    if (!dir) continue;
    const rel = path.relative(imageRoot, dir);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) continue;
    dirs.add(dir);
  }
  return [...dirs];
}

/**
 * 解析单篇文章关联的图片目录与 HTML 演示资源:
 * - demoFiles 按精确引用文件收录(避免平铺在 posts/demos/ 下时误选其他文章的演示);
 * - demoDirs 仅收录约定专属目录 posts/demos/<slug>/ 与 posts/demos/ 下的严格子目录。
 */
export function articleAssets(postsDir: string, articleFile: string, cover?: string): ArticleAssets {
  const imageDirs = articleImageDirs(postsDir, articleFile, cover);
  const demoFiles = articleDemoFiles(postsDir, articleFile);
  const demoRoot = path.resolve(postsDir, 'demos');
  const slug = postSlug(articleFile, postsDir);
  const demoDirs = new Set<string>([articleDemoDir(postsDir, slug)]);
  for (const file of demoFiles) {
    const dir = path.dirname(file);
    if (isStrictInside(demoRoot, dir)) {
      demoDirs.add(dir);
    }
  }
  return { imageDirs, demoDirs: [...demoDirs], demoFiles };
}

/**
 * 解析档案内的图片引用到绝对路径(含边界检查,不要求外部传入已解码的路径):
 * - /images/... → 档案 imagesDir
 * - image/... 或 ./image/... → 相对 articleFile 所在目录(缺省 postsDir),要求仍在 postsDir 内
 */
export function resolveProfileImagePath(
  profile: { imagesDir: string | null; postsDir: string },
  ref: string,
  articleFile?: string,
): string | null {
  let target = ref.trim();
  if (!target || /^(?:https?:)?\/\//i.test(target) || /^(?:data|file|javascript):/i.test(target)) {
    return null;
  }
  target = target.split(/[?#]/, 1)[0];
  try {
    target = decodeURIComponent(target);
  } catch {
    return null;
  }
  if (!target) return null;
  if (target.startsWith('/images/')) {
    if (!profile.imagesDir) return null;
    const rel = target.slice('/images/'.length).replace(/^[/\\]+/, '');
    const abs = path.resolve(profile.imagesDir, rel);
    return isStrictInside(profile.imagesDir, abs) ? abs : null;
  }
  const clean = target.replace(/^(?:\.[/\\])+/, '').replace(/\\/g, '/');
  if (clean.startsWith('image/')) {
    const baseDir = articleFile ? path.dirname(articleFile) : profile.postsDir;
    const abs = path.resolve(baseDir, clean);
    return isStrictInside(profile.postsDir, abs) ? abs : null;
  }
  return null;
}

/** 文章级引用(相对文章 .md):image/<文章名>/<文件> */
export function articleImageRef(slug: string, fileName: string): string {
  return `image/${slug}/${fileName}`;
}

/** 站点级引用(junction 服务):/images/<文件> */
export function siteImageRef(fileName: string): string {
  return `/images/${fileName}`;
}
