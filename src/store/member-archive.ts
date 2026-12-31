// 家长删除前的单成员核对文件。只读比对，绝不把文件中的内容写回家庭库。by AI.Coding
import type { Profile, SessionRec, ProgressRec, KeyStatRec } from './db';
import type { FamilyItem } from '../activities/types';
import type { Repo } from './repo';
import { api, ApiError } from './family';

interface CloudArchive {
  deletionId?: string;
  revision: string;
  data: {
    familyId: string;
    profile: Profile;
    sessions: { memberId: string; clientId: string }[];
    progress: ProgressRec[];
    keyStats: KeyStatRec[];
    familyItems: FamilyItem[];
  };
}

/** 不把尚未同步的练习、状态或家庭内容当成已经上传。包含没有云端副本的本机记录与草稿。 */
async function readLocal(repo: Repo, cloud: CloudArchive) {
  const id = cloud.data.profile.id;
  const tx = repo.db.transaction(['outbox', 'familyItems', 'sessions', 'profiles', 'meta']);
  const meta = tx.objectStore('meta');
  const [profile, queue, dirty, items, keys, sessions] = await Promise.all([
    tx.objectStore('profiles').get(id),
    tx.objectStore('outbox').getAll(),
    meta.get('dirtyMembers'),
    tx.objectStore('familyItems').getAll(),
    meta.getAllKeys(),
    tx
      .objectStore('sessions')
      .index('byProfile')
      .getAll(IDBKeyRange.bound([id, -Infinity], [id, Infinity])),
  ]);
  if (!profile) throw new ApiError(404, 'member missing');
  if (
    queue.some((row) => row.memberId === id) ||
    keys.some((key) => key.startsWith(`pending-practice:${id}:`)) ||
    items.some((row) => row.memberId === id && row.pending) ||
    (Array.isArray(dirty)
      ? dirty.some((k) => k === id)
      : typeof dirty === 'object' && dirty !== null && Object.hasOwn(dirty, id))
  )
    throw new ApiError(409, 'pending archive');
  // meta 里只有这些是当前成员的草稿，严禁整库读取或带出登录凭据。
  const draftKeys = keys.filter(
    (key) =>
      key === 'postcard:' + id ||
      [
        'activity',
        'rain',
        'activity-stash',
        'creative-drafts',
        'postcard-conflict',
        'family-item-rejections',
      ].some((prefix) => key === prefix + ':' + id || key.startsWith(prefix + ':' + id + ':')),
  );
  const drafts = await Promise.all(draftKeys.map(async (key) => [key, await meta.get(key)]));
  await tx.done;
  const remote = new Set(cloud.data.sessions.map((row) => row.clientId));
  const localOnly = sessions.filter(
    (row: SessionRec) => !row.clientId || !remote.has(row.clientId) || row.syncRejection,
  );
  return { drafts: Object.fromEntries(drafts), localOnly };
}

/** 文件放在家长选择的位置，只在本次弹窗存活期间保留用于逐字核对的内容。 */
export async function prepareMemberArchive(repo: Repo, familyId: string, id: string) {
  if ((await repo.pendingMemberDeletions()).some((request) => request.id === id))
    throw new ApiError(503, 'deletion pending');
  // 服务端凭据只在内存和待核对状态中保存，导出文件沿用原结构。
  const { deletionId, ...cloud } = await api<CloudArchive>(
    'GET',
    '/api/members/' + id + '/archive?deletion=1',
  );
  if (
    !cloud.revision ||
    cloud.data.familyId !== familyId ||
    cloud.data.profile.id !== id ||
    !cloud.data.sessions.every((row) => row.memberId === id) ||
    !cloud.data.familyItems.every((item) => item.familyId === familyId && item.memberId === id) ||
    !cloud.data.progress.every((row) => row.profileId === id) ||
    !cloud.data.keyStats.every((row) => row.profileId === id)
  )
    throw new ApiError(409, 'archive changed');
  const local = await readLocal(repo, cloud);
  const text = JSON.stringify({
    app: 'kids-typing',
    format: 'member-archive-1',
    exportedAt: Date.now(),
    cloud,
    local,
  });
  const file = new Blob([text], { type: 'application/json' });
  let verified = false;
  /** 在取得本机写入保护后再次核对，云端则在删除同一请求内复查。 */
  async function revision() {
    if (JSON.stringify(await readLocal(repo, cloud)) !== JSON.stringify(local))
      throw new ApiError(409, 'archive changed');
    return cloud.revision;
  }
  return {
    file,
    canDelete: typeof deletionId === 'string' && deletionId.length > 0,
    sessions: cloud.data.sessions.length + local.localOnly.length,
    works: cloud.data.familyItems.length,
    /** 未选文件、截断、错误版本或其他成员的文件都不能放行。 */
    async matches(selected: Blob) {
      verified = false;
      verified = selected.size === file.size && (await selected.text()) === text;
      return verified;
    },
    revision,
    /** 仅在最后确认时保护写入，下载和选文件期间其他窗口仍可正常保存。 */
    async remove(controller: AbortController, beforeRequest: () => boolean) {
      if (typeof deletionId !== 'string' || !deletionId)
        throw new ApiError(409, 'deletion protocol required');
      if (!verified) throw new ApiError(409, 'archive changed');
      return repo.deleteAfterConfirmation(id, async (until, protectPending, markDispatched) => {
        const archiveRevision = await revision();
        const { signal } = controller;
        signal.throwIfAborted();
        // 网络截止时间早于本机保护到期。后台休眠过久时不得发出原先的删除请求。
        const timeout = 20000;
        if (Date.now() + timeout >= until || !verified) throw new ApiError(409, 'archive changed');
        await protectPending(deletionId);
        // 写保护本身有一次异步等待，发出请求前再次同步检查窗口和权限。
        if (signal.aborted || !verified || !beforeRequest()) return false;
        const timer = setTimeout(() => controller.abort(), timeout);
        try {
          // 单独使用带凭据的接口，避免发布回退时旧服务接收尚在途的新版请求。
          markDispatched();
          await api(
            'DELETE',
            '/api/members/' + id + '/confirmed',
            { archiveRevision, deletionId },
            signal,
          );
          return true;
        } finally {
          clearTimeout(timer);
        }
      });
    },
  };
}

/** 服务端已删除或已撤销同一个请求时才解除本机写保护。 */
export async function reconcilePendingMemberDeletions(repo: Repo, signal?: AbortSignal) {
  let changed = false;
  for (const { id, owner, deletionId, checkAfter } of await repo.pendingMemberDeletions()) {
    // 兼容之前写入的待办。没有凭据时只有成员墓碑能够确认。
    if (!deletionId || checkAfter > Date.now()) continue;
    signal?.throwIfAborted();
    let result;
    try {
      result = await api<{
        deletionId: string;
        state: 'pending' | 'removed' | 'cancelled' | 'absent';
      }>('POST', '/api/members/' + id + '/deletion-check', { deletionId }, signal);
    } catch (error) {
      // 服务端回退或尚不能证明档案状态时，继续普通拉取墓碑，但保留保护。
      if (error instanceof ApiError && (error.status === 404 || error.status === 405)) continue;
      throw error;
    }
    signal?.throwIfAborted();
    if (
      result.deletionId === deletionId &&
      (result.state === 'removed' || result.state === 'cancelled' || result.state === 'absent')
    ) {
      const settled = await repo.settlePendingMemberDeletion(id, owner, result.state);
      changed ||= settled;
    }
  }
  return changed;
}

/** 发起下载并及时释放对象 URL。成功返回仅代表发起，不能证明用户保存了文件。 */
export function downloadFile(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  try {
    Object.assign(document.createElement('a'), { href: url, download: name }).click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
}
