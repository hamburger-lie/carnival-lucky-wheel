/**
 * 大转盘 Nest API → LuckyWheelHost 桥接
 * 联调入口：index.html?api=1&phone=139xxxxxxxx#/wheel
 */
(function () {
  'use strict';

  const params = new URLSearchParams(location.search);
  function defaultApiBase() {
    const configured = window.LuckyWheelConfig?.apiBase || params.get('apiBase');
    if (configured) return String(configured).replace(/\/$/, '');
    const host = location.hostname;
    const proto = location.protocol === 'https:' ? 'https:' : 'http:';
    if (!host || host === 'localhost' || host === '127.0.0.1') return 'http://127.0.0.1:3000';
    return proto + '//' + host + ':3000';
  }
  const apiBase = defaultApiBase();
  const TOKEN_KEY = 'carnival-h5-token';
  const USER_ID_KEY = 'carnival-h5-user-id';
  const INVITE_KEY = 'lucky-wheel-invite-code';

  let userId = sessionStorage.getItem(USER_ID_KEY) ? Number(sessionStorage.getItem(USER_ID_KEY)) : null;
  let cachedActivity = null;

  function token() {
    return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || '';
  }
  function setToken(t) {
    sessionStorage.setItem(TOKEN_KEY, t);
    localStorage.setItem(TOKEN_KEY, t);
  }
  function clearSession() {
    userId = null;
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_ID_KEY);
  }
  function rememberAuth(auth) {
    setToken(auth.token);
    userId = auth.userId;
    sessionStorage.setItem(USER_ID_KEY, String(auth.userId));
  }

  async function parseError(res) {
    let body;
    try {
      body = await res.json();
    } catch {
      body = {};
    }
    const msg = body.message;
    throw new Error(Array.isArray(msg) ? msg.join('，') : msg || res.statusText || '请求失败');
  }

  async function api(path, options = {}, reauth = true) {
    const headers = { ...(options.headers || {}) };
    const body = options.body;
    const json = options.json;
    const fetchOpts = { method: options.method || 'GET', headers };
    if (json !== undefined) {
      headers['Content-Type'] = 'application/json';
      fetchOpts.body = JSON.stringify(json);
    } else if (body !== undefined) fetchOpts.body = body;
    const t = token();
    if (t) headers.Authorization = 'Bearer ' + t;
    if (/loca\.lt/i.test(apiBase)) headers['Bypass-Tunnel-Reminder'] = 'true';
    let res;
    try {
      res = await fetch(apiBase + path, fetchOpts);
    } catch (err) {
      throw new Error('无法连接后台 ' + apiBase + '（' + (err.message || '网络错误') + '）');
    }
    if (res.status === 401 && reauth && path !== '/auth/miniprogram') {
      clearSession();
      await ensureSession();
      return api(path, options, false);
    }
    if (!res.ok) await parseError(res);
    if (res.status === 204) return null;
    return res.json();
  }

  function resolvePhone() {
    const raw = params.get('phone') || window.LuckyWheelConfig?.phone || '';
    const digits = String(raw).replace(/\D/g, '');
    if (/^1\d{10}$/.test(digits)) return digits;
    if (!raw)
      throw new Error(
        '地址栏缺少 phone。请用完整链接，例如：\nhttp://127.0.0.1:8088/index.html?api=1&phone=13900008888#/wheel\n（不要复制带省略号 … 的地址）',
      );
    throw new Error(
      '手机号无效（当前：「' +
        raw +
        '」）。必须是 11 位大陆手机号，示例：phone=13900008888。聊天/文档里的 … 不是数字，请手改号码。',
    );
  }

  async function ensureSession() {
    if (token() && userId) return;
    const phone = resolvePhone();
    const auth = await api(
      '/auth/miniprogram',
      {
        method: 'POST',
        json: { phone, name: params.get('name') || 'H5买家' },
      },
      false,
    );
    rememberAuth(auth);
  }

  function appStatus(raw) {
    if (!raw) return { status: 'new' };
    const status = raw.status || 'new';
    return {
      status: ['new', 'pending', 'approved', 'supplement', 'rejected'].includes(status)
        ? status
        : 'new',
      name: raw.name || '',
      company: raw.company || '',
      reason: raw.review_note || '',
      kind: raw.sector || '',
    };
  }

  function buyerInviteCode(id) {
    const k = INVITE_KEY + '-' + id;
    let code = localStorage.getItem(k);
    if (code && /^(?=.*[A-Z])(?=.*[0-9])[A-Z0-9]{6}$/.test(code)) return code;
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    do {
      code = Array.from(crypto.getRandomValues(new Uint32Array(6)), (n) => alphabet[n % alphabet.length]).join('');
    } while (!/^(?=.*[A-Z])(?=.*[0-9])[A-Z0-9]{6}$/.test(code));
    localStorage.setItem(k, code);
    return code;
  }

  function mapPrizes(activity) {
    const list = activity?.prizes || [];
    const toPool = (pool) =>
      list
        .filter((p) => p.pool === pool)
        .map((p) => ({
          id: String(p.id),
          name: p.name,
          stock: Number(p.remaining) || 0,
          tier: '',
          image: p.image || '',
        }));
    return { pro: toPool('qualification'), deal: toPool('transaction') };
  }

  function poolChances(coupons, type) {
    return (coupons || []).filter((c) => c.type === type && c.status === 'available').length;
  }

  function mapWins(draws, prizes) {
    const prizeMap = new Map((prizes || []).map((p) => [Number(p.id), p]));
    return (draws || [])
      .filter((d) => d.prize_id || d.prize)
      .map((d) => {
        const meta = prizeMap.get(Number(d.prize_id)) || {};
        const pool = meta.pool === 'transaction' ? 'deal' : 'pro';
        return {
          id: String(d.prize_id || d.id),
          name: d.prize || meta.name || '奖品',
          pool,
          at: d.created_at ? new Date(d.created_at).getTime() : Date.now(),
          image: meta.image || '',
        };
      });
  }

  function mapClaims(transactions) {
    return (transactions || []).map((t) => {
      let status = 'pending';
      if (t.verifyStatus === '通过' || t.status === 'confirmed') status = 'approved';
      else if (t.verifyStatus === '不通过' || t.status === 'cancelled') status = 'rejected';
      return {
        vendorCode: t.dealCode || '',
        company: t.booth || '',
        amount: t.amount,
        status,
      };
    });
  }

  function mapInvites(invitations) {
    return (invitations || []).map((i) => ({
      displayName: i.invitee || i.name || '受邀买家',
      status: i.status === 'approved' ? 'approved' : i.status === 'rejected' ? 'rejected' : 'pending',
      rewarded: Boolean(i.rewarded_at),
    }));
  }

  async function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('图片读取失败'));
      reader.readAsDataURL(file);
    });
  }

  function pickCoupon(coupons, pool) {
    const type = pool === 'deal' ? 'transaction' : 'qualification';
    return (coupons || []).find((c) => c.type === type && c.status === 'available');
  }

  window.LuckyWheelHost = {
    async getState() {
      await ensureSession();
      const [state, activity] = await Promise.all([
        api('/state'),
        cachedActivity ? Promise.resolve(cachedActivity) : api('/activity'),
      ]);
      cachedActivity = activity;
      const app = (state.applications || [])[0];
      const prizes = mapPrizes(activity);
      const coupons = state.coupons || [];
      return {
        id: String(userId),
        application: appStatus(app),
        pools: {
          pro: { chances: poolChances(coupons, 'qualification'), prizes: prizes.pro },
          deal: { chances: poolChances(coupons, 'transaction'), prizes: prizes.deal },
        },
        inviteCode: buyerInviteCode(userId),
        inviteCap: activity?.settings?.inviteLimit ?? state.settings?.inviteLimit ?? 3,
        invites: mapInvites(state.invitations),
        claims: mapClaims(state.transactions),
        wins: mapWins(state.draws, activity.prizes),
      };
    },

    async submitApplication({ name, company, kind, inviteCode, file }) {
      await ensureSession();
      const image = await fileToDataUrl(file);
      await api('/buyer/application', {
        method: 'POST',
        json: {
          userId,
          name,
          company,
          sector: kind || '专业美容院线',
          inviteCode: inviteCode || undefined,
        },
      });
      await api('/material', { method: 'POST', json: { userId, image } });
    },

    async getVendor(code) {
      const r = await api('/lookup-deal-code', {
        method: 'POST',
        json: { dealCode: String(code || '').trim() },
      });
      return { company: r.boothName, drawCode: r.dealCode };
    },

    async verifyDeal({ vendorCode, amount, file }) {
      await ensureSession();
      const image = await fileToDataUrl(file);
      const res = await api('/buyer/deal', {
        method: 'POST',
        json: {
          userId,
          dealCode: String(vendorCode || '').trim(),
          amount: Number(amount),
          image,
        },
      });
      if (res.couponIssued || res.verifyStatus === '通过') return { status: 'approved' };
      if (res.verifyStatus === '不通过') return { status: 'rejected', reason: res.reason || '核验未通过' };
      return { status: 'pending' };
    },

    async draw({ pool, position, requestId }) {
      await ensureSession();
      const state = await api('/state');
      const coupon = pickCoupon(state.coupons, pool);
      if (!coupon) throw new Error('本池暂无可用抽奖次数');
      const { lat, lng, accuracy } = position || {};
      const data = await api('/draw', {
        method: 'POST',
        json: {
          userId,
          couponId: coupon.id,
          key: requestId || crypto.randomUUID(),
          latitude: lat,
          longitude: lng,
          accuracy,
        },
      });
      if (!data.prize_id) {
        return { status: 'not_won', message: data.prize || '谢谢参与' };
      }
      return {
        status: 'won',
        win: { id: String(data.prize_id), name: data.prize, pool, at: Date.now() },
      };
    },
  };

  console.info('[LuckyWheel] Carnival API →', apiBase);
})();