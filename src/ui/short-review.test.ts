// 连续失败与自选短练的隔离回归，完整走本机练习事务。by AI.Coding
import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { LESSONS } from '../content/lessons';
import { imeWords } from '../content/words';
import { Session } from '../engine/session';
import { openDb } from '../store/db';
import { Repo } from '../store/repo';
import { AppState, type DrillRoute } from './state.svelte';

it.each(['1-2', '10-2'])(
  '短练 %s 不进入队列、不计奖、不解锁，第三次失败仍触发正式救援',
  async (id) => {
    const state = new AppState();
    const repo = new Repo(await openDb({}, 'short-review-' + id));
    const child = {
      id: 'child',
      avatar: 'bear',
      createdAt: 1,
      settings: { sound: false, voice: false, animations: true },
    };
    state.repo = repo;
    state.family = { id: 'family', name: '测试', account: 'test' };
    state.profile = child;
    state.route = { name: 'lesson', lessonId: id };
    await repo.updateProfile(child);
    vi.stubGlobal('document', { visibilityState: 'visible' });
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('sessionStorage', { setItem() {}, removeItem() {} });
    vi.spyOn(state, 'requestSync').mockImplementation(() => {});
    const lesson = LESSONS.find((l) => l.id === id)!;
    const words = lesson.ime ? imeWords('你好 ni hao|老师 lao shi') : undefined;
    try {
      for (const attempt of [1, 2, 3]) {
        const exercise = new Session(words ? '你好老师' : 'dfkd', {
          ime: words && [2, 2],
          unit: lesson.unit,
        });
        exercise.press('x', 0);
        [...exercise.target].forEach((key, i) => exercise.press(key, (i + 1) * 400));
        const result = await state.finishLesson(
          lesson,
          exercise.summary(1800),
          state.newRun(),
          words,
        );
        expect(result.needRescue).toBe(attempt === 3);
        if (attempt === 3) {
          expect(result.quickReview).toBeUndefined();
          // 只有正式救援的完整结果才能设置待回炉。
          const rescue: DrillRoute = {
            name: 'drill',
            text: exercise.target,
            weak: [],
            ime: words,
            rescueFor: id,
          };
          const practice = new Session(rescue.text, { unit: lesson.unit, ime: words && [2, 2] });
          [...practice.target].forEach((key, i) => practice.press(key, i * 500));
          const rescued = await state.finishDrill(rescue, practice.summary(1800), state.newRun());
          expect(rescued.rescueFor).toBe(id);
          expect((await repo.getProgress(child.id))[id]).toMatchObject({
            stars: 0,
            failStreak: 0,
            provisional: true,
          });
          break;
        }
        expect(result.quickReview).toBeDefined();
        const review: DrillRoute = { name: 'drill', ...result.quickReview!, reviewFor: id };
        const before = await repo.countOutbox();
        state.route = review;
        const run = state.newRun();
        const drill = new Session(review.text, {
          scored: false,
          ime: review.ime?.map((w) => w.hanzi.length),
        });
        drill.press(drill.target[0]!, 0);
        await state.saveDrill(review, drill.summary(20), run);
        [...drill.target.slice(1)].forEach((key, i) => drill.press(key, (i + 1) * 350));
        const feedback = await state.finishDrill(review, drill.summary(2000), run);
        expect(feedback.reviewFor).toBe(id);
        expect(feedback.badges).toBeUndefined();
        expect(feedback.summary.score).toBeUndefined();
        expect(await repo.countOutbox()).toBe(before);
        expect(await repo.listSessions(child.id)).toHaveLength(attempt);
        expect((await repo.getProgress(child.id))[id]).toMatchObject({
          stars: 0,
          failStreak: attempt,
          provisional: false,
        });
        state.route = { name: 'lesson', lessonId: feedback.reviewFor! };
      }
    } finally {
      repo.db.close();
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  },
);
