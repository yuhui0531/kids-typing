import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, expect, it, vi } from 'vitest';
import type { FamilyItem } from '../activities/types';
import { openDb } from './db';
import { Repo } from './repo';

const author = { familyId: 'home', memberId: 'child', parent: true };
const settings = { sound: false, voice: false, animations: true };
let repo: Repo;

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  repo = new Repo(await openDb());
  for (const id of [author.memberId, 'sibling'])
    await repo.updateProfile({ id, avatar: 'cat', createdAt: 1, settings });
});

async function sameVersionConflict(
  type: string,
  initial: FamilyItem['json'],
  draft: FamilyItem['json'],
) {
  const row = {
    id: `${type}-one`,
    familyId: author.familyId,
    memberId: author.memberId,
    type,
    json: initial,
    deleted: false,
  };
  const first = await repo.saveFamilyItem(row, author.parent);
  await repo.ackFamilyItems([
    {
      id: first.id,
      ver: first.ver,
      item: { ...row, ver: first.ver, createdAt: first.createdAt, updatedAt: first.updatedAt },
    },
  ]);
  const local = await repo.saveFamilyItem({ ...row, json: draft }, author.parent, first.ver);
  const remote = {
    ...row,
    ver: local.ver,
    createdAt: first.createdAt,
    updatedAt: local.updatedAt + 1,
  };
  await repo.ackFamilyItems([{ id: local.id, ver: local.ver, item: remote }]);
  return { local, remote };
}

it('两端冲突的同版卡包仅本家庭作者在 PIN 验证后可原样另存，计数只清一次', async () => {
  const initial = { title: '远端版本', mode: 'en', cards: ['sun', 'moon', 'rain', 'wind'] };
  const draft = { ...initial, title: '本机修改', cards: ['snow', 'ice', 'flower', 'cloud'] };
  const { local, remote } = await sameVersionConflict('pack', initial, draft);
  expect((await repo.countSyncItems()).rejected).toBe(1);
  expect(await repo.listRejectedFamilyItems(author.memberId)).toMatchObject([
    { item: { id: local.id, ver: local.ver, json: local.json } },
  ]);
  expect(await repo.listRejectedFamilyItems('sibling')).toEqual([]);
  for (const scope of [
    { ...author, familyId: 'other' },
    { ...author, memberId: 'sibling' },
    { ...author, parent: false },
  ]) {
    expect(await repo.resolveRejectedFamilyItem(scope, local, 'copy')).toBe(false);
    expect(await repo.resolveRejectedFamilyItem(scope, local, 'discard')).toBe(false);
  }
  expect((await repo.countSyncItems()).rejected).toBe(1);
  expect(
    await Promise.all([
      repo.resolveRejectedFamilyItem(author, local, 'copy'),
      repo.resolveRejectedFamilyItem(author, local, 'copy'),
    ]),
  ).toEqual([true, false]);
  expect(await repo.getFamilyItem(local.id)).toEqual(remote);
  const pending = await repo.listPendingFamilyItems();
  expect(pending).toMatchObject([{ ver: 1, memberId: author.memberId, json: draft }]);
  expect(pending[0]?.id).not.toBe(local.id);
  expect(await repo.countSyncItems()).toMatchObject({ packs: 1, rejected: 0 });
});

it('纸条和作品的冲突原文可找回，另存或明确放弃后不改云端确认的内容', async () => {
  const scope = { ...author, parent: false };
  const note = await sameVersionConflict(
    'note',
    { to: 'sibling', text: '远端原文' },
    { to: 'sibling', text: '本机原文  保留空格' },
  );
  const creation = await sameVersionConflict(
    'creation',
    { text: '已确认的作品' },
    { text: '本机修改的作品' },
  );
  expect(await repo.listRejectedFamilyItems(author.memberId)).toMatchObject([
    { item: { json: creation.local.json } },
    { item: { json: note.local.json } },
  ]);
  expect(await repo.resolveRejectedFamilyItem(scope, { ...note.local, ver: 1 }, 'discard')).toBe(
    false,
  );
  expect(await repo.resolveRejectedFamilyItem(scope, note.local, 'copy')).toBe(true);
  expect(await repo.resolveRejectedFamilyItem(scope, creation.local, 'discard')).toBe(true);
  expect(await repo.getFamilyItem(note.local.id)).toEqual(note.remote);
  expect(await repo.getFamilyItem(creation.local.id)).toEqual(creation.remote);
  expect(await repo.listPendingFamilyItems()).toMatchObject([{ json: note.local.json }]);
  expect(await repo.countSyncItems()).toMatchObject({ works: 1, rejected: 0 });
});

it('绑定旧纸条的冲突回执不另寄，原文仍保留直到明确放弃', async () => {
  const initial = { to: 'sibling', replyTo: 'original', mode: 'reply', text: '远端回答' };
  const { local, remote } = await sameVersionConflict('note', initial, {
    ...initial,
    text: '本机回答',
  });
  expect(await repo.resolveRejectedFamilyItem(author, local, 'copy')).toBe(false);
  expect(await repo.listRejectedFamilyItems(author.memberId)).toMatchObject([
    { item: { id: local.id, ver: local.ver, json: local.json } },
  ]);
  expect(await repo.resolveRejectedFamilyItem(author, local, 'discard')).toBe(true);
  expect(await repo.getFamilyItem(local.id)).toEqual(remote);
  expect(await repo.listPendingFamilyItems()).toEqual([]);
  expect((await repo.countSyncItems()).rejected).toBe(0);
});

it('根纸条永久被拒并放弃后，抛弃正文但保留其依赖回执所需的拒绝状态', async () => {
  const own = await repo.saveFamilyItem({
    familyId: author.familyId,
    memberId: author.memberId,
    id: 'bad-note',
    type: 'note',
    json: { to: 'sibling', text: '家人隐私' },
    deleted: false,
  });
  await repo.ackFamilyItems([{ id: own.id, ver: own.ver, reason: 'bad family item content' }]);
  expect(await repo.resolveRejectedFamilyItem(author, own, 'discard')).toBe(true);
  expect(await repo.listRejectedFamilyItems(author.memberId)).toEqual([]);
  expect((await repo.countSyncItems()).rejected).toBe(0);
  expect(await repo.getMeta(`family-item-rejections:${author.memberId}`)).toMatchObject([
    { item: { id: own.id, json: null }, resolved: true },
  ]);
  expect(await repo.hasRejectedFamilyItem(author.familyId, author.memberId, own.id)).toBe(true);
  expect(await repo.hasRejectedFamilyItem('elsewhere', author.memberId, own.id)).toBe(false);
});
