// 管理后台 API、会话和统计查询的快照授权。by AI.Coding
import { randomUUID } from 'node:crypto';
import { metricsPrivacyRevision, metricsRevision, tx, prepareNamed } from './db.mjs';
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
import { DAY, dayStart, parseYmd } from '../src/engine/time';
import { PAGE, readAdminQuery } from './admin-directory.mjs';
import { createDashboardSnapshots, DASHBOARD_TTL_MS } from './dashboard-snapshots.mjs';

import { EFF, SAMPLE, FAMSET } from './dashboard.mjs';
export { EFF, SAMPLE };

const ADMIN_SESSION_MS = 7 * DAY;
/** 自定义范围：from/to 为 'YYYY-MM-DD'（含 to 这一天），最长 366 天 */
export function parseRange(url, now) {
  const from = parseYmd(url.searchParams.get('from') ?? '');
  const toDay = parseYmd(url.searchParams.get('to') ?? '');
  if (from === null || toDay === null || toDay < from || toDay - from > 365 * DAY) return null;
  const end = toDay + DAY;
  return { from, end, asOf: Math.min(end, now) };
}

export function adminRoutes({
  db,
  now,
  fail,
  audit,
  deleteFamily,
  guardFamilyDeletion,
  memberOut,
  recordOut,
  learningSummary,
  readDashboard,
}) {
  const q = (sql) => prepareNamed(db, sql);
  const lim = limiter(db, now);
  const clearCookie = cookie('kt_a', '', '/api/admin', 0);
  const routes = [];
  const route = (method, pattern, fn) =>
    routes.push({
      method,
      re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'),
      fn,
    });

  /** 工作线程返回后只核查会话，避免后台等待中已经退出的请求继续接收行。 */
  function auth(req, { allowMustChange = false, renew = true, withSession = false } = {}) {
    const token = parseCookies(req.headers.cookie).kt_a;
    if (!token) fail(401, 'login required');
    const h = sha256(token);
    const login = q('SELECT * FROM admin_logins WHERE token_hash = ?').get(h);
    if (!login || login.expires_at <= now()) fail(401, 'login required', { clear: true });
    const admin = q('SELECT * FROM admins WHERE id = ?').get(login.admin_id);
    if (!admin) fail(401, 'login required', { clear: true });
    if (admin.must_change_pw && !allowMustChange) fail(403, 'must change password');
    if (renew) {
      q('UPDATE admin_logins SET expires_at = ? WHERE token_hash = ?').run(
        now() + ADMIN_SESSION_MS,
        h,
      );
    }
    return withSession ? { admin, session: h } : admin;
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

  const snapshots = createDashboardSnapshots(now);
  /** 普通业务更新使概览缓存失效，隐私修改同时撤销原快照。 */
  function currentRevision() {
    const revision = metricsRevision(db);
    const privacyRevision = metricsPrivacyRevision(db);
    snapshots.retain(revision, privacyRevision);
    return { revision, privacyRevision };
  }
  const performRead = (query, signal) =>
    readDashboard ? readDashboard(query, signal) : readAdminQuery(db, query);
  const rangeKey = ({ from, end, asOf }) => `${from}/${end}/${dayStart(asOf - 1)}`;
  const overviewBody = (entry, session) => ({
    ...entry.body,
    queriedAt: entry.at,
    snapshot: snapshots.issue(entry, session),
  });

  route('GET', '/api/admin/dashboard', async ({ req, url, signal }) => {
    const { session } = auth(req, { withSession: true });
    for (let attempt = 0; attempt < 2; attempt++) {
      const range = rangeOr400(url);
      const key = rangeKey(range);
      const { revision } = currentRevision();
      const hit = snapshots.get(key);
      if (hit) return { body: overviewBody(hit, session) };
      const result = await performRead({ ...range, revision, pin: true }, signal);
      if (!result || signal?.aborted) return { body: undefined };
      auth(req, { renew: false });
      const { lease, remainingMs, privacyRevision, ...body } = result;
      const live = currentRevision();
      if (privacyRevision !== live.privacyRevision || key !== rangeKey(rangeOr400(url))) continue;
      // 普通写入期间，可显示本次一致读取的概览，但后续新请求要计算新修订。
      const cached = snapshots.get(key);
      const at = now();
      const entry = cached ?? {
        at,
        expiresAt: at + (remainingMs ?? DASHBOARD_TTL_MS),
        lease,
        body,
      };
      if (!cached && body.revision === live.revision) snapshots.save(key, entry);
      return { body: overviewBody(entry, session) };
    }
    fail(409, 'dashboard data changed');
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
    cumPractice: { type: 'record', where: `${EFF} AND r.started_at >= 0 AND r.started_at < $end` },
    games: {
      type: 'record',
      where: `r.kind = 'game' AND r.started_at >= $from AND r.started_at < $end`,
    },
    learning: {
      type: 'record',
      where: `${SAMPLE} AND r.started_at >= $from AND r.started_at < $end`,
    },
  };

  /** 避免异常页码生成非安全整数的 SQL 偏移量。 */
  function pageOf(url) {
    const n = Number(url.searchParams.get('page'));
    return Number.isSafeInteger(n) && n > 0
      ? Math.min(n, Math.floor(Number.MAX_SAFE_INTEGER / PAGE))
      : 1;
  }

  /** worker 保持有界分页，返回前再次核对会话和修订，防止并行查询返回已删资料。 */
  async function directory(ctx, criteria, getAnchor, cardValue) {
    const { req, url, signal } = ctx;
    const query = {
      kind: 'directory',
      ...criteria,
      page: pageOf(url),
      sort: url.searchParams.get('sort'),
      dir: url.searchParams.get('dir'),
    };
    for (let attempt = 0; attempt < 2; attempt++) {
      currentRevision();
      const anchor = getAnchor?.();
      const result = await performRead(
        { ...query, revision: anchor?.revision, lease: anchor?.lease },
        signal,
      );
      if (!result || signal?.aborted) return { body: undefined };
      auth(req, { renew: false });
      const live = currentRevision();
      getAnchor?.();
      if (result.expired) {
        snapshots.dropLease(anchor?.lease);
        fail(409, 'dashboard snapshot expired');
      }
      if (result.privacyRevision !== live.privacyRevision) continue;
      const { privacyRevision: _private, rows: source, ...data } = result;
      const rows =
        criteria.section === 'members'
          ? source.map((m) => ({
              ...(anchor
                ? {
                    id: m.id,
                    name: m.nickname,
                    avatar: m.avatar,
                    createdAt: m.created_at,
                    joinedAt: m.joined_at,
                  }
                : memberOut(m)),
              familyId: m.family_id,
              familyName: m.family_name,
              lastActiveAt: m.last_active,
              passedLessons: m.passed,
            }))
          : source;
      return {
        body: {
          ...data,
          rows,
          ...(anchor && {
            asOf: anchor.asOf,
            queriedAt: anchor.at,
            snapshotChanged: false,
            expected: cardValue(anchor.cards),
          }),
        },
      };
    }
    fail(409, getAnchor ? 'dashboard snapshot expired' : 'dashboard data changed');
  }

  route('GET', '/api/admin/drill', (ctx) => {
    const { req, url } = ctx;
    const { session } = auth(req, { withSession: true });
    const range = rangeOr400(url);
    const { from, end } = range;
    const metric = url.searchParams.get('metric');
    const d = Object.hasOwn(DRILL, metric) ? DRILL[metric] : fail(400, 'bad metric');
    const token = url.searchParams.get('snapshot');
    // 没有凭证的纯实时 API 链接兼容旧调用；原版本的卡片链接必须返回概览重开。
    if (
      !token &&
      ['snapshot', 'revision', 'asOf', 'expected'].some((key) => url.searchParams.has(key))
    )
      fail(409, 'dashboard snapshot expired');
    const getAnchor = token
      ? () => snapshots.read(token, session, range) ?? fail(409, 'dashboard snapshot expired')
      : undefined;
    const field = url.searchParams.get('field');
    /** 供下钻展示的卡片值来自服务端快照，不读取链接上的数字。 */
    function cardValue(cards) {
      if (metric === 'learning') return cards[field === 'wpm' ? 'wpm' : 'accuracy'].value;
      const card = cards[metric];
      if ('value' in card) return card.value;
      return field === 'ms' ? card.ms : card.n;
    }

    return directory(
      ctx,
      {
        section: d.type === 'family' ? 'families' : d.type === 'member' ? 'members' : 'records',
        where: d.type === 'family' ? d.where : `${FAMSET} AND ${d.where}`,
        params: { $from: from, $end: end },
        includeSummary: d.type === 'record',
      },
      getAnchor,
      cardValue,
    );
  });

  // ---------- 家庭 ----------
  route('GET', '/api/admin/families', (ctx) => {
    const { req, url } = ctx;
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
    return directory(ctx, { section: 'families', where: conds.join(' AND '), params });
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
      guardFamilyDeletion(f.id);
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
    guardFamilyDeletion(f.id);
    const reason = String(body.reason ?? '').trim();
    if (!reason || reason.length > 200) fail(400, 'reason required');
    const temp = newCode(3);
    const h = await hashSecret(temp);
    // 旧请求完成密码散列时，删除可能已经接受或提交。
    auth(req, { renew: false });
    ownFamily(f.id);
    guardFamilyDeletion(f.id);
    tx(db, () => {
      q(
        'UPDATE families SET pw_hash = ?, must_change_pw = 1, temp_until = ?, updated_at = ? WHERE id = ?',
      ).run(h, now() + DAY, now(), f.id);
      q('DELETE FROM logins WHERE family_id = ?').run(f.id);
      audit('admin', a.id, 'family.reset-password', 'family', f.id, reason);
    });
    return { body: { tempPassword: temp, expiresAt: now() + DAY } };
  });

  route('DELETE', '/api/admin/families/:id', async ({ req, params, body }) => {
    const a = auth(req);
    const f = ownFamily(params.id);
    const reason = String(body.reason ?? '').trim();
    if (String(body.confirmName ?? '').trim() !== f.name) fail(400, 'name mismatch');
    if (!reason || reason.length > 200) fail(400, 'reason required');
    await deleteFamily(f.id, { type: 'admin', id: a.id }, reason);
    return { status: 204 };
  });

  // ---------- 成员 ----------
  route('GET', '/api/admin/members', (ctx) => {
    const { req, url } = ctx;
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
    return directory(ctx, { section: 'members', where: conds.join(' AND '), params });
  });

  route('GET', '/api/admin/members/:id', ({ req, params, url }) => {
    auth(req);
    const m =
      q('SELECT * FROM members WHERE id = ?').get(String(params.id)) ?? fail(404, 'not found');
    const recent = url.searchParams.get('recent') === String(PAGE);
    const records = recent
      ? q(
          'SELECT * FROM records WHERE member_id = ? ORDER BY started_at DESC, client_id LIMIT ?',
        ).all(m.id, PAGE)
      : q('SELECT * FROM records WHERE member_id = ? ORDER BY started_at').all(m.id);
    return {
      body: {
        member: { ...memberOut(m), familyId: m.family_id },
        ...learningSummary(m.id),
        records: records.map(recordOut),
      },
    };
  });

  // ---------- 练习记录 ----------
  route('GET', '/api/admin/records', (ctx) => {
    const { req, url } = ctx;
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
    return directory(ctx, {
      section: 'records',
      where: conds.join(' AND '),
      params,
      includeSummary: s.get('summary') !== '0',
    });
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
