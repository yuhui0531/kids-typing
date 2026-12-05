// 暂停、后台切换和页面交接都不能重复计时。by AI.Coding
import { expect, it } from 'vitest';
import { ActiveSample, AppRest } from './rest';

it('只累计连续的前台采样，跨页面共用同一个十五分钟阈值', () => {
  const rest = new AppRest(900000);
  const lesson = new ActiveSample();
  rest.add(899500);
  rest.add(lesson.sample(1000, true));
  rest.add(lesson.sample(1200, true));
  rest.add(lesson.sample(1500, false));
  rest.add(lesson.sample(190000, true));
  expect(rest.elapsedMs).toBe(899700);
  const rain = new ActiveSample();
  rest.add(rain.sample(200000, true));
  rest.add(rain.sample(200300, true));
  expect(rest.due).toBe(true);
  rest.reset();
  expect(rest.elapsedMs).toBe(0);
});
