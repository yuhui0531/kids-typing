// 家庭卡包删除需要与用户确认时的版本相同。by AI.Coding
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, expect, it } from 'vitest';
import { openDb } from './db';
import { Repo } from './repo';

let repo: Repo;
const item = {
  id: 'pack-1',
  familyId: 'f',
  memberId: 'child',
  type: 'pack',
  json: { title: '词语', cards: ['风', '雨', '雷', '电'] },
  deleted: false,
};
const tombstone = { ...item, json: null, deleted: true };

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  repo = new Repo(await openDb());
});

it('已确认的版本不存在或被其他窗口先改写时不生成墓碑', async () => {
  await expect(repo.saveFamilyItem(tombstone, true, 1)).rejects.toThrow('重新选择');
  const initial = await repo.saveFamilyItem(item);
  // 两次写入同时在队列中，校验必须读到前一次事务提交的实际版本。
  const edit = repo.saveFamilyItem({ ...item, json: { ...item.json, title: '第二版' } });
  const removal = repo.saveFamilyItem(tombstone, true, initial.ver);
  await expect(removal).rejects.toThrow('重新选择');
  expect(await repo.listFamilyItems('pack')).toEqual([await edit]);
});

it('用户仍在查看本地草稿时，刚同步来的较新远程版本也会阻止删除', async () => {
  const local = await repo.saveFamilyItem(item);
  const remote = { ...local, ver: local.ver + 1, pending: false };
  await repo.applyPull({
    members: [],
    progress: [],
    keyStats: [],
    records: [],
    deleted: [],
    cursor: 12,
    familyItems: [remote],
  });
  await expect(repo.saveFamilyItem(tombstone, true, local.ver)).rejects.toThrow('重新选择');
  expect(await repo.listPendingFamilyItems()).toEqual([{ ...local, remote }]);
});

it('同一版本允许删除一次，保留未同步的答题快照', async () => {
  const saved = await repo.saveFamilyItem(item);
  const removed = await repo.saveFamilyItem(tombstone, true, saved.ver);
  expect(removed.packBeforeDelete?.ver).toBe(saved.ver);
  expect(removed.ver).toBe(saved.ver + 1);
  await expect(repo.saveFamilyItem(tombstone, true, saved.ver)).rejects.toThrow('重新选择');
  expect(await repo.listPendingFamilyItems()).toEqual([removed]);
});
