// 无浏览器环境下验证玩法视图的关键结构。by AI.Coding
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('活动视图的结构回归', () => {
  const read = (path) =>
    readFileSync(new URL('../src/activities/' + path, import.meta.url), 'utf8');

  it('鱼群定位与游动分属两层，交互岛屿保留焦点轮廓', () => {
    const view = read('./reef/ReefScroll.svelte');
    expect(view).toMatch(/<g transform=\{.translate[^>]*>\s*<g class="fish-swim">/);
    expect(view).toContain('.zone-group:focus-visible > .zone-focus');
    expect(view).not.toContain('role="img"');
  });

  it('电台包含独立的雾夜和沉船场景，小报打印保留卡片颜色', () => {
    const radio = read('./story/RadioScene.svelte');
    expect(radio).toContain("scriptId === 'lighthouse'");
    expect(radio).toMatch(/wreck.*\.test\(sceneId\)/);
    const paper = read('./paper/View.svelte');
    expect(paper).toContain('存进故事书并领币');
    expect(paper).toContain('print-color-adjust: exact');
    expect(paper).toContain('slice(0, visibleCount)');
    expect(read('./paper/PaperCard.svelte')).toContain('${i}:${word}');
  });

  it('窄屏容器按父容器宽度收缩，虚拟键保留触控尺寸', () => {
    for (const id of ['paper', 'story', 'cards', 'repair', 'grocery']) {
      expect(read(`./${id}/View.svelte`)).toMatch(/width: min\(\d+px, 100%\)/);
    }
    expect(read('../ui/pages/Harbor.svelte')).toMatch(
      /max-width: 640px[\s\S]*?grid-template-columns: 1fr/,
    );
    expect(read('./dive/View.svelte')).toContain('min-height: 40px');
    expect(read('./maze-draw/View.svelte')).toContain('pose.facing');
    expect(read('./maze-draw/View.svelte')).toContain('!paused && !award && !canLeave');
  });
});
