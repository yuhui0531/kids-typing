import type { DB } from './db';

/** 仅传库名和当前版本。线程不可用时退回原事务，存储失败则沿用失败提示和下次恢复。 */
export async function backgroundSnapshot(db: DB): Promise<boolean> {
  let worker: Worker;
  try {
    worker = new Worker(new URL('./snapshot.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return false;
  }

  return new Promise<boolean>((resolve, reject) => {
    const finish = (status: 'saved' | 'failed' | 'unavailable') => {
      clearTimeout(timeout);
      worker.terminate();
      if (status === 'failed') reject(new Error('自动备份未完成'));
      else resolve(status === 'saved');
    };
    // 脚本加载或工作线程异常不能让本局回执永久等待。回退事务会再次核对待办标记。
    const timeout = setTimeout(() => finish('unavailable'), 30000);
    worker.onerror = (event) => {
      event.preventDefault();
      finish('unavailable');
    };
    worker.onmessageerror = () => finish('unavailable');
    worker.onmessage = ({ data }) => finish(data);
    try {
      worker.postMessage({ name: db.name, version: db.version });
    } catch {
      finish('unavailable');
    }
  });
}
