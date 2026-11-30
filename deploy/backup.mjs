// 一致性备份：VACUUM INTO 出一个独立的库文件，保留 14 天。用法：node backup.mjs <库文件> <备份目录>
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const [db, dir] = process.argv.slice(2);
if (!db || !dir) throw new Error('用法：node backup.mjs <库文件> <备份目录>');
const out = join(dir, `kids-typing-${new Date().toISOString().slice(0, 10)}.db`);
rmSync(out, { force: true });
const conn = new DatabaseSync(db);
conn.exec('PRAGMA busy_timeout = 5000');
conn.prepare('VACUUM INTO ?').run(out);
conn.close();
const old = Date.now() - 14 * 86400000;
for (const f of readdirSync(dir))
  if (/^kids-typing-\d{4}-\d{2}-\d{2}\.db$/.test(f) && statSync(join(dir, f)).mtimeMs < old)
    rmSync(join(dir, f));
console.log('backup', out);
