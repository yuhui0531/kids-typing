import { Worker, parentPort, workerData } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';
import { computeDashboard } from './dashboard.mjs';
import { HttpError } from './app.mjs';

// 同一个入口也能从打包后的 server.mjs 启动工作线程。只读事务让所有卡片看到同一个 WAL 快照。
if (workerData?.task === 'kids-dashboard' && parentPort) {
  const db = new DatabaseSync(workerData.path, { readOnly: true });
  parentPort.on('message', (range) => {
    db.exec('BEGIN');
    const result = computeDashboard(db, range);
    db.exec('COMMIT');
    parentPort.postMessage(result);
  });
}

/** 文件库用一个工作线程。相同日期合并，已经离开的请求不再占用等待队列。 */
export function createDashboardReader(path) {
  const jobs = new Map();
  let worker,
    active,
    closed = false;
  function stop(error) {
    const previous = worker;
    worker = null;
    active = null;
    for (const job of jobs.values()) job.reject(error);
    jobs.clear();
    return previous?.terminate();
  }
  function next() {
    if (active || closed || !jobs.size) return;
    active = jobs.values().next().value;
    try {
      if (!worker) {
        const current = new Worker(new URL(import.meta.url), {
          workerData: { task: 'kids-dashboard', path },
        });
        worker = current;
        current.on('message', (result) => {
          if (worker !== current) return;
          jobs.delete(active.key);
          active.resolve(result);
          active = null;
          next();
        });
        current.on('error', (error) => {
          if (worker === current) void stop(error);
        });
        current.on('exit', () => {
          if (worker === current) void stop(new Error('Dashboard worker exited'));
        });
      }
      worker.postMessage(active.range);
    } catch (error) {
      void stop(error);
    }
  }
  return {
    async read(range, signal) {
      if (closed) throw new HttpError(503, 'dashboard unavailable');
      if (signal?.aborted) return;
      const key = range.from + '/' + range.end;
      let job = jobs.get(key);
      if (!job) {
        if (jobs.size >= 8) throw new HttpError(503, 'dashboard busy');
        job = { ...Promise.withResolvers(), key, range, readers: 0 };
        jobs.set(key, job);
      }
      job.readers++;
      const disconnected = Promise.withResolvers();
      const abort = () => {
        disconnected.resolve();
        job.readers--;
        if (!job.readers && active !== job && jobs.get(key) === job) {
          jobs.delete(key);
          job.resolve();
        }
      };
      signal?.addEventListener('abort', abort, { once: true });
      next();
      try {
        return await Promise.race([job.promise, disconnected.promise]);
      } finally {
        signal?.removeEventListener('abort', abort);
      }
    },
    close() {
      closed = true;
      return stop(new Error('Dashboard reader closed'));
    },
  };
}
