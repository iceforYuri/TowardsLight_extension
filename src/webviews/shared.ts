import crypto from 'node:crypto';

/**
 * 表单 webview 的公共外壳:CSP + 「拾光集 Studio」设计系统。
 * 视觉 DNA 与博客一致:衬线展示标题、等宽元信息、柔和卡片、低存在感动效;
 * 颜色全部桥接 VS Code 主题变量,跟随编辑器明暗主题。
 */
export function pageShell(title: string, body: string, script: string, cspSource = '', badge = ''): string {
  const nonce = crypto.randomBytes(16).toString('hex');
  const imgSrc = cspSource ? `img-src ${cspSource} data:;` : '';
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; ${imgSrc} style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${title}</title>
<style>
:root {
  --fg: var(--vscode-foreground);
  --bg: var(--vscode-editor-background);
  --muted: color-mix(in srgb, var(--fg) 58%, transparent);
  --faint: color-mix(in srgb, var(--fg) 38%, transparent);
  --line: color-mix(in srgb, var(--fg) 10%, transparent);
  --line-strong: color-mix(in srgb, var(--fg) 18%, transparent);
  --raise: color-mix(in srgb, var(--fg) 3%, transparent);
  --raise-2: color-mix(in srgb, var(--fg) 6%, transparent);
  --accent: var(--vscode-textLink-foreground, #bc6353);
  --accent-soft: color-mix(in srgb, var(--accent) 14%, transparent);
  --focus: var(--vscode-focusBorder, var(--accent));
  --err: var(--vscode-errorForeground, #e05252);
  --ok: var(--vscode-testing-iconPassed, #3fb950);
  --input-bg: var(--vscode-input-background, var(--raise));
  --serif: 'Source Han Serif SC', 'Noto Serif CJK SC', 'Songti SC', Georgia, serif;
  --mono: 'JetBrains Mono', 'IBM Plex Mono', ui-monospace, 'Cascadia Code', Consolas, monospace;
  --sans: var(--vscode-font-family);
  --ease: cubic-bezier(0.22, 1, 0.36, 1);
}
* { box-sizing: border-box; }
html { -webkit-font-smoothing: antialiased; }
body {
  margin: 0; padding: 36px 28px 96px;
  color: var(--fg); background: var(--bg);
  font-family: var(--sans); font-size: 13px; line-height: 1.6;
}
.wrap { max-width: 880px; margin: 0 auto; }

/* ---- 页眉 ---- */
.kicker {
  font-family: var(--mono); font-size: 10.5px; letter-spacing: 0.22em;
  text-transform: uppercase; color: var(--accent); margin-bottom: 10px;
  display: flex; align-items: center; gap: 10px;
}
.kicker::after { content: ''; flex: 0 0 42px; height: 1px; background: var(--accent); opacity: 0.5; }
h1 {
  font-family: var(--serif); font-size: 30px; font-weight: 600;
  line-height: 1.25; letter-spacing: 0.01em; margin: 0 0 8px;
}
.sub { color: var(--muted); font-size: 12.5px; margin: 0 0 30px; }

/* 档案徽章 + 刷新:右上角标明本表单读写哪个档案(打开时锁定),刷新重新读取当前绑定 */
.profile-tools {
  position: fixed; top: 14px; right: 16px; z-index: 50;
  display: flex; align-items: center; gap: 8px;
}
.profile-badge {
  font-family: var(--mono); font-size: 10.5px; letter-spacing: 0.06em;
  color: var(--muted); background: var(--bg);
  border: 1px solid var(--line); border-radius: 999px; padding: 4px 11px;
  display: flex; align-items: center; gap: 6px; opacity: 0.9;
}
.profile-badge::before {
  content: ''; width: 6px; height: 6px; border-radius: 50%;
  background: var(--accent); flex: none;
}
.tool-btn {
  width: 24px; height: 24px; border-radius: 50%; border: 1px solid var(--line);
  background: var(--bg); color: var(--muted); cursor: pointer;
  display: grid; place-items: center; font-size: 13px; line-height: 1;
  transition: color 0.15s ease, border-color 0.15s ease, transform 0.3s var(--ease);
}
.tool-btn:hover { color: var(--accent); border-color: var(--accent); }
.tool-btn:active { transform: rotate(-180deg); }

/* 面板入场:统一淡入轻移(reduced-motion 全局规则已兜底) */
@keyframes page-in { from { opacity: 0; transform: translateY(8px); } }
body { animation: page-in 0.3s var(--ease); }

/* ---- 卡片分区 ---- */
.card {
  border: 1px solid var(--line); border-radius: 12px;
  background: var(--raise); padding: 20px 22px 22px; margin: 0 0 16px;
  animation: rise 0.55s var(--ease) both;
}
.card:nth-of-type(1) { animation-delay: 0.05s; }
.card:nth-of-type(2) { animation-delay: 0.10s; }
.card:nth-of-type(3) { animation-delay: 0.15s; }
.card:nth-of-type(4) { animation-delay: 0.20s; }
.card:nth-of-type(5) { animation-delay: 0.25s; }
.card:nth-of-type(6) { animation-delay: 0.30s; }
@keyframes rise {
  from { opacity: 0; transform: translateY(14px); }
  to { opacity: 1; transform: none; }
}
.card-head { display: flex; align-items: baseline; gap: 12px; margin: 0 0 16px; }
.card-idx {
  font-family: var(--mono); font-size: 11px; color: var(--accent);
  letter-spacing: 0.08em; flex: none;
}
.card-title { font-family: var(--serif); font-size: 16.5px; font-weight: 600; margin: 0; }
.card-hint { font-size: 11.5px; color: var(--faint); margin: 2px 0 0; }

/* ---- 字段 ---- */
label.f {
  display: block; margin: 16px 0 6px;
  font-size: 11px; font-weight: 600; letter-spacing: 0.1em;
  color: var(--muted); text-transform: uppercase;
}
.card label.f:first-of-type { margin-top: 0; }
label.f .req { color: var(--err); text-transform: none; letter-spacing: 0; }
input[type=text], input[type=url], input[type=search], input[type=password], input[type=number], textarea, select {
  width: 100%; padding: 7px 10px; font: inherit;
  color: var(--vscode-input-foreground, var(--fg));
  background: var(--input-bg);
  border: 1px solid var(--vscode-input-border, var(--line)); border-radius: 7px;
  transition: border-color 0.18s var(--ease), box-shadow 0.18s var(--ease);
}
input:hover, textarea:hover, select:hover { border-color: var(--line-strong); }
input:focus-visible, textarea:focus-visible, select:focus-visible {
  outline: none; border-color: var(--focus);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--focus) 22%, transparent);
}
textarea { resize: vertical; min-height: 58px; }
select { appearance: none; background-image: linear-gradient(45deg, transparent 50%, var(--muted) 50%), linear-gradient(135deg, var(--muted) 50%, transparent 50%); background-position: calc(100% - 16px) 55%, calc(100% - 11px) 55%; background-size: 5px 5px; background-repeat: no-repeat; padding-right: 30px; }
.row { display: flex; gap: 14px; }
.row > div { flex: 1; min-width: 0; }
.hint { color: var(--faint); font-size: 11.5px; margin-top: 5px; font-family: var(--mono); letter-spacing: 0.01em; }

/* ---- 分段选择器 ---- */
.seg { display: flex; gap: 4px; padding: 3px; border: 1px solid var(--line); border-radius: 9px; background: color-mix(in srgb, var(--fg) 4%, transparent); width: fit-content; max-width: 100%; flex-wrap: wrap; }
.seg button {
  display: flex; align-items: center; gap: 7px;
  padding: 5px 13px; font: inherit; font-size: 12.5px; cursor: pointer;
  border: 0; border-radius: 6px; background: transparent; color: var(--muted);
  transition: background 0.18s var(--ease), color 0.18s var(--ease), transform 0.12s var(--ease);
}
.seg button:hover { color: var(--fg); }
.seg button:active { transform: scale(0.96); }
.seg button.sel {
  background: color-mix(in srgb, var(--fg) 10%, transparent); color: var(--fg);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.18), 0 0 0 1px var(--line-strong);
}
.seg .dot { width: 7px; height: 7px; border-radius: 50%; flex: none; }
.seg svg { width: 13px; height: 13px; stroke: currentColor; fill: none; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; flex: none; }

/* ---- check-card ---- */
.checks { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 16px; }
.checks.one { grid-template-columns: 1fr; }
.check-card {
  display: flex; align-items: center; gap: 10px; padding: 10px 13px;
  border: 1px solid var(--line); border-radius: 9px; cursor: pointer;
  transition: border-color 0.18s var(--ease), background 0.18s var(--ease);
  user-select: none; margin: 0; text-transform: none; letter-spacing: 0; font-size: 12.5px; font-weight: 400; color: var(--fg);
}
.check-card:hover { border-color: var(--line-strong); }
.check-card input { position: absolute; opacity: 0; pointer-events: none; }
.check-card .box {
  width: 16px; height: 16px; border-radius: 5px; flex: none;
  border: 1.5px solid var(--line-strong); display: grid; place-items: center;
  transition: background 0.18s var(--ease), border-color 0.18s var(--ease);
}
.check-card .box svg { width: 11px; height: 11px; stroke: var(--vscode-button-foreground, #fff); stroke-width: 3; fill: none; opacity: 0; transform: scale(0.4); transition: opacity 0.15s var(--ease), transform 0.2s var(--ease); }
.check-card:has(input:checked) { border-color: var(--accent); background: var(--accent-soft); }
.check-card:has(input:checked) .box { background: var(--accent); border-color: var(--accent); }
.check-card:has(input:checked) .box svg { opacity: 1; transform: none; }
.check-card:has(input:focus-visible) { box-shadow: 0 0 0 3px color-mix(in srgb, var(--focus) 22%, transparent); }

/* ---- 图片字段 + 缩略图 ---- */
.imgrow { display: flex; gap: 8px; align-items: center; }
.imgrow .grow { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.thumb {
  width: 44px; height: 44px; border-radius: 8px; flex: none;
  border: 1px solid var(--line); background: color-mix(in srgb, var(--fg) 5%, transparent);
  display: grid; place-items: center; overflow: hidden;
  transition: border-color 0.18s var(--ease), opacity 0.3s var(--ease);
}
.thumb img { width: 100%; height: 100%; object-fit: cover; display: block; opacity: 0; transition: opacity 0.3s var(--ease); }
.thumb img.on { opacity: 1; }
.thumb svg { width: 17px; height: 17px; stroke: var(--faint); stroke-width: 1.6; fill: none; }
.thumb.has { border-color: var(--line-strong); }

/* ---- 图标选择器 ---- */
.icon-grid {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(40px, 1fr)); gap: 5px;
  margin-top: 8px; max-height: 236px; overflow-y: auto; padding: 8px;
  border: 1px solid var(--line); border-radius: 9px;
  background: color-mix(in srgb, var(--fg) 2%, transparent);
}
.icon-cell {
  display: flex; align-items: center; justify-content: center; aspect-ratio: 1;
  border-radius: 7px; cursor: pointer; border: 1px solid transparent; color: var(--muted);
  transition: transform 0.16s var(--ease), border-color 0.16s var(--ease), background 0.16s var(--ease), color 0.16s var(--ease);
}
.icon-cell:hover { border-color: var(--line-strong); color: var(--fg); transform: scale(1.14); background: var(--raise-2); }
.icon-cell.sel { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); transform: scale(1.06); }
.icon-cell svg { width: 19px; height: 19px; }

/* ---- 色板 ---- */
.tones { display: flex; gap: 10px; margin-top: 6px; }
.tone {
  flex: 1; display: flex; align-items: center; gap: 11px; padding: 11px 13px;
  border-radius: 9px; cursor: pointer; border: 1px solid var(--line);
  transition: border-color 0.18s var(--ease), background 0.18s var(--ease), transform 0.12s var(--ease);
}
.tone:hover { border-color: var(--line-strong); }
.tone:active { transform: scale(0.98); }
.tone.sel { border-color: var(--accent); background: var(--accent-soft); }
.tone .sw { width: 26px; height: 26px; border-radius: 8px; flex: none; box-shadow: inset 0 0 0 1px rgba(0,0,0,0.12); }
.tone .tn { font-family: var(--mono); font-size: 12px; }
.tone .th { display: block; font-size: 11px; color: var(--faint); font-family: var(--sans); }

/* ---- 实时预览胶囊 ---- */
.preview-chip {
  display: inline-flex; align-items: center; gap: 8px; margin-top: 14px;
  padding: 7px 14px 7px 9px; border-radius: 999px;
  border: 1px solid var(--line-strong); background: var(--vscode-editor-background, var(--bg));
  font-size: 12.5px; transition: border-color 0.2s var(--ease), box-shadow 0.2s var(--ease);
}
.preview-chip svg { width: 15px; height: 15px; }
.preview-chip .pc-name { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* ---- 反馈与动作 ---- */
.error {
  color: var(--err); margin: 14px 0 0; display: none; font-size: 12.5px;
  padding: 9px 13px; border: 1px solid color-mix(in srgb, var(--err) 35%, transparent);
  border-radius: 8px; background: color-mix(in srgb, var(--err) 8%, transparent);
}
.error.shake { animation: shake 0.4s var(--ease); }
@keyframes shake {
  0%, 100% { transform: none; }
  25% { transform: translateX(-5px); }
  50% { transform: translateX(4px); }
  75% { transform: translateX(-2px); }
}
.actions { margin-top: 26px; display: flex; gap: 12px; align-items: center; }
button.primary {
  position: relative; padding: 9px 26px; font: inherit; font-weight: 600; cursor: pointer;
  border: 0; border-radius: 8px; overflow: hidden;
  background: var(--vscode-button-background); color: var(--vscode-button-foreground);
  transition: transform 0.15s var(--ease), box-shadow 0.2s var(--ease), background 0.18s var(--ease), opacity 0.2s;
}
button.primary:hover { background: var(--vscode-button-hoverBackground); transform: translateY(-1px); box-shadow: 0 6px 18px rgba(0, 0, 0, 0.22); }
button.primary:active { transform: translateY(0) scale(0.98); box-shadow: none; }
button.primary:disabled { opacity: 0.55; cursor: default; transform: none; box-shadow: none; }
button.small {
  padding: 6px 13px; font: inherit; font-size: 12px; cursor: pointer; border: 0; border-radius: 7px; white-space: nowrap;
  background: var(--vscode-button-secondaryBackground, var(--raise-2));
  color: var(--vscode-button-secondaryForeground, var(--fg));
  transition: background 0.18s var(--ease), transform 0.12s var(--ease);
}
button.small:hover { background: var(--vscode-button-secondaryHoverBackground, color-mix(in srgb, var(--fg) 12%, transparent)); }
button.small:active { transform: scale(0.96); }
button.small.danger { color: var(--err); }
button.small.danger:hover { background: color-mix(in srgb, var(--err) 14%, transparent); }
button.small:disabled { opacity: 0.45; cursor: default; transform: none; }
.toast {
  position: fixed; right: 18px; bottom: 18px; z-index: 9;
  display: flex; align-items: center; gap: 9px;
  padding: 10px 17px 10px 12px; border-radius: 10px; font-size: 12.5px;
  background: var(--vscode-editor-background, var(--bg)); color: var(--fg);
  border: 1px solid color-mix(in srgb, var(--ok) 45%, transparent);
  box-shadow: 0 12px 34px rgba(0, 0, 0, 0.3);
  opacity: 0; transform: translateY(12px) scale(0.97); pointer-events: none;
  transition: opacity 0.3s var(--ease), transform 0.35s var(--ease);
}
.toast.on { opacity: 1; transform: none; }
.toast svg { width: 15px; height: 15px; stroke: var(--ok); stroke-width: 2.4; fill: none; }

/* ---- 链接管理 ---- */
.lm-ghead { display: flex; align-items: baseline; gap: 10px; margin: 26px 0 4px; cursor: grab; }
.lm-section.dragging .lm-ghead { cursor: grabbing; }
.main > .lm-ghead:first-child { margin-top: 0; }
.lm-ghead h2 { font-family: var(--serif); font-size: 17px; font-weight: 600; margin: 0; }
.lm-gid { font-family: var(--mono); font-size: 11px; color: var(--faint); }
.lm-tone { width: 8px; height: 8px; border-radius: 50%; flex: none; align-self: center; }

/* 分组整色(与站点的组件级着色同一套):标题/圆点/图标徽章/行边框归入组色,容器保持中性 */
.lm-section[data-tone='accent'] { --gt: #bc6353; }
.lm-section[data-tone='contrast'] { --gt: #5d827a; }
.lm-section[data-tone='steel'] { --gt: #3472a1; }
.lm-section[data-tone] .lm-ghead h2 { color: var(--gt); }
.lm-section[data-tone] .lm-gid { color: color-mix(in srgb, var(--gt) 70%, var(--faint)); }
.lm-section[data-tone] .lm-rows { border-color: color-mix(in srgb, var(--gt) 32%, var(--line)); }
.lm-section[data-tone] .lm-row { border-top-color: color-mix(in srgb, var(--gt) 22%, var(--line)); }
.lm-section[data-tone] .lm-row:hover { background: color-mix(in srgb, var(--gt) 7%, transparent); }
.lm-section[data-tone] .lm-ico { background: color-mix(in srgb, var(--gt) 13%, transparent); color: var(--gt); }
.lm-section[data-tone] .lm-add:hover { color: var(--gt); border-color: var(--gt); }
.lm-gops { margin-left: auto; display: flex; gap: 4px; }
.lm-gdesc { font-size: 12px; color: var(--muted); margin: 0 0 10px; }
.lm-rows { border: 1px solid var(--line); border-radius: 12px; background: var(--raise); }
.lm-row { display: flex; align-items: center; gap: 12px; padding: 10px 14px; border-top: 1px solid var(--line); transition: background 0.15s var(--ease); }
.lm-row:first-child { border-top: 0; }
.lm-row:hover { background: var(--raise-2); }
.lm-ico { width: 30px; height: 30px; border-radius: 8px; display: grid; place-items: center; background: color-mix(in srgb, var(--fg) 6%, transparent); color: var(--muted); flex: none; }
.lm-ico svg { width: 15px; height: 15px; }
.lm-main { flex: 1; min-width: 0; }
.lm-title { font-size: 13px; font-weight: 600; display: flex; gap: 7px; align-items: center; }
.lm-desc { font-size: 12px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 1px; }
.lm-meta { font-family: var(--mono); font-size: 11px; color: var(--faint); flex: none; max-width: 34%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lm-badge { font-size: 10px; padding: 1px 7px; border-radius: 99px; border: 1px solid var(--line-strong); color: var(--muted); font-family: var(--mono); flex: none; }
.lm-badge.feat { color: var(--accent); border-color: color-mix(in srgb, var(--accent) 45%, transparent); background: var(--accent-soft); }
.lm-badge.home { color: #3472a1; border-color: color-mix(in srgb, #3472a1 45%, transparent); background: color-mix(in srgb, #3472a1 10%, transparent); }
.lm-ops { display: flex; gap: 2px; opacity: 0; transition: opacity 0.15s var(--ease); flex: none; }
.lm-row:hover .lm-ops, .lm-ops:focus-within { opacity: 1; }
.lm-ops button { border: 0; background: transparent; color: var(--muted); cursor: pointer; width: 26px; height: 26px; border-radius: 6px; font-size: 12.5px; display: grid; place-items: center; transition: background 0.15s, color 0.15s; }
.lm-ops button:hover { background: var(--raise); color: var(--fg); }
.lm-ops button:disabled { opacity: 0.3; cursor: default; }
.lm-ops button.armed { color: var(--vscode-button-foreground, #fff); background: var(--err); width: auto; padding: 0 9px; }
.lm-empty { padding: 14px; font-size: 12px; color: var(--faint); text-align: center; }
.lm-add { border: 1px dashed var(--line-strong); background: transparent; border-radius: 12px; width: 100%; padding: 9px; color: var(--muted); cursor: pointer; margin-top: 10px; font: inherit; font-size: 12.5px; transition: color 0.18s var(--ease), border-color 0.18s var(--ease); }
.lm-add:hover { color: var(--accent); border-color: var(--accent); }
.lm-editor { border: 1px solid color-mix(in srgb, var(--accent) 55%, transparent); border-radius: 12px; padding: 16px 18px; margin: 10px 0; background: var(--raise); animation: rise 0.3s var(--ease); }
.lm-editor .icon-grid { max-height: 150px; }
.lm-ghead { cursor: grab; border-radius: 8px; padding: 2px 6px; margin-left: -6px; transition: background 0.15s var(--ease); }
.lm-ghead:active { cursor: grabbing; }
.lm-ghead:hover { background: var(--raise); }
.lm-ghead .drag-hint { opacity: 0; color: var(--faint); font-size: 11px; transition: opacity 0.15s; align-self: center; }
.lm-ghead:hover .drag-hint { opacity: 1; }
.lm-section.dragging { opacity: 0.35; }
.lm-section.drop-before { box-shadow: 0 -2px 0 0 var(--accent); }
.lm-section.drop-after { box-shadow: 0 2px 0 0 var(--accent); }
.lm-section.drop-before, .lm-section.drop-after { background: var(--accent-soft); border-radius: 6px; }
.toc .cnt { margin-left: auto; font-family: var(--mono); font-size: 10px; opacity: 0.6; }
.toc .toc-new { color: var(--faint); border: 0; background: none; font: inherit; font-size: 12px; cursor: pointer; text-align: left; display: flex; padding: 6px 11px; border-radius: 7px; width: 100%; }
.toc .toc-new:hover { color: var(--accent); background: var(--raise-2); }

/* ---- 左侧目录(长表单) ---- */
html { scroll-behavior: smooth; }
.layout { display: flex; gap: 26px; align-items: flex-start; }
.main { flex: 1; min-width: 0; }
.toc { position: sticky; top: 20px; flex: 0 0 150px; padding-top: 2px; animation: rise 0.55s var(--ease) both; }
.toc a {
  display: flex; align-items: baseline; gap: 8px; padding: 6px 11px; margin: 2px 0;
  border-radius: 7px; border-left: 2px solid transparent;
  color: var(--muted); text-decoration: none; font-size: 12px;
  transition: color 0.18s var(--ease), background 0.18s var(--ease), border-color 0.18s var(--ease);
}
.toc a .ti { font-family: var(--mono); font-size: 10px; opacity: 0.55; }
.toc a:hover { color: var(--fg); background: var(--raise-2); }
.toc a.on { color: var(--accent); border-left-color: var(--accent); background: var(--accent-soft); }
@media (max-width: 780px) { .toc { display: none; } }

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; }
  html { scroll-behavior: auto; }
}
</style>
</head>
<body>
${badge ? `<div class="profile-tools"><button class="tool-btn" id="__refresh" title="刷新:重新读取当前绑定档案" aria-label="刷新">↻</button><div class="profile-badge" title="本表单的读取与保存都作用于该档案(打开时锁定);在侧边栏「档案」行切换绑定">档案:${badge}</div></div>` : ''}
<div class="wrap">
${body}
</div>
<div class="toast" id="toast"><svg viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg><span id="toastText"></span></div>
<script nonce="${nonce}">
${script}
${badge ? `document.getElementById('__refresh').addEventListener('click', () => vscode.postMessage({ type: 'refresh' }));` : ''}
</script>
</body>
</html>`;
}

/** webview 通用脚本头:acquireVsCodeApi + 收发辅助 + 表单状态持久化 + 缩略图/反馈工具 */
export const SCRIPT_PREAMBLE = `
const vscode = acquireVsCodeApi();
const $ = (id) => document.getElementById(id);
let toastTimer = 0;
function toast(text) {
  $('toastText').textContent = text;
  $('toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('on'), 2400);
}
function showError(text) {
  const el = $('error');
  el.textContent = text;
  el.style.display = text ? 'block' : 'none';
  el.classList.remove('shake');
  if (text) requestAnimationFrame(() => el.classList.add('shake'));
}
// 表单状态持久化:输入即存,面板被重建(Reload Window 等)后恢复。
// __fp 是文件值指纹,由表单在 init 时写入;文件在别处变动后指纹失配,草稿作废
function collectState() {
  const state = {};
  document.querySelectorAll('input[id], textarea[id], select[id]').forEach((el) => {
    state[el.id] = el.type === 'checkbox' ? el.checked : el.value;
  });
  const prev = vscode.getState();
  if (prev && prev.__fp) state.__fp = prev.__fp;
  return state;
}
function restoreState() {
  const state = vscode.getState();
  if (!state) return;
  for (const [id, val] of Object.entries(state)) {
    if (id.startsWith('__')) continue;
    const el = $(id);
    if (el) el[el.type === 'checkbox' ? 'checked' : 'value'] = val;
  }
  document.querySelectorAll('input[id], textarea[id], select[id]').forEach((el) => {
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
// 指纹守卫:state 与当前文件值同代才恢复,否则清掉(返回是否恢复)
function restoreStateIfFresh(fp) {
  const state = vscode.getState();
  if (state && state.__fp === fp) {
    restoreState();
    return true;
  }
  if (state) vscode.setState({ __fp: fp });
  return false;
}
document.addEventListener('input', () => vscode.setState(collectState()));
document.addEventListener('change', () => vscode.setState(collectState()));
restoreState();

// 图片缩略图:输入防抖 300ms 后请宿主解析为 webview URI
const THUMB_PLACEHOLDER = '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/></svg>';
const thumbTimers = {};
function setThumb(field, uri) {
  const t = document.querySelector('[data-thumb-for="' + field + '"]');
  if (!t) return;
  if (uri) {
    t.innerHTML = '';
    const img = document.createElement('img');
    img.alt = '';
    img.onload = () => { img.classList.add('on'); t.classList.add('has'); };
    img.onerror = () => { t.innerHTML = THUMB_PLACEHOLDER; t.classList.remove('has'); };
    img.src = uri;
    t.appendChild(img);
  } else {
    t.innerHTML = THUMB_PLACEHOLDER;
    t.classList.remove('has');
  }
}
function bindThumb(field) {
  const el = $(field);
  if (!el) return;
  const ask = () => {
    const v = el.value.trim();
    if (v) vscode.postMessage({ type: 'resolveImage', field, value: v });
    else setThumb(field, null);
  };
  el.addEventListener('input', () => {
    clearTimeout(thumbTimers[field]);
    thumbTimers[field] = setTimeout(ask, 300);
  });
  ask();
}
window.addEventListener('message', (e) => {
  const msg = e.data;
  if (msg.type === 'imageUri') setThumb(msg.field, msg.uri);
});
`;

/** 图片输入行:输入框 + 「选择图片…」按钮 + 缩略图(data-thumb-for 与 field 对应) */
export function imageRowHtml(field: string, placeholder: string, pickable = true): string {
  return `
<div class="imgrow">
  <div class="thumb" data-thumb-for="${field}"></div>
  <div class="grow"><input type="text" id="${field}" placeholder="${placeholder}"></div>
  ${pickable ? `<button class="small pick" data-field="${field}">选择图片…</button>` : ''}
</div>`;
}

/**
 * 图标选择器:需要页面里有 #iconSearch(输入框)、#iconGrid(容器)、#iconValue(隐藏 input),
 * 图标数据通过 init 消息的 icons 字段([{name, body}])注入。
 */
export const ICON_PICKER_SCRIPT = `
let icons = [];
let selectedIcon = '';
function svgOf(body) {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + body + '</svg>';
}
function renderIcons() {
  const filter = $('iconSearch').value.trim().toLowerCase();
  const grid = $('iconGrid');
  grid.innerHTML = '';
  let shown = 0;
  for (const ic of icons) {
    if (filter && !ic.name.includes(filter)) continue;
    shown++;
    const cell = document.createElement('div');
    cell.className = 'icon-cell' + (ic.name === selectedIcon ? ' sel' : '');
    cell.title = ic.name;
    cell.innerHTML = svgOf(ic.body);
    cell.addEventListener('click', () => {
      selectedIcon = ic.name;
      $('iconValue').value = ic.name;
      $('iconValue').dispatchEvent(new Event('input', { bubbles: true }));
      renderIcons();
      if (typeof onIconChange === 'function') onIconChange();
    });
    grid.appendChild(cell);
  }
  const count = $('iconCount');
  if (count) count.textContent = filter ? shown + ' / ' + icons.length : icons.length + ' 个图标';
}
$('iconSearch').addEventListener('input', renderIcons);
`;

export const ICON_PICKER_HTML = `
<label class="f">图标</label>
<div class="imgrow">
  <div class="grow"><input type="text" id="iconSearch" placeholder="搜索图标名…"></div>
  <span class="hint" id="iconCount" style="margin:0;align-self:center"></span>
</div>
<input type="hidden" id="iconValue">
<div class="icon-grid" id="iconGrid"></div>
`;

/** 卡片分区外壳:序号 + 标题 + 可选说明;id 供目录锚点 */
export function cardHtml(id: string, idx: string, title: string, hint: string, inner: string): string {
  return `
<section class="card" id="${id}">
  <div class="card-head">
    <span class="card-idx">${idx}</span>
    <div>
      <h2 class="card-title">${title}</h2>
      ${hint ? `<p class="card-hint">${hint}</p>` : ''}
    </div>
  </div>
  ${inner}
</section>`;
}

/**
 * 下拉选择器(替代原生 datalist,原生弹层是 Chromium 默认样式,与 Studio 视觉不搭)。
 * 变量全部带兜底,侧栏(自有变量表)与 pageShell 表单都能用。
 */
export const COMBO_CSS = `
.combo { position: relative; }
.combo-box { display: flex; flex-wrap: wrap; gap: 5px; align-items: center;
  padding: 4px 8px; min-height: 33px; cursor: text;
  color: var(--vscode-input-foreground, var(--fg));
  background: var(--input-bg, var(--raise));
  border: 1px solid var(--vscode-input-border, var(--line)); border-radius: 7px;
  transition: border-color 0.18s var(--ease, ease), box-shadow 0.18s var(--ease, ease); }
.combo-box:hover { border-color: var(--line-strong); }
.combo-box:focus-within { border-color: var(--focus, var(--accent));
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--focus, var(--accent)) 22%, transparent); }
.chip { display: inline-flex; align-items: center; gap: 3px;
  padding: 1px 4px 1px 9px; border-radius: 99px; font-size: 11.5px; line-height: 1.7;
  background: var(--accent-soft); color: var(--accent);
  border: 1px solid color-mix(in srgb, var(--accent) 30%, transparent); }
.chip button { border: 0; background: transparent; color: inherit; cursor: pointer;
  padding: 0 2px; font: inherit; font-size: 13px; line-height: 1; border-radius: 50%; opacity: 0.7; }
.chip button:hover { opacity: 1; }
input.combo-in { flex: 1; min-width: 72px; width: auto !important; border: 0 !important;
  background: transparent !important; box-shadow: none !important; padding: 2px 0 !important; }
.combo-drop { position: absolute; left: 0; right: 0; top: calc(100% + 4px); z-index: 30;
  max-height: 210px; overflow-y: auto; padding: 4px;
  background: var(--vscode-editor-background, var(--bg));
  border: 1px solid var(--line-strong); border-radius: 9px;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.28); display: none; }
.combo.open .combo-drop { display: block; }
.combo-item { display: flex; align-items: center; gap: 8px; padding: 6px 10px;
  border-radius: 6px; cursor: pointer; font-size: 12.5px; }
.combo-item .plus { color: var(--accent); font-family: var(--mono, monospace); font-size: 11px; flex: none; }
.combo-item:hover, .combo-item.hot { background: var(--accent-soft); }
.combo-item.hot { color: var(--accent); }
.combo-empty { padding: 8px 10px; color: var(--faint); font-size: 12px; }
`;

/**
 * 下拉选择器行为。comboSingle(分类):input 本身即值,下拉给已有选项,输入新名称合法;
 * comboMulti(标签):chips + 输入框,值镜像到 hidden input(逗号分隔,兼容既有提交与状态持久化),
 * 外部改写 hidden(状态恢复/表单填充)时自动重建 chips。
 */
export const COMBO_SCRIPT = `
function __esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
}
function comboSingle(input, drop, getOptions) {
  const wrap = input.closest('.combo');
  let list = [];
  let hot = -1;
  function close() { wrap.classList.remove('open'); }
  function isOpen() { return wrap.classList.contains('open'); }
  function updateHot() {
    drop.querySelectorAll('.combo-item').forEach((el, i) => el.classList.toggle('hot', i === hot));
  }
  function render(showAll = false) {
    const q = showAll ? '' : input.value.trim();
    const all = getOptions();
    list = all.filter((t) => !q || t.toLowerCase().indexOf(q.toLowerCase()) >= 0).slice(0, 60)
      .map((t) => ({ value: t, isNew: false }));
    if (q && all.indexOf(q) < 0) list.unshift({ value: q, isNew: true });
    hot = list.length ? 0 : -1;
    drop.innerHTML = list.length ? '' : '<div class="combo-empty">没有可选项,直接输入新名称</div>';
    list.forEach((o, i) => {
      const el = document.createElement('div');
      el.className = 'combo-item';
      el.innerHTML = (o.isNew ? '<span class="plus">新建</span>' : '') + '<span>' + __esc(o.value) + '</span>';
      el.addEventListener('mousedown', (e) => { e.preventDefault(); pick(i); });
      drop.appendChild(el);
    });
    updateHot();
  }
  function open(showAll = false) { render(showAll); wrap.classList.add('open'); }
  function pick(i) {
    const o = list[i];
    if (!o) return;
    input.value = o.value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    close();
  }
  input.setAttribute('autocomplete', 'off');
  input.addEventListener('focus', () => open(true));
  input.addEventListener('input', (e) => { if (e.isTrusted) { isOpen() ? render() : open(); } });
  input.addEventListener('blur', () => setTimeout(close, 100));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen()) return open(true);
      if (!list.length) return;
      hot = (hot + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
      updateHot();
    } else if (e.key === 'Enter') {
      if (isOpen() && hot >= 0) { e.preventDefault(); pick(hot); }
      else close();
    } else if (e.key === 'Escape') {
      close();
    }
  });
}
function comboMulti(box, input, drop, hidden, getOptions) {
  const wrap = box.closest('.combo');
  let items = [];
  let list = [];
  let hot = -1;
  function close() { wrap.classList.remove('open'); }
  function isOpen() { return wrap.classList.contains('open'); }
  function updateHot() {
    drop.querySelectorAll('.combo-item').forEach((el, i) => el.classList.toggle('hot', i === hot));
  }
  function syncHidden() {
    const v = items.join(', ');
    if (hidden.value !== v) {
      hidden.value = v;
      hidden.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
  function renderChips() {
    box.querySelectorAll('.chip').forEach((c) => c.remove());
    items.forEach((t, i) => {
      const chip = document.createElement('span');
      chip.className = 'chip';
      const label = document.createElement('span');
      label.textContent = t;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = '×';
      btn.setAttribute('aria-label', '移除 ' + t);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        items.splice(i, 1);
        renderChips(); syncHidden(); render();
        input.focus();
      });
      chip.appendChild(label);
      chip.appendChild(btn);
      box.insertBefore(chip, input);
    });
  }
  function render() {
    const q = input.value.trim();
    const all = getOptions();
    list = all.filter((t) => items.indexOf(t) < 0 && (!q || t.toLowerCase().indexOf(q.toLowerCase()) >= 0))
      .slice(0, 60).map((t) => ({ value: t, isNew: false }));
    if (q && all.indexOf(q) < 0 && items.indexOf(q) < 0) list.unshift({ value: q, isNew: true });
    hot = list.length ? 0 : -1;
    drop.innerHTML = list.length ? '' : '<div class="combo-empty">没有可选项</div>';
    list.forEach((o, i) => {
      const el = document.createElement('div');
      el.className = 'combo-item';
      el.innerHTML = (o.isNew ? '<span class="plus">新建</span>' : '') + '<span>' + __esc(o.value) + '</span>';
      el.addEventListener('mousedown', (e) => { e.preventDefault(); pick(i); });
      drop.appendChild(el);
    });
    updateHot();
  }
  function open() { render(); wrap.classList.add('open'); }
  function add(v) {
    v = v.trim();
    input.value = '';
    if (v && items.indexOf(v) < 0) {
      items.push(v);
      renderChips(); syncHidden();
    }
    render();
  }
  function pick(i) {
    const o = list[i];
    if (o) add(o.value);
    input.focus();
  }
  box.addEventListener('mousedown', (e) => { if (e.target === box) { e.preventDefault(); input.focus(); } });
  input.addEventListener('focus', open);
  input.addEventListener('input', (e) => { if (e.isTrusted) { isOpen() ? render() : open(); } });
  input.addEventListener('blur', () => setTimeout(close, 100));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen()) return open();
      if (!list.length) return;
      hot = (hot + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
      updateHot();
    } else if (e.key === 'Enter' || e.key === ',' || e.key === '，') {
      e.preventDefault();
      if (isOpen() && hot >= 0 && list[hot]) pick(hot);
      else add(input.value);
    } else if (e.key === 'Backspace' && !input.value && items.length) {
      items.pop(); renderChips(); syncHidden(); render();
    } else if (e.key === 'Escape') {
      close();
    }
  });
  hidden.addEventListener('input', () => {
    const arr = hidden.value.split(/[,\\uFF0C]/).map((s) => s.trim()).filter(Boolean);
    if (arr.join(', ') !== items.join(', ')) { items = arr; renderChips(); }
  });
  return {
    set(arr) { items = (arr || []).slice(); renderChips(); syncHidden(); },
    get() { return items.slice(); },
  };
}
`;

