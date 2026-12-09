import { system } from './system.js';
import { db } from './app.controller.js';
import type { Request, Response, NextFunction } from 'express';

const attempts = new Map<string, { count: number; expires: number }>();
export async function access(
  request: Request,
  response: Response,
  next: NextFunction,
) {
  const pathParts = request.path.split('/').filter(Boolean);
  const route =
    pathParts.length >= 2 && ['buyer', 'auth'].includes(pathParts[0])
      ? `${pathParts[0]}/${pathParts[1]}`
      : pathParts[0] || '';
  if (
    ['login', 'register', 'track', 'auth', 'lookup-invite-code', 'lookup-deal-code'].includes(
      route,
    ) ||
    route.startsWith('auth/')
  ) {
    const key = request.ip + ':' + route,
      now = Date.now();
    const count = attempts.get(key);
    if (count && count.expires > now && count.count >= 30)
      return response
        .status(429)
        .json({ message: '操作过于频繁，请一分钟后重试' });
    attempts.set(key, {
      count: count && count.expires > now ? count.count + 1 : 1,
      expires: count && count.expires > now ? count.expires : now + 60000,
    });
    if (attempts.size > 1000)
      for (const [key, value] of attempts)
        if (value.expires < now) attempts.delete(key);
  }
  if (
    request.method === 'OPTIONS' ||
    [
      'login',
      'register',
      'track',
      'activity',
      'leaderboard',
      'lookup-invite-code',
      'lookup-deal-code',
    ].includes(route) || route.startsWith('auth/')
  )
    return next();
  const token = request.headers.authorization?.replace('Bearer ', '') || '';
  const session = system.query(
    'SELECT * FROM sessions WHERE token=? AND expires>?',
    [token, Date.now()],
  )[0];
  if (!session) return response.status(401).json({ message: '请先登录' });
  const id = session.user_id,
    role = session.role,
    b = request.body || {};
  b.operatorId = id;
  const permissions: Record<string, string[]> = {
    'evidence-image':['admin','reviewer'],
    staff:['admin'],
    'venue-gate': ['admin'],
    'scan-checkin': ['buyer'],
    simulate: ['admin', 'checkin'],
    exclude: ['admin'],
    review: ['admin', 'reviewer'],
    'new-booth':['admin'],
    'import-booths': ['admin'],
    'preview-booth-import': ['admin'],
    'booth-number':['admin'],
    quota: ['admin'],
    prizes: ['admin'],
    settings: ['admin'],
    checkin: ['admin', 'checkin'],
    paper: ['admin', 'checkin'],
    redeem: ['admin', 'redeemer'],
    followup: ['admin', 'redeemer'],
    transaction: ['admin', 'merchant'],
    cancel: ['admin', 'merchant'],
    confirm: ['buyer'],
    draw: ['buyer'],
    material: ['admin', 'reviewer', 'buyer'],
    supplement: ['buyer'],
    'buyer/application': ['buyer'],
    'buyer/deal': ['buyer'],
  };
  if (permissions[route] && !permissions[route].includes(role))
    return response.status(403).json({ message: '当前角色无此操作权限' });
  try {
    if (role === 'buyer') {
      if (
        [
          'draw',
          'confirm',
          'material',
          'supplement',
          'scan-checkin',
          'buyer/application',
          'buyer/deal',
        ].includes(route) &&
        request.method === 'POST'
      )
        b.userId = id;
      if (route === 'material' && request.method === 'GET') {
        const [rows]: any = await db.query(
          'SELECT f.id FROM application_files f JOIN applications a ON a.id=f.application_id WHERE f.id=? AND a.user_id=?',
          [request.params.id || request.path.split('/')[2], id],
        );
        if (!rows.length)
          return response.status(403).json({ message: '无权查看该材料' });
      }
    }
    if (role === 'merchant' && route === 'transaction') {
      const [booths]: any = await db.query(
        'SELECT id FROM booths WHERE owner_id=? AND id=?',
        [id, b.boothId],
      );
      if (!booths.length)
        return response.status(403).json({ message: '只能为自己的展位开单' });
    }
    if (role === 'merchant' && route === 'cancel') {
      const [rows]: any = await db.query(
        'SELECT t.id FROM transactions t JOIN booths b ON b.id=t.booth_id WHERE t.id=? AND b.owner_id=?',
        [b.id, id],
      );
      if (!rows.length)
        return response.status(403).json({ message: '无权取消该笔交易' });
    }
    if (request.method === 'POST') {
      response.on('finish', () => {
        const detail = { ...b };
        delete detail.image;
        delete detail.password;
        if (route === 'preview-booth-import') delete detail.content;
        if (route === 'import-booths') {
          detail.rowCount = Array.isArray(detail.rows) ? detail.rows.length : 0;
          delete detail.rows;
        }
        if (route === 'scan-checkin') {
          delete detail.code;
          delete detail.latitude;
          delete detail.longitude;
        }
        system.run(
          'INSERT INTO events(actor,role,action,body,status) VALUES (?,?,?,?,?)',
          [id, role, route, JSON.stringify(detail), response.statusCode],
        );
      });
    }
    return next();
  } catch {
    return response.status(500).json({ message: '服务暂不可用，请重试' });
  }
}
