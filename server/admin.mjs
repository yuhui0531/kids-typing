// 管理后台 API（/api/admin/*）。管理员与家庭分表、不同 Cookie。family-design 3.3、6.x。
import { randomUUID } from 'node:crypto';
import { tx } from './db.mjs';
import {
  LIMITS,
  cookie,
  hashSecret,
  limiter,
  newCode,
  newToken,
  parseCookies,
  sha256,
  verifySecret,
} from './security.mjs';
import { DAY, dayStart, monthStart, nextMonthStart, parseYmd, weekStart } from '../src/engine/time';
import { LESSONS } from '../src/content/lessons';

const ADMIN_SESSION_MS = 7 * DAY;
const PAGE = 20;
const H8 = 8 * 3600000;

// ---------- 口径的 SQL 版本（与 src/engine/metrics.ts 同义，测试里用同一组数据核对） ----------
export const EFF = `r.kind IN ('lesson','drill') AND NOT (r.kind = 'lesson' AND r.ref_id LIKE '0-%')
  AND r.target_chars > 0 AND (r.complete = 1 OR r.duration_ms >= 30000)`;
export const SAMPLE = `${EFF} AND r.complete = 1 AND r.suspicious = 0`;
const NOT_IME = `NOT (r.kind = 'lesson' AND r.ref_id LIKE '10-%')`;
const dayOf = (col) => `CAST((${col} + ${H8}) / ${DAY} AS INTEGER)`;
/** 家庭集合：截至期末已注册、当前没有禁用 */
const FAMSET = `f.status = 'active' AND f.created_at < $end`;
/** 同一个家庭集合，用在记录上：排除少数不在集合里的家庭，比逐行 JOIN 快（能只走覆盖索引） */
const RECSET = `r.family_id NOT IN (SELECT id FROM families WHERE status != 'active' OR created_at >= $end)`;

/** 自定义范围：from/to 为 'YYYY-MM-DD'（含 to 这一天），最长 366 天 */
export function parseRange(url, now) {
  const from = parseYmd(url.searchParams.get('from') ?? '');
  const toDay = parseYmd(url.searchParams.get('to') ?? '');
  if (from === null || toDay === null || toDay < from || toDay - from > 365 * DAY) return null;
  const end = toDay + DAY;
  return { from, end, asOf: Math.min(end, now) };
}

const UNITS = [
  ...new Set(LESSONS.filter((l) => l.kind === 'lesson' && l.unit > 0).map((l) => l.unit)),
];
const UNIT_LESSONS = new Map(
  UNITS.map((u) => [
    u,
    LESSONS.filter((l) => l.unit === u && l.kind === 'lesson').map((l) => l.id),
  ]),
);

export function adminRoutes({
  db,
  now,
  fail,
  audit,
  deleteFamily,
  memberOut,
  recordOut,
  exportMember,
}) {
  // 同一组命名参数（$from/$end）给多条 SQL 共用，不用的参数忽略
  const q = (sql) => {
    const st = db.prepare(sql);
    st.setAllowUnknownNamedParameters(true);
    return st;
  };
  const lim = limiter(db, now);
  const clearCookie = cookie('kt_a', '', '/api/admin', 0);
  const routes = [];
  const route = (method, pattern, fn) =>
    routes.push({
      method,
      re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'),
      fn,
    });

  function auth(req, { allowMustChange = false } = {}) {
    const token = parseCookies(req.headers.cookie).kt_a;
    if (!token) fail(401, 'login required');
    const h = sha256(token);
    const login = q('SELECT * FROM admin_logins WHERE token_hash = ?').get(h);
    if (!login || login.expires_at <= now()) fail(401, 'login required', { clear: true });
    const admin = q('SELECT * FROM admins WHERE id = ?').get(login.admin_id);
    if (!admin) fail(401, 'login required', { clear: true });
    if (admin.must_change_pw && !allowMustChange) fail(403, 'must change password');
    q('UPDATE admin_logins SET expires_at = ? WHERE token_hash = ?').run(
      now() + ADMIN_SESSION_MS,
      h,
    );
    return admin;
  }
  const startSession = (adminId) => {
    const token = newToken();
    q('INSERT INTO admin_logins (token_hash, admin_id, expires_at) VALUES (?,?,?)').run(
      sha256(token),
      adminId,
      now() + ADMIN_SESSION_MS,
    );
    return cookie('kt_a', token, '/api/admin', ADMIN_SESSION_MS / 1000);
  };
  const adminOut = (a) => ({ id: a.id, user: a.user, mustChangePassword: !!a.must_change_pw });

  route('POST', '/api/admin/login', async ({ body, ip }) => {
    const user = String(body.user ?? '')
      .trim()
      .toLowerCase();
    const keys = [`a:${user}`, `ip:${ip}|${user}`];
    const until = lim.lockedUntil('admin', keys);
    if (until) fail(429, 'locked', { lockedUntil: until });
    const a = q('SELECT * FROM admins WHERE user = ?').get(user);
    const ok = await verifySecret(String(body.password ?? ''), a?.pw_hash);
    audit(
      'admin',
      a?.id ?? null,
      ok ? 'admin.login' : 'admin.login-failed',
      'admin',
      a?.id ?? null,
    );
    if (!ok) {
      lim.fail('admin', keys, LIMITS.admin);
      const u2 = lim.lockedUntil('admin', keys);
      if (u2) fail(429, 'locked', { lockedUntil: u2 });
      fail(401, 'wrong user or password');
    }
    lim.reset('admin', keys);
    return { body: adminOut(a), cookie: startSession(a.id) };
  });

  route('POST', '/api/admin/logout', ({ req }) => {
    const token = parseCookies(req.headers.cookie).kt_a;
    if (token) q('DELETE FROM admin_logins WHERE token_hash = ?').run(sha256(token));
    return { status: 204, cookie: clearCookie };
  });

  route('GET', '/api/admin/me', ({ req }) => ({
    body: adminOut(auth(req, { allowMustChange: true })),
  }));

  route('POST', '/api/admin/password', async ({ req, body }) => {
    const a = auth(req, { allowMustChange: true });
    if (typeof body.new !== 'string' || body.new.length < 10 || body.new.length > 128)
      fail(400, 'bad input');
    const keys = [`a:${a.user}`];
    if (lim.lockedUntil('admin', keys)) fail(429, 'locked');
    if (!(await verifySecret(String(body.old ?? ''), a.pw_hash))) {
      lim.fail('admin', keys, LIMITS.admin);
      fail(403, 'wrong password');
    }
    const h = await hashSecret(body.new);
    tx(db, () => {
      q('UPDATE admins SET pw_hash = ?, must_change_pw = 0 WHERE id = ?').run(h, a.id);
      q('DELETE FROM admin_logins WHERE admin_id = ?').run(a.id);
      audit('admin', a.id, 'admin.password', 'admin', a.id);
    });
    return { status: 204, cookie: startSession(a.id) };
  });

  // ---------- Dashboard ----------
  const rangeOr400 = (url) => parseRange(url, now()) ?? fail(400, 'bad range');

  const dashCache = new Map();
  function dashboard({ from, end, asOf }) {
    const p = { $from: from, $end: end };
    const one = (sql, params = p) => q(sql).get(params);
    const all = (sql, params = p) => q(sql).all(params);
    const famTotal = one(
      `SELECT COUNT(*) n, SUM(status != 'active') disabled FROM families WHERE created_at < $end`,
    );
    const famSet = one(`SELECT COUNT(*) n FROM families f WHERE ${FAMSET}`).n;
    const famNew = one(
      `SELECT COUNT(*) n FROM families f WHERE ${FAMSET} AND f.created_at >= $from`,
    ).n;
    const famActive = one(
      `SELECT COUNT(DISTINCT r.family_id) n FROM records r
       WHERE ${RECSET} AND ${EFF} AND r.started_at >= $from AND r.started_at < $end`,
    ).n;
    const MEMSET = `m.joined_at < $end AND m.family_id IN (SELECT f.id FROM families f WHERE ${FAMSET})`;
    const memTotal = one(`SELECT COUNT(*) n FROM members m WHERE ${MEMSET}`).n;
    const memNew = one(
      `SELECT COUNT(*) n FROM members m WHERE ${MEMSET} AND m.joined_at >= $from`,
    ).n;
    const activeIn = (a, b) =>
      one(
        `SELECT COUNT(DISTINCT r.member_id) n FROM records r
         WHERE ${RECSET} AND ${EFF} AND r.started_at >= $a AND r.started_at < $b`,
        { $end: end, $a: a, $b: Math.min(b, end) },
      ).n;
    const memActive = activeIn(from, end);
    const practice = (a, cond) =>
      one(
        `SELECT COUNT(*) n, COALESCE(SUM(r.duration_ms), 0) ms FROM records r
         WHERE ${RECSET} AND ${cond} AND r.started_at >= $a AND r.started_at < $end`,
        { $end: end, $a: a },
      );
    const learn = one(
      `SELECT SUM(r.first_try_correct) ftc, SUM(r.target_chars) tc,
        SUM(CASE WHEN ${NOT_IME} THEN r.wpm * r.target_chars END) wn,
        SUM(CASE WHEN ${NOT_IME} THEN r.target_chars END) wd
       FROM records r
       WHERE ${RECSET} AND ${SAMPLE} AND r.started_at >= $from AND r.started_at < $end`,
    );
    // 单元达标：截至期末，该单元全部正课的 firstPassedAt 都早于期末
    const passed = all(
      `SELECT pr.member_id, pr.lesson_id FROM progress pr JOIN members m ON m.id = pr.member_id
       WHERE ${MEMSET} AND json_extract(pr.data_json, '$.firstPassedAt') < $end`,
    );
    const byMember = new Map();
    for (const r of passed)
      (byMember.get(r.member_id) ?? byMember.set(r.member_id, new Set()).get(r.member_id)).add(
        r.lesson_id,
      );
    const unitCleared = UNITS.map((u) => ({
      unit: u,
      members: [...byMember.values()].filter((s) => UNIT_LESSONS.get(u).every((id) => s.has(id)))
        .length,
    }));
    const last = asOf - 1;
    const cards = {
      families: { value: famTotal.n, disabled: famTotal.disabled ?? 0, kind: 'cumulative' },
      newFamilies: { value: famNew, kind: 'period' },
      activeFamilies: { value: famActive, kind: 'period' },
      inactiveFamilies: { value: famSet - famActive, kind: 'period' },
      avgMembers: { value: famSet ? memTotal / famSet : null, kind: 'cumulative' },
      members: { value: memTotal, kind: 'cumulative' },
      newMembers: { value: memNew, kind: 'period' },
      activeMembers: { value: memActive, kind: 'period' },
      inactiveMembers: { value: memTotal - memActive, kind: 'period' },
      practice: { ...practice(from, EFF), kind: 'period' },
      cumPractice: { ...practice(0, EFF), kind: 'cumulative' },
      games: { ...practice(from, `r.kind = 'game'`), kind: 'period' },
      accuracy: { value: learn.tc ? learn.ftc / learn.tc : null, kind: 'period' },
      wpm: { value: learn.wd ? learn.wn / learn.wd : null, kind: 'period' },
      dau: { value: activeIn(dayStart(last), dayStart(last) + DAY), kind: 'period' },
      wau: { value: activeIn(weekStart(last), weekStart(last) + 7 * DAY), kind: 'period' },
      mau: { value: activeIn(monthStart(last), nextMonthStart(last)), kind: 'period' },
    };
    // 图表：按天（UTC+8）
    const d0 = Math.floor((from + H8) / DAY);
    const days = Math.round((end - from) / DAY);
    const series = (rows, keys) => {
      const m = new Map(rows.map((r) => [r.d, r]));
      return Array.from({ length: days }, (_, i) => {
        const r = m.get(d0 + i) ?? {};
        return Object.fromEntries([['day', from + i * DAY], ...keys.map((k) => [k, r[k] ?? 0])]);
      });
    };
    const cumBefore = (sql) => one(sql).n;
    const famDaily = series(
      all(
        `SELECT ${dayOf('f.created_at')} d, COUNT(*) n FROM families f WHERE ${FAMSET} AND f.created_at >= $from GROUP BY d`,
      ),
      ['n'],
    );
    let acc = cumBefore(
      `SELECT COUNT(*) n FROM families f WHERE f.status = 'active' AND f.created_at < $from`,
    );
    for (const r of famDaily) r.total = acc += r.n;
    const memDaily = series(
      all(
        `SELECT ${dayOf('m.joined_at')} d, COUNT(*) n FROM members m WHERE ${MEMSET} AND m.joined_at >= $from GROUP BY d`,
      ),
      ['n'],
    );
    acc = cumBefore(
      `SELECT COUNT(*) n FROM members m WHERE m.joined_at < $from AND m.family_id IN (SELECT f.id FROM families f WHERE ${FAMSET})`,
    );
    for (const r of memDaily) r.total = acc += r.n;
    const sizes = all(
      `SELECT MIN(c, 5) size, COUNT(*) n FROM (SELECT f.id, (SELECT COUNT(*) FROM members m WHERE m.family_id = f.id AND m.joined_at < $end) c
       FROM families f WHERE ${FAMSET}) GROUP BY size`,
    );
    const charts = {
      families: famDaily,
      members: memDaily,
      sizes: [0, 1, 2, 3, 4, 5].map((s) => ({
        size: s,
        n: sizes.find((x) => x.size === s)?.n ?? 0,
      })),
      active: series(
        all(
          `SELECT ${dayOf('r.started_at')} d, COUNT(DISTINCT r.family_id) families, COUNT(DISTINCT r.member_id) members
           FROM records r
           WHERE ${RECSET} AND ${EFF} AND r.started_at >= $from AND r.started_at < $end GROUP BY d`,
        ),
        ['families', 'members'],
      ),
      practice: series(
        all(
          `SELECT ${dayOf('r.started_at')} d, COUNT(*) n, COUNT(DISTINCT r.member_id) members, SUM(r.duration_ms) ms
           FROM records r
           WHERE ${RECSET} AND ${EFF} AND r.started_at >= $from AND r.started_at < $end GROUP BY d`,
        ),
        ['n', 'members', 'ms'],
      ),
      learning: series(
        all(
          `SELECT ${dayOf('r.started_at')} d, 1.0 * SUM(r.first_try_correct) / SUM(r.target_chars) accuracy,
             SUM(CASE WHEN ${NOT_IME} THEN r.wpm * r.target_chars END) / SUM(CASE WHEN ${NOT_IME} THEN r.target_chars END) wpm
           FROM records r
           WHERE ${RECSET} AND ${SAMPLE} AND r.started_at >= $from AND r.started_at < $end GROUP BY d`,
        ),
        ['accuracy', 'wpm'],
      ).map((r) => ({ ...r, accuracy: r.accuracy || null, wpm: r.wpm || null })),
    };
    const recentFamilies = all(
      `SELECT f.id, f.name, f.account, f.created_at createdAt, f.status,
        (SELECT COUNT(*) FROM members m WHERE m.family_id = f.id) members
       FROM families f WHERE f.created_at < $end ORDER BY f.created_at DESC LIMIT 10`,
      { $end: end },
    );
    const recentRecords = all(
      `SELECT r.*, f.name family_name, m.nickname, m.avatar FROM records r
       JOIN families f ON f.id = r.family_id JOIN members m ON m.id = r.member_id
       WHERE r.started_at < $end ORDER BY r.started_at DESC LIMIT 20`,
      { $end: end },
    ).map((r) => ({
      ...recordOut(r),
      familyName: r.family_name,
      nickname: r.nickname,
      avatar: r.avatar,
    }));
    return { from, end, asOf, cards, unitCleared, charts, recentFamilies, recentRecords };
  }

  route('GET', '/api/admin/dashboard', ({ req, url }) => {
    auth(req);
    const range = rangeOr400(url);
    // ponytail: 60 秒结果缓存。50 万条时首次约 1 秒；要更快就加按天的汇总表
    const key = `${range.from}|${range.end}`;
    const hit = dashCache.get(key);
    if (hit && hit.at > now() - 60000) return { body: hit.body };
    const body = dashboard(range);
    if (dashCache.size > 50) dashCache.clear();
    dashCache.set(key, { at: now(), body });
    return { body };
  });

  // 下钻：卡片和列表用同一个家庭集合、时间范围、有效规则和截至时间
  const DRILL = {
    families: { type: 'family', where: `f.created_at < $end` },
    newFamilies: { type: 'family', where: `${FAMSET} AND f.created_at >= $from` },
    activeFamilies: {
      type: 'family',
      where: `${FAMSET} AND EXISTS (SELECT 1 FROM records r WHERE r.family_id = f.id AND ${EFF} AND r.started_at >= $from AND r.started_at < $end)`,
    },
    inactiveFamilies: {
      type: 'family',
      where: `${FAMSET} AND NOT EXISTS (SELECT 1 FROM records r WHERE r.family_id = f.id AND ${EFF} AND r.started_at >= $from AND r.started_at < $end)`,
    },
    members: { type: 'member', where: `m.joined_at < $end` },
    newMembers: { type: 'member', where: `m.joined_at < $end AND m.joined_at >= $from` },
    activeMembers: {
      type: 'member',
      where: `m.joined_at < $end AND EXISTS (SELECT 1 FROM records r WHERE r.member_id = m.id AND ${EFF} AND r.started_at >= $from AND r.started_at < $end)`,
    },
    inactiveMembers: {
      type: 'member',
      where: `m.joined_at < $end AND NOT EXISTS (SELECT 1 FROM records r WHERE r.member_id = m.id AND ${EFF} AND r.started_at >= $from AND r.started_at < $end)`,
    },
    practice: { type: 'record', where: `${EFF} AND r.started_at >= $from AND r.started_at < $end` },
    cumPractice: { type: 'record', where: `${EFF} AND r.started_at < $end` },
    games: {
      type: 'record',
      where: `r.kind = 'game' AND r.started_at >= $from AND r.started_at < $end`,
    },
    learning: {
      type: 'record',
      where: `${SAMPLE} AND r.started_at >= $from AND r.started_at < $end`,
    },
  };

  const pageOf = (url) => Math.max(1, Number(url.searchParams.get('page')) || 1);
  const FAMILY_SORT = {
    created: 'f.created_at',
    name: 'f.name',
    members: 'members',
    active: 'last_active',
    suspicious: 'suspicious',
  };
  const familyRows = (where, params, url) => {
    const sort = FAMILY_SORT[url.searchParams.get('sort')] ?? 'f.created_at';
    const dir = url.searchParams.get('dir') === 'asc' ? 'ASC' : 'DESC';
    const base = `FROM families f WHERE ${where}`;
    const total = q(`SELECT COUNT(*) n ${base}`).get(params).n;
    const rows = q(
      `SELECT f.id, f.name, f.account, f.status, f.created_at createdAt,
        (SELECT COUNT(*) FROM members m WHERE m.family_id = f.id) members,
        (SELECT MAX(r.started_at) FROM records r WHERE r.family_id = f.id) last_active,
        (SELECT COUNT(*) FROM records r WHERE r.family_id = f.id AND r.suspicious = 1) suspicious
       ${base} ORDER BY ${sort} ${dir}, f.id LIMIT ${PAGE} OFFSET ${(pageOf(url) - 1) * PAGE}`,
    )
      .all(params)
      .map(({ last_active, ...r }) => ({ ...r, lastActiveAt: last_active }));
    return { total, page: pageOf(url), pageSize: PAGE, rows };
  };
  const memberRows = (where, params, url) => {
    const base = `FROM members m JOIN families f ON f.id = m.family_id WHERE ${where}`;
    const total = q(`SELECT COUNT(*) n ${base}`).get(params).n;
    const sort =
      { created: 'm.created_at', active: 'last_active', name: 'm.nickname' }[
        url.searchParams.get('sort')
      ] ?? 'm.joined_at';
    const dir = url.searchParams.get('dir') === 'asc' ? 'ASC' : 'DESC';
    const rows = q(
      `SELECT m.*, f.name family_name,
        (SELECT MAX(r.started_at) FROM records r WHERE r.member_id = m.id) last_active,
        (SELECT COUNT(*) FROM progress p WHERE p.member_id = m.id AND json_extract(p.data_json, '$.firstPassedAt') IS NOT NULL) passed
       ${base} ORDER BY ${sort} ${dir}, m.id LIMIT ${PAGE} OFFSET ${(pageOf(url) - 1) * PAGE}`,
    )
      .all(params)
      .map((m) => ({
        ...memberOut(m),
        familyId: m.family_id,
        familyName: m.family_name,
        lastActiveAt: m.last_active,
        passedLessons: m.passed,
      }));
    return { total, page: pageOf(url), pageSize: PAGE, rows };
  };
  const recordRows = (where, params, url) => {
    const base = `FROM records r JOIN families f ON f.id = r.family_id JOIN members m ON m.id = r.member_id WHERE ${where}`;
    const sum = q(
      `SELECT COUNT(*) n, COALESCE(SUM(r.duration_ms), 0) ms, SUM(r.first_try_correct) ftc, SUM(r.target_chars) tc,
        SUM(CASE WHEN ${NOT_IME} THEN r.wpm * r.target_chars END) wn, SUM(CASE WHEN ${NOT_IME} THEN r.target_chars END) wd ${base}`,
    ).get(params);
    const rows = q(
      `SELECT r.*, f.name family_name, m.nickname, m.avatar ${base}
       ORDER BY r.started_at ${url.searchParams.get('dir') === 'asc' ? 'ASC' : 'DESC'}, r.client_id
       LIMIT ${PAGE} OFFSET ${(pageOf(url) - 1) * PAGE}`,
    )
      .all(params)
      .map((r) => ({
        ...recordOut(r),
        familyId: r.family_id,
        familyName: r.family_name,
        nickname: r.nickname,
        avatar: r.avatar,
      }));
    return {
      total: sum.n,
      sum: {
        ms: sum.ms,
        accuracy: sum.tc ? sum.ftc / sum.tc : null,
        wpm: sum.wd ? sum.wn / sum.wd : null,
      },
      page: pageOf(url),
      pageSize: PAGE,
      rows,
    };
  };

  route('GET', '/api/admin/drill', ({ req, url }) => {
    auth(req);
    const { from, end } = rangeOr400(url);
    const d = DRILL[url.searchParams.get('metric')] ?? fail(400, 'bad metric');
    const params = { $from: from, $end: end };
    const famFilter = `f.status = 'active' AND f.created_at < $end`;
    if (d.type === 'family') return { body: familyRows(d.where, params, url) };
    if (d.type === 'member')
      return { body: memberRows(`${famFilter} AND ${d.where}`, params, url) };
    return { body: recordRows(`${famFilter} AND ${d.where}`, params, url) };
  });

  // ---------- 家庭 ----------
  route('GET', '/api/admin/families', ({ req, url }) => {
    auth(req);
    const conds = ['1 = 1'];
    const params = {};
    const s = url.searchParams;
    if (s.get('q')) {
      conds.push(`(f.name LIKE $q ESCAPE '\\' OR f.account LIKE $q ESCAPE '\\')`);
      params.$q = `%${s.get('q').replace(/[\\%_]/g, (c) => '\\' + c)}%`;
    }
    if (['active', 'disabled'].includes(s.get('status'))) {
      conds.push('f.status = $status');
      params.$status = s.get('status');
    }
    if (s.get('suspicious') === '1')
      conds.push('EXISTS (SELECT 1 FROM records r WHERE r.family_id = f.id AND r.suspicious = 1)');
    return { body: familyRows(conds.join(' AND '), params, url) };
  });

  const ownFamily = (id) =>
    q('SELECT * FROM families WHERE id = ?').get(String(id)) ?? fail(404, 'not found');

  route('GET', '/api/admin/families/:id', ({ req, params }) => {
    auth(req);
    const f = ownFamily(params.id);
    const members = q('SELECT * FROM members WHERE family_id = ? ORDER BY joined_at')
      .all(f.id)
      .map(memberOut);
    const summary = q(
      `SELECT COUNT(*) n, COALESCE(SUM(r.duration_ms), 0) ms, MAX(r.started_at) last,
        SUM(r.suspicious) suspicious FROM records r WHERE r.family_id = ? AND ${EFF}`,
    ).get(f.id);
    return {
      body: {
        family: {
          id: f.id,
          name: f.name,
          account: f.account,
          status: f.status,
          createdAt: f.created_at,
        },
        members,
        summary: {
          count: summary.n,
          ms: summary.ms,
          lastActiveAt: summary.last,
          suspicious: summary.suspicious ?? 0,
        },
      },
    };
  });

  const setStatus =
    (status) =>
    ({ req, params }) => {
      const a = auth(req);
      const f = ownFamily(params.id);
      tx(db, () => {
        q('UPDATE families SET status = ?, updated_at = ? WHERE id = ?').run(status, now(), f.id);
        if (status !== 'active') q('DELETE FROM logins WHERE family_id = ?').run(f.id);
        audit(
          'admin',
          a.id,
          status === 'active' ? 'family.enable' : 'family.disable',
          'family',
          f.id,
        );
      });
      return { status: 204 };
    };
  route('POST', '/api/admin/families/:id/disable', setStatus('disabled'));
  route('POST', '/api/admin/families/:id/enable', setStatus('active'));

  route('POST', '/api/admin/families/:id/reset-password', async ({ req, params, body }) => {
    const a = auth(req);
    const f = ownFamily(params.id);
    const reason = String(body.reason ?? '').trim();
    if (!reason || reason.length > 200) fail(400, 'reason required');
    const temp = newCode(3);
    const h = await hashSecret(temp);
    tx(db, () => {
      q(
        'UPDATE families SET pw_hash = ?, must_change_pw = 1, temp_until = ?, updated_at = ? WHERE id = ?',
      ).run(h, now() + DAY, now(), f.id);
      q('DELETE FROM logins WHERE family_id = ?').run(f.id);
      audit('admin', a.id, 'family.reset-password', 'family', f.id, reason);
    });
    return { body: { tempPassword: temp, expiresAt: now() + DAY } };
  });

  route('DELETE', '/api/admin/families/:id', ({ req, params, body }) => {
    const a = auth(req);
    const f = ownFamily(params.id);
    const reason = String(body.reason ?? '').trim();
    if (String(body.confirmName ?? '').trim() !== f.name) fail(400, 'name mismatch');
    if (!reason || reason.length > 200) fail(400, 'reason required');
    deleteFamily(f.id, { type: 'admin', id: a.id }, reason);
    return { status: 204 };
  });

  // ---------- 成员 ----------
  route('GET', '/api/admin/members', ({ req, url }) => {
    auth(req);
    const s = url.searchParams;
    const conds = ['1 = 1'];
    const params = {};
    if (s.get('family')) {
      conds.push('m.family_id = $family');
      params.$family = s.get('family');
    }
    if (s.get('q')) {
      conds.push(`m.nickname LIKE $q ESCAPE '\\'`);
      params.$q = `%${s.get('q').replace(/[\\%_]/g, (c) => '\\' + c)}%`;
    }
    const week = `EXISTS (SELECT 1 FROM records r WHERE r.member_id = m.id AND ${EFF} AND r.started_at >= $since)`;
    if (s.get('active') === '1' || s.get('active') === '0') {
      conds.push(s.get('active') === '1' ? week : `NOT ${week}`);
      params.$since = now() - 7 * DAY;
    }
    return { body: memberRows(conds.join(' AND '), params, url) };
  });

  route('GET', '/api/admin/members/:id', ({ req, params }) => {
    auth(req);
    const m =
      q('SELECT * FROM members WHERE id = ?').get(String(params.id)) ?? fail(404, 'not found');
    const data = exportMember(m);
    return {
      body: {
        member: { ...memberOut(m), familyId: m.family_id },
        progress: data.progress,
        keyStats: data.keyStats,
        records: q('SELECT * FROM records WHERE member_id = ? ORDER BY started_at')
          .all(m.id)
          .map(recordOut),
      },
    };
  });

  // ---------- 练习记录 ----------
  route('GET', '/api/admin/records', ({ req, url }) => {
    auth(req);
    const s = url.searchParams;
    const conds = ['1 = 1'];
    const params = {};
    for (const [k, col] of [
      ['family', 'r.family_id'],
      ['member', 'r.member_id'],
      ['kind', 'r.kind'],
    ])
      if (s.get(k)) {
        conds.push(`${col} = $${k}`);
        params[`$${k}`] = s.get(k);
      }
    const from = parseYmd(s.get('from') ?? '');
    const to = parseYmd(s.get('to') ?? '');
    if (from !== null) {
      conds.push('r.started_at >= $from');
      params.$from = from;
    }
    if (to !== null) {
      conds.push('r.started_at < $to');
      params.$to = to + DAY;
    }
    if (s.get('suspicious') === '1') conds.push('r.suspicious = 1');
    return { body: recordRows(conds.join(' AND '), params, url) };
  });

  route('GET', '/api/admin/records/:member/:client', ({ req, params }) => {
    auth(req);
    const r =
      q('SELECT * FROM records WHERE member_id = ? AND client_id = ?').get(
        params.member,
        params.client,
      ) ?? fail(404, 'not found');
    const k = q('SELECT per_key_json FROM record_keys WHERE member_id = ? AND client_id = ?').get(
      params.member,
      params.client,
    );
    return { body: { ...recordOut(r), perKey: k ? JSON.parse(k.per_key_json) : null } };
  });

  route('GET', '/api/admin/audit', ({ req, url }) => {
    auth(req);
    const s = url.searchParams;
    const conds = ['1 = 1'];
    const params = {};
    if (s.get('action')) {
      conds.push('action = $action');
      params.$action = s.get('action');
    }
    const base = `FROM audit WHERE ${conds.join(' AND ')}`;
    const total = q(`SELECT COUNT(*) n ${base}`).get(params).n;
    const rows = q(
      `SELECT * ${base} ORDER BY id DESC LIMIT ${PAGE} OFFSET ${(pageOf(url) - 1) * PAGE}`,
    )
      .all(params)
      .map((a) => ({
        id: a.id,
        at: a.at,
        actorType: a.actor_type,
        actorId: a.actor_id,
        action: a.action,
        targetType: a.target_type,
        targetId: a.target_id,
        reason: a.reason,
      }));
    return { body: { total, page: pageOf(url), pageSize: PAGE, rows } };
  });

  return { routes, clearCookie };
}

/**
 * 首次启动：库里没有管理员、并且给了 ADMIN_USER 和 ADMIN_INITIAL_PASSWORD 才创建，标记必须改密码。
 * 已有管理员什么都不做。
 */
export async function initAdmin(db, env, log = console.log) {
  if (db.prepare('SELECT COUNT(*) n FROM admins').get().n > 0) return false;
  const user = String(env.ADMIN_USER ?? '')
    .trim()
    .toLowerCase();
  const pw = env.ADMIN_INITIAL_PASSWORD;
  if (!user || !pw) {
    log('没有管理员：设置 ADMIN_USER 和 ADMIN_INITIAL_PASSWORD（--env-file）后重启即可创建');
    return false;
  }
  db.prepare(
    'INSERT INTO admins (id, user, pw_hash, must_change_pw, created_at) VALUES (?,?,?,1,?)',
  ).run(randomUUID(), user, await hashSecret(pw), Date.now());
  log(`已创建管理员 ${user}：首次登录必须改密码。请删除 env 文件里的 ADMIN_INITIAL_PASSWORD`);
  return true;
}
