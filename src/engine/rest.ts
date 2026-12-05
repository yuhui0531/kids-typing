// 全站护眼累积与页面前台采样。by AI.Coding
export class AppRest {
  private ms = 0;
  constructor(private readonly limit: number) {}

  /** 页面有且仅有一个活跃计时源，拒绝无效增量。 */
  add(ms: number) {
    if (Number.isFinite(ms) && ms > 0) this.ms += ms;
  }
  get elapsedMs() {
    return this.ms;
  }
  get due() {
    return this.ms >= this.limit;
  }
  reset() {
    this.ms = 0;
  }
}

export class ActiveSample {
  private last?: number;

  /** 生命周期和页面阶段负责停止采样；长系统休眠不会被算作活跃。 */
  sample(now: number, active: boolean) {
    const previous = this.last;
    this.last = active ? now : undefined;
    return active && previous !== undefined ? Math.max(0, Math.min(1000, now - previous)) : 0;
  }
}
