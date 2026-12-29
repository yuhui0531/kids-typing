// 每次备份短暂打开已有库，不能创建、升级或阻塞删除家庭库。
import { openDB } from 'idb';
import type { DB, Schema } from './db';
import { writeSnapshot } from './snapshot';

self.onmessage = async ({ data }: MessageEvent<{ name: string; version: number }>) => {
  let db: DB | undefined;
  try {
    db = await openDB<Schema>(data.name, data.version, {
      upgrade(_db, _old, _version, tx) {
        void tx.done.catch(() => {});
        tx.abort();
      },
      blocking() {
        db?.close();
      },
    });
    await writeSnapshot(db, true);
    self.postMessage('saved');
  } catch {
    self.postMessage(db ? 'failed' : 'unavailable');
  } finally {
    db?.close();
  }
};
