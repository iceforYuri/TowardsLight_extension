import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';

export interface PostMeta {
  file: string;
  slug: string;
  title: string;
  description: string;
  /** YYYY-MM-DD,解析失败为空串 */
  pubDate: string;
  updatedDate: string;
  category: string;
  tags: string[];
  draft: boolean;
  featured: boolean;
  cover?: string;
  coverAlt?: string;
  coverPosition?: string;
  /** frontmatter 解析失败时为 false */
  valid: boolean;
}

function toDateString(v: unknown): string {
  if (v instanceof Date && !Number.isNaN(+v)) return v.toISOString().slice(0, 10);
  return typeof v === 'string' ? v.slice(0, 10) : '';
}

const POST_SKIP_DIRS = new Set(['image', 'demos']);

/** 递归列出文章目录中的 .md 文件(跳过顶层 image/ 与 demos/ 资产目录以及点目录),返回排序后的绝对路径 */
export function walkPostFiles(postsDir: string): string[] {
  if (!fs.existsSync(postsDir)) return [];
  const root = path.resolve(postsDir);
  const out: string[] = [];
  const walk = (dir: string, depth: number) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth === 0 && POST_SKIP_DIRS.has(entry.name)) continue;
        walk(full, depth + 1);
      } else if (entry.isFile() && entry.name.endsWith('.md')) {
        out.push(full);
      }
    }
  };
  walk(root, 0);
  return out.sort();
}

/** 从文章文件路径派生 slug;传 postsDir 时保留子目录相对路径(正斜杠,去 .md) */
export function postSlug(file: string, postsDir?: string): string {
  if (postsDir) {
    const rel = path.relative(path.resolve(postsDir), path.resolve(file));
    if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
      return rel.split(path.sep).join('/').replace(/\.md$/i, '');
    }
  }
  return path.basename(file).replace(/\.md$/i, '');
}

export function parsePost(file: string, postsDir?: string): PostMeta {
  const slug = postSlug(file, postsDir);
  try {
    const { data } = matter.read(file);
    return {
      file,
      slug,
      title: String(data.title ?? slug),
      description: String(data.description ?? ''),
      pubDate: toDateString(data.pubDate),
      updatedDate: toDateString(data.updatedDate),
      category: String(data.category ?? ''),
      tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
      draft: data.draft === true,
      featured: data.featured === true,
      cover: typeof data.cover === 'string' ? data.cover : undefined,
      coverAlt: typeof data.coverAlt === 'string' ? data.coverAlt : undefined,
      coverPosition: typeof data.coverPosition === 'string' ? data.coverPosition : undefined,
      valid: true,
    };
  } catch {
    return {
      file,
      slug,
      title: slug,
      description: '',
      pubDate: '',
      updatedDate: '',
      category: '',
      tags: [],
      draft: false,
      featured: false,
      valid: false,
    };
  }
}

/** 按发布日期倒序列出档案下全部文章 */
export function listPosts(postsDir: string): PostMeta[] {
  return walkPostFiles(postsDir)
    .map((file) => parsePost(file, postsDir))
    .sort((a, b) => (b.pubDate || '').localeCompare(a.pubDate || ''));
}

/** 纯文本可安全裸写则裸写,否则用 YAML 双引号(与 JSON 转义兼容) */
export function yamlScalar(s: string): string {
  const needsQuote =
    s === '' ||
    /^\s|\s$/.test(s) ||
    /:\s|:\s*$/.test(s) ||
    /[#'"\n\r\t\[\]{},&*?|>%@`]/.test(s) ||
    /^[-?:!]/.test(s) ||
    /^(true|false|null|yes|no|on|off|~)$/i.test(s) ||
    /^[-+]?[\d.]+([\s:]|$)/.test(s);
  return needsQuote ? JSON.stringify(s) : s;
}

export interface NewPostInput {
  title: string;
  description: string;
  category: string;
  tags: string[];
  slug: string;
  draft: boolean;
  cover?: string;
  coverAlt?: string;
  coverPosition?: string;
  /** YYYY-MM-DD,缺省取今天 */
  date?: string;
}

export function buildPostContent(input: NewPostInput): string {
  const date = input.date ?? new Date().toISOString().slice(0, 10);
  const tags = input.tags.map((t) => t.trim()).filter(Boolean);
  const lines = [
    '---',
    `title: ${yamlScalar(input.title)}`,
    `description: ${yamlScalar(input.description)}`,
    `pubDate: ${date}`,
    `category: ${yamlScalar(input.category)}`,
    `tags: [${tags.map(yamlScalar).join(', ')}]`,
    `draft: ${input.draft}`,
  ];
  if (input.cover) {
    lines.push(`cover: ${yamlScalar(input.cover)}`);
    if (input.coverAlt) lines.push(`coverAlt: ${yamlScalar(input.coverAlt)}`);
    if (input.coverPosition) lines.push(`coverPosition: ${yamlScalar(input.coverPosition)}`);
  }
  lines.push('---', '', '在这里开始写正文。', '');
  return lines.join('\n');
}

/** 标题 → 文件名建议;中文等非 ASCII 会被剥掉,留给用户手填 */
export function slugify(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

/**
 * 就地更新文章 frontmatter 元数据:逐行改写已知字段,正文与未知字段原样保留。
 * 值为 null 表示删除该字段;标量经 yamlScalar 安全序列化。
 */
export interface PostMetaPatch {
  title?: string;
  description?: string;
  pubDate?: string;
  category?: string;
  tags?: string[];
  draft?: boolean;
  featured?: boolean;
  cover?: string | null;
  coverAlt?: string | null;
  coverPosition?: string | null;
  updatedDate?: string | null;
}

export function updatePostMeta(file: string, patch: PostMetaPatch): void {
  const text = fs.readFileSync(file, 'utf8');
  const nl = text.includes('\r\n') ? '\r\n' : '\n';
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) throw new Error(`${path.basename(file)}: frontmatter 缺失`);
  const lines = m[1].split(/\r?\n/);
  const setLine = (key: string, value: string | null) => {
    const i = lines.findIndex((l) => new RegExp(`^${key}:`).test(l));
    if (i < 0) {
      if (value !== null) lines.push(`${key}: ${value}`);
      return;
    }
    // 旧值可能是块式写法(tags: 后跟若干「- 项」、缩进的折叠标量等),
    // 覆盖/删除时必须把续行一并清掉,否则悬空行会让整个 frontmatter 解析失败
    let j = i + 1;
    while (j < lines.length && (/^\s*-\s/.test(lines[j]) || /^\s+\S/.test(lines[j]))) j++;
    if (value === null) {
      lines.splice(i, j - i);
      return;
    }
    if (j > i + 1) lines.splice(i + 1, j - i - 1);
    lines[i] = `${key}: ${value}`;
  };
  if (patch.title !== undefined) setLine('title', yamlScalar(patch.title));
  if (patch.description !== undefined) setLine('description', yamlScalar(patch.description));
  if (patch.pubDate !== undefined) setLine('pubDate', patch.pubDate);
  if (patch.category !== undefined) setLine('category', yamlScalar(patch.category));
  if (patch.tags !== undefined) setLine('tags', `[${patch.tags.map(yamlScalar).join(', ')}]`);
  if (patch.draft !== undefined) setLine('draft', String(patch.draft));
  if (patch.featured !== undefined) setLine('featured', String(patch.featured));
  if (patch.cover !== undefined) setLine('cover', patch.cover === null ? null : yamlScalar(patch.cover));
  if (patch.coverAlt !== undefined) setLine('coverAlt', patch.coverAlt === null ? null : yamlScalar(patch.coverAlt));
  if (patch.coverPosition !== undefined)
    setLine('coverPosition', patch.coverPosition === null ? null : yamlScalar(patch.coverPosition));
  if (patch.updatedDate !== undefined) setLine('updatedDate', patch.updatedDate);
  fs.writeFileSync(file, text.replace(m[0], `---${nl}${lines.join(nl)}${nl}---`), 'utf8');
}
/**
 * 就地切换 draft 字段:只动 frontmatter 里那一行,其余字节原样保留。
 * 缺 draft 字段时插到 frontmatter 末尾。
 */
export function setPostDraft(file: string, draft: boolean): void {
  const text = fs.readFileSync(file, 'utf8');
  const nl = text.includes('\r\n') ? '\r\n' : '\n';
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) throw new Error(`${path.basename(file)}: frontmatter 缺失`);
  let fm = m[1];
  if (/^draft:.*$/m.test(fm)) {
    fm = fm.replace(/^draft:.*$/m, `draft: ${draft}`);
  } else {
    fm = `${fm.trimEnd()}${nl}draft: ${draft}`;
  }
  fs.writeFileSync(file, text.replace(m[0], `---${nl}${fm}${nl}---`), 'utf8');
}
