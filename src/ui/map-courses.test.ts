// 地图选课、累计进度和试衣间恢复试听音效的回归用例。by AI.Coding
import { expect, it } from 'vitest';
import { LESSONS } from '../content/lessons';
import { emptyProgress, isUnlocked, prerequisite, requiredProgress } from '../engine/progress';
import { findCourses, guideMessage, lessonHint } from './map-courses';
import { quote, removeSound, tryOn } from './fitting';

const passed = { ...emptyProgress(), stars: 2, firstPassedAt: 1 };
const intro = { '0-1': passed, '0-2': passed, '0-3': passed };

it('地图、正课和游戏门槛均跳过非必修的小考，但指名的小考本身仍是目标', () => {
  const progress = { ...intro, '1-6': passed };
  expect(prerequisite('2-1', LESSONS)?.id).toBe('1-6');
  expect(isUnlocked('2-1', LESSONS, progress)).toBe(true);
  expect(requiredProgress('2-6', LESSONS, progress).left).toBe(6);
  expect(requiredProgress('2-6', LESSONS, { ...progress, '1-7': passed }).left).toBe(6);
  expect(requiredProgress('1-7', LESSONS, progress).left).toBe(1);
  expect(
    requiredProgress('2-6', LESSONS, { '1-6': { ...emptyProgress(), provisional: true } }).left,
  ).toBe(6);
  expect(requiredProgress('2-6', LESSONS, {}).total).toBe(15);
});

it('找课按新键、课号、名称或岛名定位，支持全角和空白，不改变解锁状态', () => {
  for (const text of ['K', 'ｋ', '1-2', ' D 和 K ', 'D和K']) {
    expect(findCourses(text)[0]?.id).toBe('1-2');
  }
  expect(findCourses('中文岛').every((lesson) => lesson.unit === 10)).toBe(true);
  expect(findCourses('不存在的课')).toEqual([]);
  expect(findCourses('')).toHaveLength(LESSONS.length);
  const lesson = findCourses('2-1')[0]!;
  expect(lessonHint(lesson, {})).toContain('1-6');
  expect(lessonHint(lesson, { '1-6': passed, '2-1': passed })).toContain('2 星');
  expect(lessonHint(findCourses('1-7')[0]!, { '1-6': passed })).toContain('可挑战');
});

it('只有引导记录时说明下一步，首日有效练习或已有正式进度不冒充入门', () => {
  for (const lesson of LESSONS.filter((l) => l.kind === 'guide')) {
    expect(lessonHint(lesson, intro)).toBe('已完成');
  }
  expect(guideMessage({}, 0)).toBeUndefined();
  expect(guideMessage({ '0-1': passed }, 0)).toContain('1/3');
  expect(guideMessage(intro, 0)).toContain('学完 1-1');
  expect(guideMessage(intro, 1)).toBeUndefined();
  expect(guideMessage({ ...intro, '1-1': passed }, 0)).toBeUndefined();
});

it('底栏撤销试听只恢复原音效并同步报价，不影响其他选件和已保存的搭配', () => {
  const patch = { sound: 'sound-wood', head: 'straw-hat' } as const;
  const saved = { sound: 'sound-cream' } as const;
  const previous = tryOn(saved, patch);
  const restored = tryOn(saved, removeSound(patch));
  expect(restored).toEqual({ ...previous, sound: saved.sound });
  expect(quote({}, {}, previous).total - quote({}, {}, restored).total).toBe(100);
  expect(tryOn(undefined, removeSound(patch)).sound).toBeUndefined();
  expect(tryOn(saved, removeSound({})).sound).toBeUndefined();
  expect(patch.sound).toBe('sound-wood');
});
