/**
 * Commit-context regression: selected files only, including untracked text.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';

const assert = (ok, message) => {
  if (!ok) {
    console.error(`  ✗ ${message}`);
    process.exitCode = 1;
    throw new Error(message);
  }
  console.log(`  ✓ ${message}`);
};

const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'towardslight-git-context-'));
const bundleDir = fs.mkdtempSync(path.join(os.tmpdir(), 'towardslight-git-bundle-'));
try {
  const git = (args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' });
  git(['init', '-q']);
  git(['config', 'user.name', 'Test']);
  git(['config', 'user.email', 'test@example.com']);
  fs.mkdirSync(path.join(repo, 'posts'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'posts/gramma-reading-notes.md'), '# GraMMA\n\nold\n');
  git(['add', '.']);
  git(['commit', '-qm', 'init']);

  fs.writeFileSync(path.join(repo, 'posts/gramma-reading-notes.md'), '# GraMMA\n\nGRAMMA_UNRELATED_EDIT\n');
  fs.writeFileSync(
    path.join(repo, 'posts/memgpt-reading-notes.md'),
    '---\ntitle: MemGPT memory hierarchy\n---\n\nMEMGPT_NEW_ARTICLE_CONTENT\n',
  );

  const outfile = path.join(bundleDir, 'git-context.mjs');
  await esbuild.build({
    entryPoints: [path.resolve(import.meta.dirname, '../src/git.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile,
    logLevel: 'silent',
  });
  const { commit, diffForPrompt, statusFiles } = await import(`${pathToFileURL(outfile).href}?v=${Date.now()}`);

  const selected = diffForPrompt(repo, ['posts/memgpt-reading-notes.md']);
  assert(selected.includes('MEMGPT_NEW_ARTICLE_CONTENT'), '未跟踪的新文章正文进入提示上下文');
  assert(!selected.includes('GRAMMA_UNRELATED_EDIT'), '未勾选的已跟踪改动不会混入提示上下文');

  const both = diffForPrompt(repo, [
    'posts/memgpt-reading-notes.md',
    'posts/gramma-reading-notes.md',
  ]);
  assert(both.includes('MEMGPT_NEW_ARTICLE_CONTENT') && both.includes('GRAMMA_UNRELATED_EDIT'), '同时勾选时两类改动都会纳入');

  // 大量新增 HTML/HTM 演示不应挤掉同篇 Markdown 正文
  const heavyDir = path.join(repo, 'posts', 'demos', 'llm');
  fs.mkdirSync(heavyDir, { recursive: true });
  const bigCss = `.box { color: #123456; padding: 12px; }\n`.repeat(80);
  const demoPaths = [];
  for (let i = 1; i <= 7; i++) {
    const rel = `posts/demos/llm/0${i}-demo.html`;
    fs.writeFileSync(
      path.join(repo, rel),
      `<!doctype html><html><head><title>Demo ${i}</title><style>${bigCss}</style></head><body><h1>Part ${i}</h1><p>Interactive step ${i}</p></body></html>`,
    );
    demoPaths.push(rel);
  }
  const htmRel = 'posts/demos/llm/08-extra.htm';
  fs.writeFileSync(
    path.join(repo, htmRel),
    `<!doctype html><html><head><title>Extra HTM</title></head><body><p>HTM body text</p></body></html>`,
  );
  demoPaths.push(htmRel);
  const articleRel = 'posts/llm-architecture.md';
  fs.writeFileSync(
    path.join(repo, articleRel),
    '---\ntitle: LLM Architecture\n---\n\nMAIN_ARTICLE_KEY_INSIGHT_TOKEN\n',
  );
  const heavyDiff = diffForPrompt(repo, [...demoPaths, articleRel]);
  assert(heavyDiff.includes('MAIN_ARTICLE_KEY_INSIGHT_TOKEN'), '多 HTML 演示时 Markdown 文章正文仍完整保留');
  assert(heavyDiff.includes('Demo 1') && heavyDiff.includes('Extra HTM'), 'HTML 与 .htm 演示标题进入紧凑摘要');

  // 已跟踪的巨大 HTML 改动不得挤掉同步修改的 Markdown diff
  git(['add', 'posts/demos/llm/01-demo.html', 'posts/llm-architecture.md']);
  git(['commit', '-qm', 'add llm']);
  fs.writeFileSync(
    path.join(repo, 'posts/demos/llm/01-demo.html'),
    `<!doctype html><html><head><style>${'.big { margin: 8px; }\n'.repeat(400)}</style></head><body>updated</body></html>`,
  );
  fs.writeFileSync(
    path.join(repo, 'posts/llm-architecture.md'),
    '---\ntitle: LLM Architecture\n---\n\nTRACKED_MD_SECOND_EDIT\n',
  );
  const trackedPairDiff = diffForPrompt(repo, ['posts/demos/llm/01-demo.html', 'posts/llm-architecture.md']);
  assert(trackedPairDiff.includes('TRACKED_MD_SECOND_EDIT'), '已跟踪的大 HTML diff 不会挤掉已跟踪的 Markdown diff');

  // 选择性提交平铺演示文件:只提交选中的文章与 shared.html,保留 other.html
  fs.writeFileSync(path.join(repo, 'posts/guide.md'), '# Guide\n');
  fs.writeFileSync(path.join(repo, 'posts/demos/shared.html'), '<h1>Shared</h1>');
  fs.writeFileSync(path.join(repo, 'posts/demos/other.html'), '<h1>Other</h1>');
  commit(repo, ['posts/guide.md', 'posts/demos/shared.html'], 'feat: add guide and shared demo');
  const remFiles = statusFiles(repo).map((f) => f.file);
  assert(!remFiles.includes('posts/guide.md') && !remFiles.includes('posts/demos/shared.html'), '选中文章与平铺演示已被提交');
  assert(remFiles.includes('posts/demos/other.html'), '未选中的同目录平铺演示保持未提交');

  console.log('\n提交上下文测试通过');
} finally {
  fs.rmSync(repo, { recursive: true, force: true });
  fs.rmSync(bundleDir, { recursive: true, force: true });
}