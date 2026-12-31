// 独立工作线程负责异机文件 I/O，主线程负责授权、单工调度与 SQLite 提交。by AI.Coding
import { Worker, parentPort, workerData } from 'node:worker_threads';
import { appendTombstone } from '../deploy/deletion-journal.mjs';

if (workerData?.task === 'kids-deletion-journal' && parentPort) {
  const { journal, entry } = workerData;
  try {
    appendTombstone(journal.path, entry, journal.id, journal.replica);
    parentPort.postMessage({ ok: true });
  } catch (error) {
    parentPort.postMessage({
      ok: false,
      error: error.message,
      uncertain: !!error.deletionMayHaveStarted,
    });
  }
}

/** 执行一笔已授权的日志写入。未收到完整回执时调用方保留冻结状态。 */
export function createDeletionWriter(journal) {
  return (entry) =>
    new Promise((resolve, reject) => {
      const worker = new Worker(new URL(import.meta.url), {
        workerData: { task: 'kids-deletion-journal', journal, entry },
      });
      const fail = (message, uncertain) =>
        reject(Object.assign(new Error(message), { deletionMayHaveStarted: uncertain }));
      worker.once('message', (result) => {
        if (result?.ok === true) resolve();
        else fail(result?.error ?? '删除日志工作线程未确认结果', result?.uncertain !== false);
      });
      worker.once('error', (error) => fail(error.message, true));
      worker.once('exit', () => fail('删除日志工作线程提前退出', true));
      // HTTP 服务关闭时无需等待可能已被异机存储阻塞的工作线程。
      worker.unref();
    });
}
