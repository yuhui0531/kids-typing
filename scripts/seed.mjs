// 直接写入压测样本。用法：node scripts/seed.mjs <数据库路径> [家庭数] [记录数]。by AI.Coding
import { randomUUID } from 'node:crypto';
import { openDb, tx } from '../server/db.mjs';
import { DAY } from '../src/engine/time.ts';

const [path, familyArg = '5000', recordArg = '500000', ...extra] = process.argv.slice(2);
const families = Number(familyArg),
  records = Number(recordArg);
if (
  !path ||
  extra.length ||
  ![familyArg, recordArg].every((v) => /^\d+$/.test(v)) ||
  ![families, records].every(Number.isSafeInteger) ||
  (!families && records)
) {
  console.error(
    '用法：node scripts/seed.mjs <数据库路径> [家庭数=5000] [记录数=500000]；有记录时至少需要 1 个家庭',
  );
  process.exit(1);
}

const started = performance.now(),
  now = Date.now();
const db = openDb(path);
// 选择真实的随机出题课，长度遵循 U8–U10 的课程规则。
const lessonIds = [
  '8-1',
  '8-2',
  '8-3',
  '8-4',
  '8-5',
  '8-6',
  '9-1',
  '9-2',
  '9-3',
  '9-4',
  '9-5',
  '10-1',
];
const avatars = ['bear', 'cat', 'fox', 'koala'];
const random = (max) => Math.floor(Math.random() * max);
const between = (a, b) => a + random(b - a + 1);
const members = [];
try {
  tx(db, () => {
    const family = db.prepare(
      'INSERT INTO families(id,name,account,pw_hash,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',
    );
    const member = db.prepare(
      'INSERT INTO members(id,family_id,nickname,avatar,settings_json,created_at,joined_at,edited_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',
    );
    const progress = db.prepare(
      'INSERT INTO progress(member_id,lesson_id,data_json,updated_at) VALUES(?,?,?,?)',
    );
    const stat = db.prepare(
      'INSERT INTO key_stats(member_id,key,stat_json,updated_at) VALUES(?,?,?,?)',
    );
    const record =
      db.prepare(`INSERT INTO records(member_id,client_id,family_id,ver,kind,ref_id,started_at,duration_ms,complete,target_chars,first_try_correct,extra_errors,accuracy,cpm,wpm,median_ms,max_combo,suspicious,applied,received_at,updated_at)
      VALUES(?,?,?,1,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    const keys = db.prepare(
      'INSERT INTO record_keys(member_id,client_id,per_key_json) VALUES(?,?,?)',
    );
    const batch = randomUUID().slice(0, 8),
      latestJoin = now - 10 * 60000;
    for (let f = 0; f < families; f++) {
      const id = randomUUID(),
        created = between(now - 364 * DAY, latestJoin);
      family.run(
        id,
        '海岛家庭 ' + (f + 1),
        's' + batch + '-' + (f + 1),
        'seed-placeholder',
        f % 23 === 22 ? 'disabled' : 'active',
        created,
        created,
      );
      // 保证第一家有成员，即使只造一个家庭也能插入指定条数。
      const count = (f + 1) % 7;
      for (let j = 0; j < count; j++) {
        const mid = randomUUID(),
          joined = between(created, latestJoin);
        const original =
          j % 3 === 2 ? Math.max(now - 365 * DAY, joined - random(14 * DAY)) : joined;
        member.run(
          mid,
          id,
          '岛员 ' + (f + 1) + '-' + (j + 1),
          avatars[(f + j) % avatars.length],
          '{}',
          original,
          joined,
          joined,
          joined,
        );
        members.push({ id: mid, family: id, joined });
        if ((f + j) % 3 === 0) {
          const passed = between(joined, now),
            n = between(1, lessonIds.length);
          for (const lesson of lessonIds.slice(0, n)) {
            progress.run(
              mid,
              lesson,
              JSON.stringify({
                stars: between(1, 3),
                bestAccuracy: 0.95,
                bestWpm: 30,
                attempts: 2,
                failStreak: 0,
                provisional: false,
                firstPassedAt: passed,
              }),
              passed,
            );
          }
          stat.run(
            mid,
            'f',
            JSON.stringify({ emaErr: 0.04, emaMs: 400, n: 75, confusions: {}, updatedAt: passed }),
            passed,
          );
        }
      }
    }
    for (let i = 0; i < records; i++) {
      const m = members[random(members.length)],
        client = randomUUID();
      const roll = random(10),
        kind = roll < 6 ? 'lesson' : roll < 9 ? 'drill' : 'game';
      const ref =
        kind === 'lesson'
          ? lessonIds[random(lessonIds.length)]
          : kind === 'drill'
            ? 'daily'
            : 'rain:letters';
      const chars = ref === '10-1' ? 12 : between(60, 110);
      const ms = between(35000, 105000),
        at = between(m.joined, now - ms),
        end = at + ms;
      const correct = chars - random(Math.ceil(chars / 5)),
        cpm = (chars * 60000) / ms;
      const complete = i % 19 !== 18 ? 1 : 0,
        suspicious = i % 101 === 100 ? 1 : 0;
      record.run(
        m.id,
        client,
        m.family,
        kind,
        ref,
        at,
        ms,
        complete,
        chars,
        correct,
        random(4),
        correct / chars,
        cpm,
        cpm / 5,
        310,
        correct,
        suspicious,
        complete,
        end,
        end,
      );
      if (kind !== 'game' && i % 3 === 0)
        keys.run(
          m.id,
          client,
          JSON.stringify({ f: { n: chars, err: chars - correct, medianMs: 310 } }),
        );
    }
  });
} finally {
  db.close();
}
console.log(
  '已写入 ' +
    families +
    ' 个家庭、' +
    members.length +
    ' 个成员、' +
    records +
    ' 条记录，耗时 ' +
    ((performance.now() - started) / 1000).toFixed(2) +
    ' 秒',
);
