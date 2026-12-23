export const WIKI_BACK_GAME_MARKER = 'data-mpcg-back-game';

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function wikiGameHrefFromPath(relHtmlPath: string): string {
  const segments = relHtmlPath.split('/').filter((part) => part.length > 0);
  const depth = Math.max(0, segments.length - 1);
  return '../'.repeat(depth + 1);
}

export function wikiBackButtonSnippet(href = '../'): string {
  const safeHref = escapeAttr(href);
  return [
    '<style>',
    '.mpcg-back-game{position:fixed;left:var(--sp-6,24px);bottom:var(--sp-6,24px);z-index:98;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:0 16px;background:var(--accent,#b4533c);color:var(--on-accent,#fff);border:var(--border-ink,3px solid #8a5a3b);border-radius:4px;font-family:var(--font-sans,system-ui,sans-serif);font-size:15px;font-weight:700;line-height:1;text-decoration:none;cursor:pointer}',
    '.mpcg-back-game:hover{background:var(--accent-ink,#9c4130);color:var(--on-accent,#fff);text-decoration:none}',
    '.mpcg-back-game:focus-visible{outline:none;box-shadow:var(--focus-ring,0 0 0 3px rgba(180,83,60,.28))}',
    '@media (max-width:720px){.mpcg-back-game{left:var(--sp-4,16px);bottom:var(--sp-4,16px);min-height:44px;padding:0 12px;font-size:14px}}',
    '@media print{.mpcg-back-game{display:none}}',
    '</style>',
    `<a class="mpcg-back-game" ${WIKI_BACK_GAME_MARKER} href="${safeHref}" aria-label="返回游戏主页" title="返回游戏主页"><span aria-hidden="true">←</span> 返回游戏</a>`,
  ].join('');
}

export function injectWikiBackButton(html: string, href = '../'): string {
  if (html.includes(WIKI_BACK_GAME_MARKER)) return html;
  const snippet = `\n${wikiBackButtonSnippet(href)}\n`;
  const bodyClose = html.toLowerCase().lastIndexOf('</body>');
  if (bodyClose < 0) return `${html}${snippet}`;
  return `${html.slice(0, bodyClose)}${snippet}${html.slice(bodyClose)}`;
}
