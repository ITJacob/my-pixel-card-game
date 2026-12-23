import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WIKI_BACK_GAME_MARKER, injectWikiBackButton, wikiBackButtonSnippet, wikiGameHrefFromPath,
} from '../.test-dist/wiki-back-link.js';

test('injectWikiBackButton 在 </body> 前注入返回游戏链接且保留原内容', () => {
  const html = '<!DOCTYPE html><html><body><main>Wiki 正文</main><script src="app.js"></script></body></html>';
  const out = injectWikiBackButton(html, '../');
  assert.ok(out.includes('<main>Wiki 正文</main>'));
  assert.ok(out.includes('<script src="app.js"></script>'));
  assert.ok(out.includes(WIKI_BACK_GAME_MARKER));
  assert.ok(out.includes('href="../"'));
  assert.ok(out.includes('返回游戏'));
  assert.ok(out.indexOf(WIKI_BACK_GAME_MARKER) < out.toLowerCase().lastIndexOf('</body>'));
});

test('injectWikiBackButton 幂等且兼容大小写 </BODY> 与缺失 </body>', () => {
  const once = injectWikiBackButton('<BODY><p>x</p></BODY>', '../');
  const twice = injectWikiBackButton(once, '../');
  assert.equal(twice, once);
  assert.equal(once.split(WIKI_BACK_GAME_MARKER).length - 1, 1);
  assert.ok(once.includes('返回游戏'));

  const bare = injectWikiBackButton('<p>片段</p>', '../../');
  assert.ok(bare.startsWith('<p>片段</p>'));
  assert.ok(bare.includes('href="../../"'));
});

test('wikiGameHrefFromPath 按 Wiki 内目录深度计算回游戏根路径', () => {
  assert.equal(wikiGameHrefFromPath('index.html'), '../');
  assert.equal(wikiGameHrefFromPath('skills.html'), '../');
  assert.equal(wikiGameHrefFromPath('guide/topic.html'), '../../');
});

test('wikiBackButtonSnippet 转义 href 属性并隐藏打印样式', () => {
  const snippet = wikiBackButtonSnippet('../?a=1&b="2"');
  assert.ok(snippet.includes('href="../?a=1&amp;b=&quot;2&quot;"'));
  assert.ok(snippet.includes('@media print'));
});
