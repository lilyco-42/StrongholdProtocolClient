// issue #23（c48 指针事故）的回归闸门：切包可以出包、可以传清单，但**推 stable.json 必须显式点头**。
//
// 2026-10-18 那次事故的形状：cut-payload 把 stable.json 当成切包的副产品推了出去，
// 于是所有装了 c47 的客户端下次启动自动吃到「0.3.1 代码 + 0.3.0 素材」——立绘全空、
// 卡在下载素材。artDigest 闸门只能证明「素材没变」，证明不了「新代码不需要新素材」。
// 所以指针是发布开关：只允许人在真机验过之后显式 `-f pointer=yes` 推。
//
// 文字型守卫的规矩（AGENTS.md §6）：断言的短语必须只出现在被守的行为里，注释里写同一句话会让删掉
// 真实行为也能绿。这里先把 workflow 的注释行滤掉，再匹配真实步骤。

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cut = readFileSync(path.join(ROOT, '.github/workflows/cut-payload.yml'), 'utf8');
const handsOff = readFileSync(path.join(ROOT, 'docs/HANDSOFF.md'), 'utf8');

/** 滤掉 YAML 的注释行：注释里写着「pointer=yes 才推」不等于步骤真的守了这道闸。 */
const codeLines = cut.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');

describe('issue #23: pointer is a release switch, never a side effect of cutting a payload', () => {
  test('the workflow input defaults to no (a bare run must not move stable.json)', () => {
    const input = cut.match(/^\s{6}pointer:\n([\s\S]*?)(?=^\s{6}\w+:)/m)?.[1] || '';
    assert.match(input, /default:\s*['"]?no['"]?\b/, 'pointer 输入的默认值必须是 no');
    assert.match(input, /type:\s*choice/);
    assert.match(input, /-\s*['"]?no['"]?/);
    assert.match(input, /-\s*['"]?yes['"]?/);
  });

  test('the publish step really gates on POINTER=yes before scp-ing stable.json', () => {
    // 真实被守的那一步：失败分支在 scp 之前，且条件比较的是 yes。
    assert.match(codeLines, /\$\{\{\s*inputs\.pointer\s*\}\}/, '步骤必须能拿到 pointer 输入');
    assert.match(codeLines, /POINTER:\s*\$\{\{\s*inputs\.pointer\s*\}\}/);
    const guard = codeLines.match(/if\s*\[\s*"\$POINTER"\s*!=\s*'yes'\s*\]\s*;\s*then\n\s*echo[^\n]*\n\s*exit\s+0/);
    assert.ok(guard, '非 yes 必须提前退出（而不是把 scp 关在注释里）');
    const scp = codeLines.indexOf('scp -i ~/.ssh/id_lain42 "$RUNNER_TEMP/stable.json"');
    assert.ok(scp > 0, '真实存在推 stable.json 的那一步（守卫才有意义）');
    assert.ok(guard.index < scp, '守卫必须排在 scp 之前');
  });

  test('the manifest ⊆ disk gate is actually invoked during cut-payload', () => {
    // 事故的另一半：assets.json 里点名但盘上没有的 URL 必须在出包前判红，而不是藏在 tail -25 里。
    assert.match(codeLines, /node tools\/check-payload-offline\.mjs "\$OUT"/);
  });

  test('HANDSOFF spells out the human-only release order', () => {
    assert.match(handsOff, /pointer=no/);
    assert.match(handsOff, /真机/);
    assert.match(handsOff, /pointer=yes/);
    assert.match(handsOff, /禁止[^\n]*自动 lane/);
  });
});
