// 플러그인(plugins/matchday-toolkit)은 .claude/ 구성을 묶은 배포용 사본이다. 두 곳이 어긋나지 않게 검사한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const pairs = [
  ['.claude/skills/schedule-check/SKILL.md', 'plugins/matchday-toolkit/skills/schedule-check/SKILL.md'],
  ['.claude/skills/dev-log/SKILL.md', 'plugins/matchday-toolkit/skills/dev-log/SKILL.md'],
  ['.claude/agents/security-reviewer.md', 'plugins/matchday-toolkit/agents/security-reviewer.md'],
  ['.claude/agents/ui-designer.md', 'plugins/matchday-toolkit/agents/ui-designer.md'],
  ['.claude/agents/server-dev.md', 'plugins/matchday-toolkit/agents/server-dev.md'],
  ['.claude/agents/qa-tester.md', 'plugins/matchday-toolkit/agents/qa-tester.md'],
  ['.claude/hooks/guard-and-check.mjs', 'plugins/matchday-toolkit/hooks/guard-and-check.mjs'],
];

test('plugin copies match the project .claude originals', () => {
  for (const [source, copy] of pairs) assert.equal(read(copy), read(source), `${copy} differs from ${source}`);
});

test('plugin manifest, hooks and marketplace entry are consistent', () => {
  const plugin = JSON.parse(read('plugins/matchday-toolkit/.claude-plugin/plugin.json'));
  const market = JSON.parse(read('.claude-plugin/marketplace.json'));
  const hooks = JSON.parse(read('plugins/matchday-toolkit/hooks/hooks.json'));
  const entry = market.plugins.find(p => p.name === plugin.name);
  assert.ok(entry, 'marketplace lists the plugin');
  assert.equal(entry.source, './plugins/matchday-toolkit');
  assert.equal(entry.version, plugin.version);
  for (const phase of ['PreToolUse', 'PostToolUse']) {
    const command = hooks.hooks[phase][0].hooks[0].command;
    assert.match(command, /\$\{CLAUDE_PLUGIN_ROOT\}\/hooks\/guard-and-check\.mjs/);
  }
});
