// 线上迁移与离线恢复共用的 SQLite 元数据升级。by AI.Coding

/** 短暂使用过两列表的库保留已有修订计数，升级时补一个独立世代。 */
export function ensureMetricsEpoch(db) {
  if (
    db
      .prepare('PRAGMA table_info(metrics_revision)')
      .all()
      .some(({ name }) => name === 'epoch')
  )
    return;
  db.exec("ALTER TABLE metrics_revision ADD COLUMN epoch TEXT NOT NULL DEFAULT ''");
  db.exec("UPDATE metrics_revision SET epoch=lower(hex(randomblob(8))) WHERE epoch=''");
}

export const BASE_PULL_GENERATION = 'base';

/** 升级已发布水位的旧表；普通版本升级沿用原同步世代。 */
export function ensurePullGeneration(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS pull_watermark (
    singleton INTEGER PRIMARY KEY CHECK(singleton=1),
    cursor INTEGER NOT NULL, generation TEXT NOT NULL DEFAULT '${BASE_PULL_GENERATION}'
  )`);
  if (
    !db
      .prepare('PRAGMA table_info(pull_watermark)')
      .all()
      .some(({ name }) => name === 'generation')
  )
    db.exec(
      `ALTER TABLE pull_watermark ADD COLUMN generation TEXT NOT NULL DEFAULT '${BASE_PULL_GENERATION}'`,
    );
}
