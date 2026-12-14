// issue #19（auto-sync 需要人）的闭环守卫：
//
// 旧版两处会留下"没人看见的红灯 / 永不关闭的跟踪 issue"：
//   1) 落成 issue 的条件要求 steps.auto.outputs.outcome 非空 —— 败在拉素材 / npm install（outcome 还没写）时不叫人；
//   2) 合成功之后没有人关之前开的 issue —— #19 这种 stale 跟踪会永远挂着。
// 这里用文字守卫钉住两处修复。注释行滤掉后再匹配（AGENTS.md §6：注释里写同一句话会让删掉行为仍绿）。

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const yml = readFileSync(path.join(ROOT, '.github/workflows/auto-sync.yml'), 'utf8');
const code = yml.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');

/** 取某个 name: 的 if: 块（到下一个 `- name:` 或文件尾）。 */
function step(name) {
  const i = code.indexOf(`name: ${name}`);
  assert.ok(i >= 0, `workflow 里要有步骤 ${name}`);
  const tail = code.slice(i);
  return tail.slice(0, tail.indexOf('\n      - name:') > 0 ? tail.indexOf('\n      - name:') : tail.length);
}

describe('issue #19: auto-sync reports every failure and closes its own issue on success', () => {
  test('the needs-human step fires on ANY auto-mode failure, not just those with an outcome', () => {
    const s = step('需要人处理时落成 issue');
    assert.match(s, /env\.MODE == 'auto' && failure\(\)/, '不能再要求 outcome 非空');
    assert.doesNotMatch(s, /failure\(\) && steps\.auto\.outputs\.outcome != ''/);
    assert.match(s, /gh issue (comment|create)/);
  });

  test('a successful sync closes the open auto-sync issues', () => {
    const s = step('同步成功后关掉对应的「需要人」issue');
    assert.match(s, /steps\.auto\.outputs\.outcome == 'pushed'/);
    assert.match(s, /steps\.auto\.outputs\.outcome == 'already'/);
    assert.match(s, /gh issue close/);
    assert.match(s, /--label auto-sync --state open/);
  });

  test('gated (kill-switch off) never counts as closed', () => {
    const s = step('同步成功后关掉对应的「需要人」issue');
    assert.doesNotMatch(s, /outcome == 'gated'/);
  });

  test('the four safety gates are still in place', () => {
    for (const gate of [
      /git merge --no-edit --no-commit/,
      /check-patch-applies/,
      /npm test/,
      /AUTO_SYNC_LIVE/,
    ]) assert.match(code, gate);
  });
});
