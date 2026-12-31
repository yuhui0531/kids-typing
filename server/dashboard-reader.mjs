// 概览和目录共享有界的后台只读线程。by AI.Coding
import { Worker, parentPort, workerData } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { statSync } from 'node:fs';
import { readAdminQuery } from './admin-directory.mjs';
import { metricsPrivacyRevision } from './db.mjs';
import { DASHBOARD_TTL_MS } from './dashboard-snapshots.mjs';
import { HttpError } from './app.mjs';
import { dayStart } from '../src/engine/time';

const MAX_JOBS = 8;
const QUERY_TIMEOUT_MS = 15000;
const MAX_SNAPSHOTS = 4;
const WAL_GROWTH_LIMIT = 32 * 1024 * 1024;

// 同一个入口也能从打包后的 server.mjs 启动工作线程。只读事务让所有卡片看到同一个 WAL 快照。
if (workerData?.task === 'kids-dashboard' && parentPort) {
  const path = workerData.path;
  /** 每个固定快照单独占用有界的页缓存，前台写连接继续提交。 */
  function connect() {
    const db = new DatabaseSync(path, { readOnly: true });
    db.exec('PRAGMA query_only = ON; PRAGMA busy_timeout = 1000; PRAGMA cache_size = -2048;');
    return db;
  }
  const db = connect();
  const leases = new Map();
  const walBytes = () => statSync(`${path}-wal`, { throwIfNoEntry: false })?.size ?? 0;

  /** 关闭事务，允许 SQLite 回收本查询所占的 WAL 水位。 */
  function release(lease, view) {
    leases.delete(lease);
    try {
      view.db.exec('ROLLBACK');
    } finally {
      view.db.close();
    }
  }

  /** 过期、隐私修订和 WAL 增长都可收回快照，空闲期间也检查。 */
  function prune() {
    if (!leases.size) return;
    const now = performance.now();
    const size = walBytes();
    const privacyRevision = metricsPrivacyRevision(db);
    for (const [lease, view] of leases) {
      if (
        now >= view.deadline ||
        size - view.walSize > WAL_GROWTH_LIMIT ||
        privacyRevision !== view.privacyRevision
      )
        release(lease, view);
    }
  }
  setInterval(prune, 1000).unref();

  /** 只给概览创建固定视图，目录和翻页沿用同一条只读连接。 */
  function read(query) {
    prune();
    if (query.lease) {
      const view = leases.get(query.lease);
      return view ? readAdminQuery(view.db, query, true) : { expired: true };
    }
    if (!query.pin) return readAdminQuery(db, query);
    if (leases.size >= MAX_SNAPSHOTS) release(...leases.entries().next().value);
    const view = connect();
    const deadline = performance.now() + DASHBOARD_TTL_MS;
    const walSize = walBytes();
    try {
      view.exec('BEGIN');
      const result = readAdminQuery(view, query, true);
      const lease = randomUUID();
      leases.set(lease, { db: view, deadline, walSize, privacyRevision: result.privacyRevision });
      return { ...result, lease, remainingMs: Math.max(0, deadline - performance.now()) };
    } catch (error) {
      view.close();
      throw error;
    }
  }
  parentPort.on('message', (query) => {
    const start = performance.now();
    try {
      const result = read(query);
      parentPort.postMessage({ result, queryMs: performance.now() - start });
    } catch (error) {
      parentPort.postMessage({ error, queryMs: performance.now() - start });
    }
  });
}

/** 文件库用一个工作线程。同条件合并，已经离开的请求不再占用等待队列。 */
export function createDashboardReader(path) {
  const jobs = new Map();
  const diagnostics = { queued: 0, merged: 0, completed: 0, queueMs: 0, queryMs: 0 };
  let worker,
    active,
    stopping,
    closed = false;
  /** 故障时释放候选队列，后续请求可以让新的只读连接接管。 */
  function stop(error) {
    const previous = worker;
    worker = null;
    clearTimeout(active?.timeout);
    active = null;
    for (const job of jobs.values()) job.reject(error);
    jobs.clear();
    if (!previous) return stopping;
    // 旧 Worker 和 WAL 读连接完全退出后，才允许启动替代线程。
    stopping = previous.terminate().finally(() => {
      stopping = undefined;
      next();
    });
    return stopping;
  }
  /** 一个候选在运行时，其他管理查询只在有界队列中等待。 */
  function next() {
    if (active || stopping || closed || !jobs.size) return;
    active = jobs.values().next().value;
    diagnostics.queueMs += performance.now() - active.queuedAt;
    try {
      if (!worker) {
        const current = new Worker(new URL(import.meta.url), {
          workerData: { task: 'kids-dashboard', path },
        });
        worker = current;
        current.on('message', ({ result, error, queryMs }) => {
          if (worker !== current || !active) return;
          clearTimeout(active.timeout);
          jobs.delete(active.key);
          diagnostics.queryMs += queryMs;
          diagnostics.completed++;
          if (error) active.reject(error);
          else active.resolve(result);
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
      active.timeout = setTimeout(() => {
        void stop(new HttpError(503, 'dashboard busy'));
      }, QUERY_TIMEOUT_MS);
      active.timeout.unref();
      worker.postMessage(active.query);
    } catch (error) {
      void stop(error);
    }
  }
  return {
    async read(query, signal) {
      if (closed) throw new HttpError(503, 'dashboard unavailable');
      if (signal?.aborted) return;
      const key =
        query.kind === 'directory'
          ? JSON.stringify(query)
          : `${query.from}/${query.end}/${dayStart(query.asOf - 1)}/${query.revision ?? ''}/${query.pin ?? false}`;
      let job = jobs.get(key);
      if (!job) {
        if (jobs.size >= MAX_JOBS) throw new HttpError(503, 'dashboard busy');
        diagnostics.queued++;
        job = { ...Promise.withResolvers(), key, query, readers: 0, queuedAt: performance.now() };
        jobs.set(key, job);
      } else diagnostics.merged++;
      job.readers++;
      const disconnected = Promise.withResolvers();
      const abort = () => disconnected.resolve();
      signal?.addEventListener('abort', abort, { once: true });
      next();
      try {
        return await Promise.race([job.promise, disconnected.promise]);
      } finally {
        signal?.removeEventListener('abort', abort);
        job.readers--;
        if (!job.readers && active !== job && jobs.get(key) === job) {
          jobs.delete(key);
          job.resolve();
        }
      }
    },
    /** 只报告聚合计数和耗时，不暴露条件或查询结果。 */
    stats() {
      return { ...diagnostics, pending: jobs.size };
    },
    close() {
      closed = true;
      return stop(new Error('Dashboard reader closed'));
    },
  };
}
