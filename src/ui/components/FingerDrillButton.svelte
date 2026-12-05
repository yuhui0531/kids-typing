<!-- 结算页和进步页共用手指加练入口。by AI.Coding -->
<script lang="ts">
  import { buildFingerDrill, fingeringLearned } from '../../content/fingering';
  import { fingerName, type FingerId } from '../../engine/fingers';
  import type { SessionRec } from '../../store/db';
  import { app } from '../state.svelte';

  let { finger, sessions }: { finger: FingerId; sessions: readonly SessionRec[] } = $props();

  /** 加练沿用英文练习和同步入口，不绑定需要修复的课程。 */
  function practice() {
    const drill = buildFingerDrill(finger, fingeringLearned(app.progress), app.keyStats, sessions);
    if (drill.text) app.route = { name: 'drill', finger, ...drill };
  }
</script>

<button class="cap btn" onclick={practice}>{fingerName(finger)}加练（约 1 分钟）</button>
