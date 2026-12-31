// 区分本局记录已保存与本局通关、排行、奖励资格。by AI.Coding
import type { RunSyncInfo } from '../store/repo';

export function resultRunFeedback(
  sync: RunSyncInfo | undefined,
  challenge: boolean,
  online: boolean,
  needRescue = false,
) {
  if (sync?.status === 'rejected')
    return {
      credited: false,
      rescue: false,
      saved: false,
      retry: true,
      lessonCleared: sync.lessonCleared === true,
      message: '云端未接受这条成绩 · 记录已保存在本机。再练一次吧。',
    };
  if (sync?.suspicious)
    return {
      credited: false,
      rescue: false,
      saved: false,
      retry: true,
      lessonCleared: sync.lessonCleared === true,
      message: `本局已保存，未计入${challenge ? '挑战' : ''}通关或排行。按平时的节奏再练一次吧。`,
    };
  let message = '';
  if (sync?.status === 'pending')
    message = online ? '待同步 · 成绩已保存在本机' : '待同步 · 联网后自动上传';
  if (sync?.status === 'synced') message = '成绩已存到云端';
  return {
    credited: true,
    rescue: needRescue,
    saved: sync?.status === 'synced',
    retry: false,
    lessonCleared: false,
    message,
  };
}
