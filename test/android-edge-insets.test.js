// issue #21（安卓横屏左侧亮边）的回归守卫。
//
// 玩家数据：Android 14 / Honor CLK-AN00 / WebView Chrome 99，视口 765×360，2.1 之后每版都有。
// 根因在 View 层不在渲染层：0.2.2 起 setDecorFitsSystemWindows(false) 铺满之后，Capacitor 的 bridge / Android
// 的 insets 仍会给 WebView 留一条，露出来的就是窗口底色的亮边（CSS 侧 viewport-fit=cover + safe-area 是页面自己管的）。
// 修法两层：① 消费 WebView 上的 insets（让 CSS 独占安全区）；② WebView 底色用棋盘自己的 0x0a0e0d，
// 即使某个 OEM WebView 仍留一条也是暗色、看不见。本测试把这两层连同主题配置一起钉住。

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const java = readFileSync(path.join(ROOT, 'mobile/android/app/src/main/java/site/starst/stronghold/MainActivity.java'), 'utf8');
const styles = readFileSync(path.join(ROOT, 'mobile/android/app/src/main/res/values/styles.xml'), 'utf8');
// 只看真实代码行：注释里也写着 setDecorFitsSystemWindows 等字样，整段匹配会让删掉真实调用仍然绿。
const code = java.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');

describe('issue #21: the Android WebView owns the whole display (no light edge strip)', () => {
  test('the decor view is edge-to-edge', () => {
    assert.match(code, /WindowCompat\.setDecorFitsSystemWindows\(getWindow\(\),\s*false\)/);
  });

  test('the WebView consumes insets instead of taking View-level padding', () => {
    assert.match(code, /ViewCompat\.setOnApplyWindowInsetsListener\(bridge\.getWebView\(\),/);
    assert.match(code, /WindowInsetsCompat\.CONSUMED/);
    const guard = code.indexOf('bridge.getWebView() != null');
    const consume = code.indexOf('ViewCompat.setOnApplyWindowInsetsListener(bridge.getWebView()');
    assert.ok(guard >= 0 && consume > guard, 'insets 守卫必须在非空判断之后');
  });

  test('any residual edge is the board backdrop, not a light system default', () => {
    assert.match(code, /bridge\.getWebView\(\)\.setBackgroundColor\(0xff0a0e0d\)/);
    // 0x0a0e0d is render/app.js backgroundColor — the 2D board paints it itself
  });

  test('the theme draws into the cutout and does not paint a window background', () => {
    assert.match(styles, /<item name="android:background">@null<\/item>/);
    assert.match(styles, /<item name="android:windowLayoutInDisplayCutoutMode">shortEdges<\/item>/);
  });
});
