// 地图找课与学习提示，复用课程目录和既有解锁规则。by AI.Coding
import { ISLES, LESSONS, type Lesson } from '../content/lessons';
import { isCleared, prerequisite, type LessonProgress } from '../engine/progress';

type Progress = Readonly<Record<string, LessonProgress | undefined>>;

/** 兼容全角键名和简写，例如输入 D和K 可以找到 D 和 K。 */
function normalize(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
}

/** 先匹配课号与本课新键，再匹配课程名和岛名；不把学过该键的所有课都列出。 */
export function findCourses(value: string) {
  const query = normalize(value);
  if (!query) return LESSONS;
  const direct: Lesson[] = [];
  const related: Lesson[] = [];
  for (const lesson of LESSONS) {
    const title = normalize(lesson.title);
    if (
      lesson.id === query ||
      title === query ||
      lesson.newKeys.some((key) => normalize(key) === query)
    )
      direct.push(lesson);
    else if (
      lesson.id.startsWith(query) ||
      title.includes(query) ||
      ISLES[lesson.unit]!.name.includes(query)
    )
      related.push(lesson);
  }
  return [...direct, ...related];
}

/** 悬停、聚焦和找课统一展示先修条件或本课成绩。 */
export function lessonHint(lesson: Lesson, progress: Progress) {
  const prev = prerequisite(lesson.id, LESSONS);
  if (prev && !isCleared(progress[prev.id])) return `先完成 ${prev.id}`;
  const result = progress[lesson.id];
  if (result?.provisional) return '待回炉';
  // 引导记录也用星数标记通关，界面与读屏只说明完成状态。
  if (lesson.kind !== 'guide' && result?.stars) return `已获 ${result.stars} 星`;
  if (isCleared(result)) return '已完成';
  return lesson.kind === 'quiz' ? '小考可挑战' : '可练习';
}

/** 入门课计入今日目标，但不计入周练习天数；优先说明怎样点亮第一天。 */
export function guideMessage(progress: Progress, days: number) {
  if (days || LESSONS.some((l) => l.kind !== 'guide' && isCleared(progress[l.id]))) return;
  const guides = LESSONS.filter((l) => l.kind === 'guide');
  const count = guides.filter((l) => isCleared(progress[l.id])).length;
  if (!count) return;
  return count === guides.length ? '学完 1-1 点亮第一天' : `入门练习 ${count}/${guides.length}`;
}
