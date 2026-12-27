'use strict';
/* CAReM admin panel. All data comes from /api/admin/* (X-Admin-Token). Untrusted strings (user names…)
   are ONLY ever inserted with textContent, never as HTML. */
(() => {
  const $ = (id) => document.getElementById(id);
  const KEY = 'karem_admin_token';
  let token = '';
  try { token = sessionStorage.getItem(KEY) || ''; } catch { /* ignore */ }

  // ───────── helpers ─────────
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = text; return e; };
  const stars = (m) => (m / 1000).toLocaleString('en-US', { maximumFractionDigits: 3 });
  const when = (ms) => (ms ? new Date(ms).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran', dateStyle: 'short', timeStyle: 'short' }) : '—');
  const ago = (ms) => { if (!ms) return '—'; const s = Math.max(0, (Date.now() - ms) / 1000); if (s < 90) return 'همین الان'; if (s < 5400) return Math.round(s / 60) + ' دقیقه پیش'; if (s < 129600) return Math.round(s / 3600) + ' ساعت پیش'; return Math.round(s / 86400) + ' روز پیش'; };
  const KIND = { ad: 'تبلیغ', sub: 'عضویت کانال', daily: 'پاداش روزانه', ref_bonus: 'بونوس رفرال', ref_commission: 'کمیسیون رفرال', captcha: 'کپچا', spin: 'گردونه', league_prize: 'جایزه لیگ', withdraw: 'برداشت', refund: 'بازگشت برداشت', sub_penalty: 'جریمه ترک کانال', debt_repay: 'پرداخت بدهی', admin_adjust: 'اصلاح دستی', lottery_prize: 'جایزه قرعه‌کشی', lottery_consolation: 'جایزه تسلیت قرعه‌کشی' };
  const ERR = { UNAUTHORIZED: 'توکن نادرست است.', FORBIDDEN: 'IP شما مجاز نیست.', RATE_LIMIT: 'تلاش بیش از حد؛ چند دقیقه بعد دوباره امتحان کنید.', NOT_FOUND: 'پیدا نشد.', ALREADY_DONE: 'قبلاً تعیین تکلیف شده.', BAD_AMOUNT: 'مقدار نامعتبر است.', INSUFFICIENT: 'موجودی کاربر کافی نیست.', REASON_REQUIRED: 'دلیل لازم است.', NOT_CONFIGURED: 'بات تنظیم نشده.', BAD_URL: 'لینک باید معتبر باشد و با https:// شروع شود.', BAD_CHANNEL: 'کانال باید به شکل @username یا آیدی عددی (‎-100…‎) باشد.', DUPLICATE: 'این کانال قبلاً ثبت شده است.', CHANNEL_LOCKED: 'کانال بعد از ثبت قابل تغییر نیست؛ یک تسک جدید بسازید و این یکی را غیرفعال کنید.', NO_POSTBACK_SECRET: 'برای تایید با پست‌بک ابتدا ADS_POSTBACK_SECRET را در .env تنظیم کنید.', BAD_TASK: 'نوع تسک نامعتبر است.', TG_ERROR: 'ارتباط با تلگرام ناموفق بود.', DISABLED: 'این بخش غیرفعال است.', BAD_IMAGE: 'تصویر نامعتبر است (فقط JPG / PNG / WEBP).', IMAGE_TOO_LARGE: 'حجم تصویر زیاد است (حداکثر ۲۰۰ کیلوبایت).', BAD_NAME: 'نام لازم است.', USER_NOT_FOUND: 'کاربری با این username پیدا نشد (باید قبلاً مینی‌اپ را باز کرده باشد)؛ از آیدی عددی استفاده کنید.', TOO_MANY: 'تعداد مجاز پر شده است.' };
  const userLabel = (u) => (u.first_name || u.username || String(u.id)) + (u.username ? ' @' + u.username : '');

  let toastT = 0;
  function toast(text, cls) { const t = $('toast'); t.textContent = text; t.className = 'toast show ' + (cls || ''); clearTimeout(toastT); toastT = setTimeout(() => { t.className = 'toast'; }, 3200); }

  async function api(path, body) {
    let res;
    try { res = await fetch(path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token }, body: body ? JSON.stringify(body) : undefined }); }
    catch { throw new Error('خطای شبکه'); }
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) { if (!$('app').classList.contains('hidden')) logout(); }
    if (!res.ok) { const e = new Error(ERR[data.error] || data.error || 'خطا'); e.code = data.error; throw e; }
    return data;
  }
  const guard = async (fn) => { try { return await fn(); } catch (e) { toast(e.message, 'bad'); return null; } };

  function table(headers, rows, onRow) {
    const wrap = el('div', 'tbl-wrap');
    if (!rows.length) { wrap.append(el('div', 'empty', 'موردی یافت نشد.')); return wrap; }
    const t = el('table'); const hr = el('tr'); headers.forEach((h) => hr.append(el('th', '', h))); const th = el('thead'); th.append(hr); t.append(th);
    const tb = el('tbody');
    rows.forEach((r, i) => {
      const tr = el('tr', onRow ? 'click' : ''); if (onRow) tr.addEventListener('click', () => onRow(i));
      r.forEach((c, ci) => { const td = el('td'); td.dataset.label = headers[ci] || ''; if (c instanceof Node) td.append(c); else td.textContent = c === null || c === undefined ? '—' : String(c); tr.append(td); });
      tb.append(tr);
    });
    t.append(tb); wrap.append(t); return wrap;
  }
  const tag = (text, cls) => el('span', 'tag ' + (cls || ''), text);
  const num = (text, cls) => el('span', 'num ' + (cls || ''), text);
  const signed = (m) => num((m > 0 ? '+' : '') + stars(m), m > 0 ? 'pos' : m < 0 ? 'neg' : '');
  const btn = (text, cls, fn) => { const b = el('button', 'btn small ' + (cls || ''), text); b.type = 'button'; b.addEventListener('click', async () => { b.disabled = true; try { await fn(); } finally { b.disabled = false; } }); return b; };

  // ───────── auth ─────────
  function logout() { token = ''; try { sessionStorage.removeItem(KEY); } catch { /* ignore */ } $('app').classList.add('hidden'); $('login').classList.remove('hidden'); $('tokenInput').value = ''; $('drawer').classList.add('hidden'); }
  async function enter() {
    try { await api('/api/admin/stats'); } catch (e) { $('loginErr').textContent = e.message; token = ''; return false; }
    try { sessionStorage.setItem(KEY, token); } catch { /* ignore */ }
    $('login').classList.add('hidden'); $('app').classList.remove('hidden'); $('loginErr').textContent = ''; loadTab(current); return true;
  }
  $('loginForm').addEventListener('submit', (e) => { e.preventDefault(); token = $('tokenInput').value.trim(); if (token) enter(); });
  $('logoutBtn').addEventListener('click', logout);
  $('refreshBtn').addEventListener('click', () => loadTab(current));

  // ───────── tabs ─────────
  let current = 'dash';
  function loadTab(name) {
    current = name;
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === 'tab-' + name));
    ({ dash: loadDash, users: () => loadUsers(0), wd: loadWd, ads: loadAds, settings: loadAds, wheel: loadWheel, lot: loadLot, act: loadAct, log: loadLog, ao: loadAdOrders, pa: loadPartners, ann: loadAnn })[name]();
  }
  $('tabs').addEventListener('click', (e) => { const b = e.target.closest('button[data-tab]'); if (b) loadTab(b.dataset.tab); });

  // ───────── dashboard ─────────
  function barChart(title, days, key, fmt) {
    const box = el('div', 'card chart'); box.append(el('h3', '', title));
    const NS = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 280 130'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', title);
    const max = Math.max(1, ...days.map((d) => d[key])); const bw = 280 / days.length;
    days.forEach((d, i) => {
      const h = Math.round((d[key] / max) * 95); const r = document.createElementNS(NS, 'rect');
      r.setAttribute('class', 'bar'); r.setAttribute('x', i * bw + 3); r.setAttribute('y', 105 - h); r.setAttribute('width', bw - 6); r.setAttribute('height', Math.max(h, d[key] ? 2 : 0)); r.setAttribute('rx', 3);
      const tt = document.createElementNS(NS, 'title'); tt.textContent = `${d.day}: ${fmt(d[key])}`; r.append(tt); svg.append(r);
      if (i === 0 || i === 4 || i === 8 || i === days.length - 1) { const t = document.createElementNS(NS, 'text'); t.setAttribute('x', i * bw + bw / 2); t.setAttribute('y', 122); t.setAttribute('text-anchor', 'middle'); t.textContent = d.day.slice(5); svg.append(t); }
    });
    const mx = document.createElementNS(NS, 'text'); mx.setAttribute('x', 2); mx.setAttribute('y', 9); mx.textContent = 'max ' + fmt(max); svg.append(mx);
    box.append(svg); return box;
  }
  function stat(label, value, sub, alert) { const c = el('div', 'card' + (alert ? ' alert' : '')); c.append(el('div', 'l', label), el('div', 'v num', value)); if (sub) c.append(el('div', 's', sub)); return c; }
  async function loadDash() {
    const s = await guard(() => api('/api/admin/stats')); if (!s) return;
    const cards = $('statCards'); cards.replaceChildren(
      stat('کل کاربران', s.users.toLocaleString('en-US'), `جدید ۲۴ساعت: ${s.new24h} · رفرال‌شده: ${s.referred}`),
      stat('فعال ۲۴ ساعت اخیر', String(s.active24h), `آنلاین (۱۵ دقیقه): ${s.online15m}`),
      stat('مجموع موجودی کاربران ⭐', stars(s.totalBalance), 'تعهد شما به کاربران'),
      stat('برداشت در انتظار', String(s.pendingWithdrawals.c), stars(s.pendingWithdrawals.s) + ' ⭐', s.pendingWithdrawals.c > 0),
      stat('برداشت تایید‌شده', String(s.approvedWithdrawals.c), stars(s.approvedWithdrawals.s) + ' ⭐'),
      stat('حساب‌های مشکوک', String(s.flagged), `بن‌شده: ${s.banned}`, s.flagged > 0),
      stat('بدهی (جریمه‌های معوق)', stars(s.totalDebt), '⭐'));
    { const ab = $('aoBadge'); ab.textContent = s.newAdOrders; ab.classList.toggle('hidden', !s.newAdOrders); }
    const badge = $('wdBadge'); badge.textContent = s.pendingWithdrawals.c; badge.classList.toggle('hidden', !s.pendingWithdrawals.c);
    const ch = $('charts'); ch.replaceChildren(
      barChart('کاربران جدید (۱۴ روز)', s.days, 'newUsers', String), barChart('کاربران فعال روزانه', s.days, 'activeUsers', String),
      barChart('⭐ پرداخت‌شده به کاربران', s.days, 'earned', stars), barChart('⭐ درخواست‌های برداشت', s.days, 'withdrawn', stars));
    renderBackup(s.backup);
    $('kindTable').replaceChildren(table(['نوع', 'تعداد', 'مجموع ⭐'], s.byKind7d.map((r) => [KIND[r.kind] || r.kind, num(String(r.n)), signed(r.total)])));
  }

  // ───────── backup card ─────────
  function renderBackup(b) {
    const box = $('backupBox'); box.replaceChildren();
    if (!b || !b.enabled) {
      box.append(el('div', 'l', '⚠️ بکاپ خودکار فعال نیست؛ با هر ری‌استارت رایگان Render همه‌ی داده‌ها پاک می‌شود.'), el('div', 's', 'متغیر BACKUP_CHAT_ID را طبق راهنما تنظیم کنید.'));
      return;
    }
    const bad = !!b.lastError || !b.lastOkAt;
    const kv = el('div', 'kv'); const add = (k, v) => { const x = el('div'); x.append(el('b', '', k)); x.append(el('span', '', v)); kv.append(x); };
    add('وضعیت', bad ? (b.lastOkAt ? '❌ آخرین تلاش ناموفق' : '⏳ هنوز بکاپی گرفته نشده') : '✅ سالم');
    add('آخرین بکاپ موفق', ago(b.lastOkAt)); add('تعداد بکاپ‌ها از آخرین روشن شدن', String(b.uploads));
    add('حجم', b.lastBytes ? (b.lastBytes / 1024).toFixed(1) + ' KB' : '—'); add('رمزگذاری', b.encrypted ? 'بله 🔒' : 'خیر (BACKUP_PASSPHRASE پیشنهاد می‌شود)');
    add('بازیابی هنگام شروع', ({ restored: 'از بکاپ بازیابی شد ✅', none: 'بکاپی نبود (دیتابیس نو)', present: 'دیتابیس موجود بود', disabled: '—' })[b.restored && b.restored.status] || '—');
    box.append(kv);
    if (b.lastError) box.append(el('p', 'err', b.lastError));
    const row = el('div', 'row');
    row.append(
      btn('📤 همین الان بکاپ بگیر', 'primary', async () => { const r = await guard(() => api('/api/admin/backup/run', {})); if (r) { toast(r.ok ? 'بکاپ گرفته شد ✅' : (r.error || 'ناموفق'), r.ok ? '' : 'bad'); loadDash(); } }),
      btn('🔍 تست سلامت بکاپ در تلگرام', '', async () => { const r = await guard(() => api('/api/admin/backup/verify', {})); if (r) toast(r.ok ? `بکاپ قابل بازیابی است ✅ (${r.users ?? '?'} کاربر، ${ago(r.madeAt)})` : (r.error || 'ناموفق'), r.ok ? '' : 'bad'); }),
      btn('⬇️ دانلود فایل دیتابیس', '', async () => {
        try {
          const res = await fetch('/api/admin/backup/download', { headers: { 'X-Admin-Token': token } });
          if (!res.ok) throw new Error('خطا');
          const url = URL.createObjectURL(await res.blob()); const a = document.createElement('a'); a.href = url; a.download = 'karem.db'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
        } catch (e) { toast(e.message, 'bad'); }
      }));
    box.append(row);
  }

  // ───────── users ─────────
  let page = 0;
  async function loadUsers(p) {
    page = Math.max(0, p);
    const qs = new URLSearchParams({ q: $('uq').value.trim(), sort: $('usort').value, page: String(page) });
    if ($('ufl').checked) qs.set('flagged', '1'); if ($('ubn').checked) qs.set('banned', '1');
    const r = await guard(() => api('/api/admin/users?' + qs)); if (!r) return;
    const rows = r.items.map((u) => {
      const st = el('span'); if (u.banned) st.append(tag('بن', 'red')); if (u.flagged) st.append(tag('مشکوک', 'gold')); if (u.debt) st.append(tag('بدهکار', 'red'));
      return [num(String(u.id)), userLabel(u), num(stars(u.balance)), num(stars(u.earned_total)), num(String(u.refs)), ago(u.last_seen), when(u.created_at), st];
    });
    $('userTable').replaceChildren(table(['آیدی', 'کاربر', 'موجودی ⭐', 'کل درآمد ⭐', 'زیرمجموعه', 'آخرین بازدید', 'عضویت', 'وضعیت'], rows, (i) => openUser(r.items[i].id)));
    const pg = $('userPager'); const pages = Math.max(1, Math.ceil(r.total / r.per));
    pg.replaceChildren(btn('قبلی', '', async () => loadUsers(page - 1)), el('span', '', `صفحه ${page + 1} از ${pages} — ${r.total} کاربر`), btn('بعدی', '', async () => loadUsers(page + 1)));
    pg.firstChild.disabled = page === 0; pg.lastChild.disabled = page + 1 >= pages;
  }
  $('userFilters').addEventListener('submit', (e) => { e.preventDefault(); loadUsers(0); });

  // ───────── user drawer ─────────
  const drawer = $('drawer');
  $('drawerClose').addEventListener('click', () => drawer.classList.add('hidden'));
  drawer.addEventListener('click', (e) => { if (e.target === drawer) drawer.classList.add('hidden'); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') drawer.classList.add('hidden'); });

  async function openUser(id) {
    const d = await guard(() => api('/api/admin/users/' + id)); if (!d) return;
    const u = d.user; $('drawerTitle').textContent = userLabel(u);
    const body = $('drawerBody'); body.replaceChildren();
    const kv = el('div', 'kv'); const add = (k, v) => { const x = el('div'); x.append(el('b', '', k)); const s = el('span'); if (v instanceof Node) s.append(v); else s.textContent = String(v); x.append(s); kv.append(x); };
    add('آیدی تلگرام', num(String(u.id))); add('موجودی ⭐', num(stars(u.balance), 'gold')); add('کل درآمد ⭐', num(stars(u.earned_total))); add('بدهی ⭐', num(stars(u.debt)));
    add('عضویت', when(u.created_at)); add('آخرین بازدید', ago(u.last_seen)); add('IP', num(u.ip || '—'));
    add('دعوت‌کننده', d.referrer ? userLabel(d.referrer) + ' (' + d.referrer.id + ')' : '—'); add('تبلیغ دیده‌شده (رفرال)', num(String(u.ref_ads))); add('وضعیت', (u.banned ? 'بن‌شده ' : '') + (u.flagged ? 'مشکوک ' : '') || 'عادی');
    body.append(kv);

    const actions = el('div', 'actions');
    actions.append(
      btn(u.banned ? 'رفع بن' : '⛔ بن کاربر', u.banned ? 'good' : 'bad', async () => { if (!u.banned && !confirm('این کاربر بن شود؟')) return; if (await guard(() => api(`/api/admin/users/${id}/ban`, { banned: !u.banned }))) { toast('انجام شد', 'good'); openUser(id); } }),
      btn(u.flagged ? 'برداشتن علامت مشکوک' : '🚩 علامت مشکوک', 'warn', async () => { if (await guard(() => api(`/api/admin/users/${id}/flag`, { flagged: !u.flagged }))) { toast('انجام شد', 'good'); openUser(id); } }),
      btn('♻️ ریست قفل دستگاه', '', async () => { if (!confirm('اطلاعات دستگاه این کاربر پاک شود؟ (برای رفع قفل اشتباهی)')) return; const r = await guard(() => api(`/api/admin/users/${id}/reset-devices`, {})); if (r) { toast(`${r.removed} رکورد پاک شد`, 'good'); openUser(id); } }));
    body.append(actions);

    // one compact box with tabs: balance / bot message / support message / chat
    const P = { bal: el('div', 'utab-pane'), bot: el('div', 'utab-pane hidden'), sup: el('div', 'utab-pane hidden'), chat: el('div', 'utab-pane hidden') };
    const tabsBar = el('div', 'utabs'); const names = { bal: 'اصلاح موجودی', bot: 'پیام از بات', sup: 'پیام پشتیبانی', chat: '💬 چت' };
    for (const k of Object.keys(P)) { const tb = el('button', 'utab' + (k === 'bal' ? ' active' : ''), names[k]); tb.type = 'button'; tb.addEventListener('click', () => { for (const k2 of Object.keys(P)) P[k2].classList.toggle('hidden', k2 !== k); [...tabsBar.children].forEach((x) => x.classList.toggle('active', x === tb)); }); tabsBar.append(tb); }
    // manual balance adjustment
    const f1 = el('form', 'form-row'); const amt = el('input'); amt.type = 'number'; amt.step = '0.001'; amt.placeholder = 'مقدار ⭐ (منفی = کسر)'; amt.required = true; amt.dir = 'ltr';
    const why = el('input'); why.placeholder = 'دلیل (الزامی)'; why.required = true; why.maxLength = 200;
    const go = el('button', 'btn small primary', 'ثبت'); go.type = 'submit'; f1.append(amt, why, go);
    f1.addEventListener('submit', async (e) => { e.preventDefault(); const m = Math.round(parseFloat(amt.value) * 1000); if (!Number.isFinite(m) || m === 0) return toast('مقدار نامعتبر', 'bad'); if (!confirm(`${stars(m)} ⭐ برای این کاربر ثبت شود؟`)) return; if (await guard(() => api(`/api/admin/users/${id}/adjust`, { amount_m: m, reason: why.value }))) { toast('ثبت شد', 'good'); openUser(id); } });
    P.bal.append(f1);

    const f2 = el('form', 'form-row'); const msg = el('input'); msg.placeholder = 'متن پیام…'; msg.maxLength = 500; msg.required = true; const sb = el('button', 'btn small', 'ارسال'); sb.type = 'submit'; f2.append(msg, sb);
    f2.addEventListener('submit', async (e) => { e.preventDefault(); const r = await guard(() => api(`/api/admin/users/${id}/message`, { text: msg.value })); if (r) { toast(r.ok ? 'ارسال شد' : 'ارسال نشد (کاربر بات را بلاک کرده؟)', r.ok ? 'good' : 'bad'); if (r.ok) msg.value = ''; } });
    P.bot.append(f2);
    const f3 = el('form', 'form-row'); const smsg = el('input'); smsg.placeholder = 'متن پیام پشتیبانی…'; smsg.maxLength = 1000; smsg.required = true; const sb2 = el('button', 'btn small', 'ارسال'); sb2.type = 'submit'; f3.append(smsg, sb2);
    f3.addEventListener('submit', async (e) => { e.preventDefault(); const r = await guard(() => api(`/api/admin/users/${id}/support-message`, { text: smsg.value })); if (r) { toast(r.ok ? 'ارسال شد' : 'ارسال نشد (کاربر بات را بلاک کرده یا هنوز شروع نکرده)', r.ok ? 'good' : 'bad'); if (r.ok) smsg.value = ''; } });
    P.sup.append(f3);
    { // direct chat: public @username link, otherwise the tg:// profile link (works only if the account allows it)
      const chat = el('a', 'btn small'); chat.textContent = '💬 چت با کاربر'; chat.target = '_blank'; chat.rel = 'noopener';
      chat.href = u.username ? 'https://t.me/' + u.username : 'tg://user?id=' + u.id;
      if (u.username) chat.addEventListener('click', (e) => { const w = window.Telegram && window.Telegram.WebApp; if (w && w.openTelegramLink) { e.preventDefault(); w.openTelegramLink(chat.href); } });
      P.chat.append(chat);
      if (!u.username) P.chat.append(el('div', 'hintbox', 'این کاربر username ندارد؛ لینک با آیدی عددی ممکن است در بعضی حساب‌ها باز نشود.'));
    }
    body.append(tabsBar, P.bal, P.bot, P.sup, P.chat);

    const open = (rowsUsers) => (i) => openUser(rowsUsers[i].id);
    if (d.sameDevice.length || d.sameIp.length) {
      body.append(el('h2', '', '⚠️ حساب‌های مرتبط (هم‌دستگاه / هم‌IP)'));
      const rel = [...d.sameDevice.map((x) => ({ ...x, why: 'هم‌دستگاه' })), ...d.sameIp.filter((x) => !d.sameDevice.some((y) => y.id === x.id)).map((x) => ({ ...x, why: 'هم‌IP' }))];
      body.append(table(['آیدی', 'کاربر', 'ارتباط', 'بن'], rel.map((x) => [num(String(x.id)), userLabel(x), tag(x.why, 'gold'), x.banned ? tag('بن', 'red') : '—']), open(rel)));
    }
    body.append(el('h2', '', 'برداشت‌ها'));
    body.append(table(['#', 'مقدار ⭐', 'نوع', 'وضعیت', 'تاریخ'], d.withdrawals.map((w) => [num(String(w.id)), num(stars(w.amount)), w.type === 'gift' ? 'گیفت ' + (w.gift_name || '') : 'استارز', w.status, when(w.created_at)])));
    body.append(el('h2', '', 'جمع تراکنش‌ها به تفکیک نوع'));
    body.append(table(['نوع', 'تعداد', 'مجموع ⭐'], d.totals.map((t) => [KIND[t.kind] || t.kind, num(String(t.n)), signed(t.total)])));
    body.append(el('h2', '', 'زیرمجموعه‌ها (' + d.referrals.length + ')'));
    body.append(table(['آیدی', 'کاربر', 'تبلیغ', 'فعال؟', 'عضویت'], d.referrals.map((r) => [num(String(r.id)), userLabel(r), num(String(r.ref_ads)), r.ref_rewarded ? tag('فعال', 'green') : '—', when(r.created_at)]), open(d.referrals)));
    body.append(el('h2', '', 'وضعیت تسک‌ها'));
    body.append(table(['تسک', 'تعداد', 'انجام شده', 'ریست', 'آخرین دریافت'], d.tasks.map((t) => [t.task, num(String(t.count)), t.done ? 'بله' : '—', t.reset_at ? when(t.reset_at) : '—', when(t.last_claim_at)])));
    body.append(el('h2', '', 'دستگاه‌ها'));
    body.append(table(['شناسه دستگاه', 'اثرانگشت', 'IP', 'اولین دیده‌شدن'], d.devices.map((x) => [num(x.device || '—'), num(x.fp || '—'), num(x.ip || '—'), when(x.first_seen)])));
    body.append(el('h2', '', 'آخرین تراکنش‌ها'));
    const lw = table(['زمان', 'نوع', 'مقدار ⭐', 'توضیح'], d.ledger.map((l) => [when(l.created_at), KIND[l.kind] || l.kind, signed(l.amount), l.ref || '—'])); lw.classList.add('mini'); body.append(lw);
    drawer.classList.remove('hidden');
  }

  // ───────── withdrawals ─────────
  async function loadWd() {
    const st = $('wdStatus').value; const r = await guard(() => api('/api/admin/withdrawals?status=' + st)); if (!r) return;
    const rows = r.items.map((w) => {
      const acts = el('span');
      if (w.status === 'pending') {
        const pay = el('a', 'btn small warn', '💸 ارسال پاداش'); pay.href = w.pay_url; pay.target = '_blank'; pay.rel = 'noopener';
        pay.title = w.type === 'gift' ? `گیفت ${w.gift_name} را برای این کاربر بفرستید` : `${stars(w.amount)} ⭐ برای این کاربر ارسال شود`;
        acts.append(pay,
          btn('✅ تایید', 'good', async () => { if (!confirm(`برداشت #${w.id} (${stars(w.amount)} ⭐) تایید شود؟\nفقط بعد از ارسال واقعی پاداش (دکمه‌ی «ارسال پاداش») تایید کنید؛ به کاربر پیام داده می‌شود.`)) return; if (await guard(() => api('/api/admin/withdrawals/' + w.id, { action: 'approve' }))) { toast('تایید شد', 'good'); loadWd(); } }),
          btn('❌ رد', 'bad', async () => { const note = prompt('دلیل رد (اختیاری):', ''); if (note === null) return; if (await guard(() => api('/api/admin/withdrawals/' + w.id, { action: 'reject', note }))) { toast('رد شد و موجودی برگشت', 'good'); loadWd(); } }));
      } else acts.textContent = w.note || '—';
      if (w.type === 'crypto') {
        const cb = el('span'); cb.append(`USDT ${w.crypto_net} ≈ $${w.crypto_usd} `);
        const code = el('code', '', w.crypto_addr); code.style.cssText = 'display:block;direction:ltr;word-break:break-all;font-size:11px';
        cb.append(code, btn('📋 کپی آدرس', '', async () => { try { await navigator.clipboard.writeText(w.crypto_addr); toast('آدرس کپی شد', 'good'); } catch { prompt('آدرس:', w.crypto_addr); } }));
        acts.prepend(cb);
      }
      const flags = el('span'); if (w.flagged) flags.append(tag('مشکوک', 'gold')); if (w.banned) flags.append(tag('بن', 'red'));
      const who = btn(userLabel(w), '', async () => openUser(w.user_id));
      return [num(String(w.id)), who, flags, num(stars(w.amount), 'gold'), w.type === 'gift' ? 'گیفت ' + (w.gift_name || '') : w.type === 'crypto' ? 'کریپتو' : 'استارز', num(stars(w.balance)), { pending: 'در انتظار', approved: 'تایید شده', rejected: 'رد شده' }[w.status], when(w.created_at), acts];
    });
    $('wdTable').replaceChildren(table(['#', 'کاربر', 'هشدار', 'مقدار ⭐', 'نوع', 'موجودی فعلی', 'وضعیت', 'تاریخ', 'اقدام'], rows));
    if (st === 'pending') { const b = $('wdBadge'); b.textContent = r.items.length; b.classList.toggle('hidden', !r.items.length); }
  }
  $('wdStatus').addEventListener('change', loadWd);

  // ───────── ad orders (customers ordering promotion) ─────────
  const AO_ST = { new: '🆕 جدید', contacted: '📩 تماس گرفته شد', awaiting: '⏳ در انتظار پرداخت', paid: '💰 پرداخت شد', running: '🚀 در حال اجرا', done: '✅ انجام شد', rejected: '❌ رد شد', cancelled: '🚫 لغو توسط کاربر' };
  async function loadAdOrders() {
    const st = $('aoStatus').value; const r = await guard(() => api('/api/admin/ad-orders?status=' + st)); if (!r) return;
    const b = $('aoBadge'); b.textContent = r.newCount; b.classList.toggle('hidden', !r.newCount);
    const rows = r.items.map((o) => {
      const sel = el('select'); Object.entries(AO_ST).forEach(([v, n]) => { const op = el('option', '', n); op.value = v; if (v === o.status) op.selected = true; sel.append(op); });
      const note = el('input'); note.value = o.admin_note || ''; note.maxLength = 300; note.placeholder = 'یادداشت (به کاربر هم فرستاده می‌شود)';
      const price = el('input'); price.type = 'number'; price.min = '0'; price.step = '0.01'; price.value = o.price; price.style.width = '80px'; price.dir = 'ltr';
      const save = btn('💾 ذخیره', 'good', async () => { if (await guard(() => api('/api/admin/ad-orders/' + o.id, { status: sel.value, adminNote: note.value.trim(), price: parseFloat(price.value) || 0, txid: txid.value.trim() }))) { toast('ذخیره شد', 'good'); loadAdOrders(); } });
      const txid = el('input'); txid.value = o.txid || ''; txid.maxLength = 100; txid.placeholder = 'TXID پرداخت'; txid.dir = 'ltr';
      const act = el('span'); act.append(sel, price, txid, note, save);
      if (o.task_key) act.append(tag('🔗 تسک ' + o.task_key));
      else if (/^@[A-Za-z]/.test(o.link) && ['new', 'contacted', 'awaiting', 'paid', 'running'].includes(o.status)) {
        const rw = el('input'); rw.type = 'number'; rw.min = '1'; rw.placeholder = 'پاداش ⭐'; rw.style.width = '80px'; rw.dir = 'ltr';
        const sy = el('input'); sy.type = 'number'; sy.min = '0'; sy.placeholder = 'ساعت ماندن'; sy.style.width = '90px'; sy.dir = 'ltr';
        const mk = btn('➕ ساخت تسک', 'good', async () => { const m = Math.round((parseFloat(rw.value) || 0) * 1000); if (!m) return toast('پاداش را وارد کنید', 'bad'); if (await guard(() => api('/api/admin/ad-orders/' + o.id + '/create-task', { reward_m: m, stay: parseInt(sy.value, 10) || 0 }))) { toast('تسک ساخته شد', 'good'); loadAdOrders(); } });
        act.append(el('br'), rw, sy, mk);
      }
      if (o.contact) act.append(el('br'), el('span', 'hint', '📞 ' + o.contact));
      const who = btn(userLabel(o), '', async () => openUser(o.user_id));
      const link = o.link.startsWith('@') ? el('a', '', o.link) : el('a', '', o.link); link.href = o.link.startsWith('@') ? 'https://t.me/' + o.link.slice(1) : o.link; link.target = '_blank'; link.rel = 'noopener'; link.dir = 'ltr';
      return [num(String(o.id)), who, o.kind === 'group' ? 'گروه' : 'کانال', link, num(o.qty.toLocaleString('en-US'), 'gold'), num(o.price ? o.price + ' USDT' : '—'), o.note || '—', when(o.created_at), act];
    });
    $('aoTable').replaceChildren(table(['#', 'کاربر', 'نوع', 'نام / لینک', 'تعداد', 'مبلغ', 'توضیح کاربر', 'تاریخ', 'مدیریت'], rows));
  }
  $('aoStatus').addEventListener('change', loadAdOrders);
  $('annSumBtn').addEventListener('click', async () => { if (await guard(() => api('/api/admin/announce-summary-test', {}))) toast('ارسال شد (اگر برداشت تأییدشده‌ای در ۲۴ ساعت باشد)', 'good'); });
  $('annTestBtn').addEventListener('click', async () => { if (await guard(() => api('/api/admin/announce-test', {}))) toast('پیام آزمایشی ارسال شد', 'good'); });

  // ───────── images + partner apps ─────────
  function shrinkImage(file) { // → data URL (JPEG ≤ 512px, ≤ ~190 KB)
    return new Promise((resolve, reject) => {
      const fr = new FileReader(); const im = new Image(); // data: URLs (a blob: URL would be blocked by the page's CSP)
      fr.onerror = () => reject(new Error('خواندن فایل ممکن نشد'));
      fr.onload = () => { im.src = fr.result; };
      im.onload = () => {
        const k = Math.min(1, 512 / Math.max(im.width, im.height)); const cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(im.width * k)); cv.height = Math.max(1, Math.round(im.height * k));
        const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(im, 0, 0, cv.width, cv.height);
        for (const qlt of [0.85, 0.7, 0.55, 0.4]) { const d = cv.toDataURL('image/jpeg', qlt); if (d.length * 0.75 < 190 * 1024) return resolve(d); }
        reject(new Error('حجم تصویر زیاد است'));
      };
      im.onerror = () => reject(new Error('این فرمت تصویر پشتیبانی نمی‌شود؛ JPG یا PNG انتخاب کنید'));
      fr.readAsDataURL(file);
    });
  }
  // image chooser: returns { node, state } — state.data (new data URL) / state.remove (true)
  function imagePicker(curSrc) {
    const state = { data: '', remove: false }; const box = el('div', 'imgpick');
    const prev = el('img', 'imgprev'); prev.alt = ''; if (curSrc) prev.src = curSrc; else prev.classList.add('hidden');
    const inp = el('input'); inp.type = 'file'; inp.accept = 'image/jpeg,image/png,image/webp';
    const rm = btn('🗑 حذف تصویر', '', async () => { state.data = ''; state.remove = true; prev.classList.add('hidden'); inp.value = ''; });
    inp.addEventListener('change', async () => { const f = inp.files[0]; if (!f) return; try { state.data = await shrinkImage(f); state.remove = false; prev.src = state.data; prev.classList.remove('hidden'); } catch (e) { toast(e.message, 'bad'); inp.value = ''; } });
    box.append(prev, inp, rm); return { node: box, state };
  }
  const applyImage = (path, st) => (st.data ? api(path, { data: st.data }) : st.remove ? api(path, { remove: true }) : Promise.resolve());

  const rewardM = (v, type) => (type === 'coins' ? Math.round(parseFloat(v) || 0) : Math.round((parseFloat(v) || 0) * 1000));
  // ───────── in-app announcements ─────────
  async function loadAnn() {
    const r = await guard(() => api('/api/admin/ann')); if (!r) return; const box = $('annBox'); box.replaceChildren();
    const LG = [['fa', 'فارسی'], ['en', 'English'], ['ar', 'العربية'], ['ru', 'Русский']];
    const toLocal = (ms) => { if (!ms) return ''; const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };
    for (const [slot, title] of [['popup', '🪟 پاپ‌آپ'], ['banner', '🏷 بنر بالای صفحه']]) {
      const a = r[slot] || { on: false, type: 'info', title: {}, text: {}, btn: {}, action: 'none', target: 'home', url: '', start: 0, end: 0 };
      const st = r.stats[slot]; const card = el('div', 'card'); card.append(el('h3', '', title + (r[slot] ? ' — نسخه ' + a.ver + ' · دیده‌شده: ' + st.v + ' · بسته‌شده: ' + st.c : '')));
      const f = el('div', 'form-grid'); card.append(f);
      const row = (label, input) => { const l = el('label'); l.append(el('span', '', label), input); f.append(l); return input; };
      const on = el('input'); on.type = 'checkbox'; on.checked = a.on; row('فعال', on);
      const type = el('select'); [['info', 'ℹ️ اطلاعیه'], ['promo', '🎁 تبلیغ'], ['warn', '⚠️ هشدار']].forEach(([v, n]) => { const o = el('option', '', n); o.value = v; if (v === a.type) o.selected = true; type.append(o); }); row('نوع', type);
      const T = {}, X = {}, B = {};
      for (const [l, n] of LG) {
        T[l] = el('input'); T[l].maxLength = 60; T[l].value = a.title[l] || ''; T[l].dir = l === 'en' || l === 'ru' ? 'ltr' : 'rtl'; row('عنوان — ' + n, T[l]);
        X[l] = el('textarea'); X[l].rows = 2; X[l].maxLength = 500; X[l].value = a.text[l] || ''; X[l].dir = T[l].dir; row('متن — ' + n, X[l]);
        B[l] = el('input'); B[l].maxLength = 30; B[l].value = a.btn[l] || ''; B[l].dir = T[l].dir; row('متن دکمه — ' + n + ' (اختیاری)', B[l]);
      }
      const act = el('select'); [['none', 'بدون دکمه'], ['tab', 'رفتن به یک بخش'], ['order', 'صفحه سفارش تبلیغ'], ['url', 'باز کردن لینک']].forEach(([v, n]) => { const o = el('option', '', n); o.value = v; if (v === a.action) o.selected = true; act.append(o); }); row('عملکرد دکمه', act);
      const tgt = el('select'); [['home', 'صفحه اصلی'], ['partners', 'اپ‌ها'], ['ref', 'دعوت'], ['league', 'لیگ'], ['lottery', 'جعبه‌ها'], ['wheel', 'گردونه'], ['wallet', 'کیف پول']].forEach(([v, n]) => { const o = el('option', '', n); o.value = v; if (v === a.target) o.selected = true; tgt.append(o); }); row('بخش مقصد (برای «رفتن به بخش»)', tgt);
      const url = el('input'); url.type = 'url'; url.dir = 'ltr'; url.placeholder = 'https://…'; url.value = a.url || ''; row('لینک (برای «باز کردن لینک»)', url);
      const s0 = el('input'); s0.type = 'datetime-local'; s0.value = toLocal(a.start); row('شروع (خالی = همین الان)', s0);
      const s1 = el('input'); s1.type = 'datetime-local'; s1.value = toLocal(a.end); row('پایان (خالی = تا خاموش کردن)', s1);
      const bot = el('input'); bot.type = 'checkbox'; row('همزمان از طریق بات هم برای کاربران فعال ارسال شود', bot);
      const resend = el('input'); resend.type = 'checkbox'; row('نمایش دوباره برای همه (حتی بدون تغییر متن)', resend);
      const save = btn('💾 ذخیره', 'good', async () => {
        const body = { on: on.checked, type: type.value, title: {}, text: {}, btn: {}, action: act.value, target: tgt.value, url: url.value.trim(), start: s0.value ? new Date(s0.value).getTime() : 0, end: s1.value ? new Date(s1.value).getTime() : 0, bot: bot.checked, resend: resend.checked };
        for (const [l] of LG) { body.title[l] = T[l].value; body.text[l] = X[l].value; body.btn[l] = B[l].value; }
        if (await guard(() => api('/api/admin/ann/' + slot, body))) { toast('ذخیره شد', 'good'); loadAnn(); }
      });
      card.append(save); box.append(card);
    }
  }
  async function loadPartners() {
    const r = await guard(() => api('/api/admin/partners')); if (!r) return;
    const form = $('paForm'); form.replaceChildren();
    const mk = (ph, w, dir) => { const i = el('input'); i.placeholder = ph; i.style.width = w; if (dir) i.dir = dir; return i; };
    const nm = mk('نام اپ (مثلاً GRAM 2048)', '170px'); nm.maxLength = 40;
    const ds = mk('توضیح کوتاه', '200px'); ds.maxLength = 120;
    const ur = mk('https://t.me/...?startapp=...', '260px', 'ltr');
    const so = mk('ترتیب', '60px', 'ltr'); so.type = 'number'; so.value = '0';
    const rw = mk('پاداش', '70px', 'ltr'); rw.type = 'number'; rw.min = '0'; rw.step = 'any'; rw.value = '0';
    const rt = el('select'); [['stars', '⭐ استارز'], ['coins', '🪙 سکه']].forEach(([v, n]) => { const o = el('option', '', n); o.value = v; rt.append(o); });
    const ms = mk('حداقل ثانیه', '80px', 'ltr'); ms.type = 'number'; ms.min = '0'; ms.max = '600'; ms.value = '30'; ms.title = 'حداقل ثانیه‌ی ماندن در اپ همکار';
    const vf = el('select'); [['time', '⏱ تأیید با مدت دور بودن'], ['postback', '🔗 تأیید توسط اپ همکار (postback)']].forEach(([v, n]) => { const o = el('option', '', n); o.value = v; vf.append(o); });
    const pk = imagePicker('');
    const add = btn('➕ افزودن', 'good', async () => {
      const c = await guard(() => api('/api/admin/partners', { name: nm.value.trim(), desc: ds.value.trim(), url: ur.value.trim(), sort: parseInt(so.value, 10) || 0, reward_type: rt.value, reward_m: rewardM(rw.value, rt.value), min_sec: parseInt(ms.value, 10) || 0, verify: vf.value })); if (!c) return;
      await guard(() => applyImage('/api/admin/partners/' + c.id + '/image', pk.state)); toast('اضافه شد', 'good'); loadPartners();
    });
    const line = el('div', 'filters'); line.append(nm, ds, ur, so, rw, rt, ms, vf, pk.node, add); form.append(line);
    const lab = (t, input) => { const l = el('label', 'pa-f'); l.append(el('span', '', t), input); return l; };
    const cards = r.items.map((p) => {
      const n = mk('', '100%'); n.value = p.name; n.maxLength = 40; const d = mk('', '100%'); d.value = p.desc; d.maxLength = 120;
      const u = mk('', '100%', 'ltr'); u.value = p.url; const s = mk('', '70px', 'ltr'); s.type = 'number'; s.value = p.sort;
      const rw2 = mk('', '80px', 'ltr'); rw2.type = 'number'; rw2.min = '0'; rw2.step = 'any'; rw2.value = p.rewardType === 'coins' ? p.reward : p.reward / 1000;
      const rt2 = el('select'); [['stars', '⭐ استارز'], ['coins', '🪙 سکه']].forEach(([v, nm2]) => { const o = el('option', '', nm2); o.value = v; if (v === p.rewardType) o.selected = true; rt2.append(o); });
      const rwBox = el('span', 'pa-row'); rwBox.append(rw2, rt2);
      const pic = imagePicker(p.img ? '/img/app-' + p.id + '?v=' + p.img : '');
      const ms2 = mk('', '80px', 'ltr'); ms2.type = 'number'; ms2.min = '0'; ms2.max = '600'; ms2.value = p.minSec;
      const vf2 = el('select'); [['time', '⏱ مدت دور بودن از CAReM (تقریبی)'], ['postback', '🔗 تأیید توسط اپ همکار (دقیق)']].forEach(([v, nm2]) => { const o = el('option', '', nm2); o.value = v; if (v === p.verify) o.selected = true; vf2.append(o); });
      const fields = () => ({ name: n.value.trim(), desc: d.value.trim(), url: u.value.trim(), sort: parseInt(s.value, 10) || 0, reward_type: rt2.value, reward_m: rewardM(rw2.value, rt2.value), min_sec: parseInt(ms2.value, 10) || 0, verify: vf2.value });
      const pbBox = el('div', 'hintbox');
      if (p.verify === 'postback' && p.secret) {
        const link = location.origin + '/api/partner-visit?secret=' + p.secret + '&uid={user_id}&secs={seconds}';
        const code = el('code', '', link); code.style.cssText = 'display:block;direction:ltr;word-break:break-all;margin:4px 0';
        pbBox.append('این آدرس را اپ/بک‌اند همکار صدا بزند (GET) وقتی کاربر (آیدی تلگرام = uid) به‌اندازه‌ی secs ثانیه در اپ ماند. آدرس مخفی است؛ در جایی عمومی منتشرش نکنید. ', code,
          btn('📋 کپی', '', async () => { try { await navigator.clipboard.writeText(link); toast('کپی شد', 'good'); } catch { prompt('آدرس:', link); } }),
          btn('🔄 ساخت کلید جدید', '', async () => { if (!confirm('کلید قبلی باطل شود؟')) return; if (await guard(() => api('/api/admin/partners/' + p.id, { regen: true, verify: 'postback' }))) { toast('کلید جدید ساخته شد', 'good'); loadPartners(); } }), el('div', '', 'تأییدهای دریافت‌شده: ' + p.visits));
      } else pbBox.append('در حالت «مدت دور بودن»، پاداش وقتی داده می‌شود که کاربر حداقل همین چند ثانیه از CAReM بیرون بوده باشد (ثابت نمی‌کند داخل اپ همکار بوده). برای تأیید دقیق، حالت postback را بگذارید و به اپ همکار آدرس تأیید بدهید (فقط اگر اپ خودتان است یا همکار می‌پذیرد).');
      const save = btn('💾 ذخیره', 'good', async () => {
        if (!(await guard(() => api('/api/admin/partners/' + p.id, { ...fields(), enabled: p.enabled })))) return;
        await guard(() => applyImage('/api/admin/partners/' + p.id + '/image', pic.state)); toast('ذخیره شد', 'good'); loadPartners();
      });
      const vis = btn(p.enabled ? '🙈 مخفی کردن از اپ' : '👁 نمایش در اپ', '', async () => { if (await guard(() => api('/api/admin/partners/' + p.id, { enabled: !p.enabled }))) { toast(p.enabled ? 'مخفی شد' : 'نمایش داده می‌شود', 'good'); loadPartners(); } });
      const del = btn('🗑 حذف کامل', 'bad', async () => { if (!confirm('«' + p.name + '» برای همیشه حذف شود؟')) return; if (await guard(() => api('/api/admin/partners/' + p.id + '/delete', {}))) { toast('حذف شد', 'good'); loadPartners(); } });
      const card = el('div', 'pa-card' + (p.enabled ? '' : ' off'));
      const head = el('div', 'pa-head'); head.append(el('b', '', p.name), tag(p.enabled ? 'نمایش داده می‌شود' : 'مخفی', p.enabled ? 'good' : ''), num('کلیک ' + p.clicks + ' / دریافت ' + p.claimed, 'gold'));
      const acts = el('div', 'pa-acts'); acts.append(save, vis, del);
      card.append(head, lab('نام', n), lab('توضیح', d), lab('لینک', u), lab('ترتیب', s), lab('پاداش (یک‌بار برای هر کاربر؛ ۰ = بدون پاداش)', rwBox), lab('حداقل ثانیه‌ی ماندن در اپ همکار', ms2), lab('روش تأیید', vf2), pbBox, lab('تصویر', pic.node), acts);
      return card;
    });
    const list = el('div', 'pa-list'); if (cards.length) list.append(...cards); else list.append(el('div', 'empty', 'هنوز اپی اضافه نشده است.'));
    $('paTable').replaceChildren(list);
  }

  // ───────── ads & channels ─────────
  let adsData = null; let rates = null; let ADS_BOT_LINK = '';
  const rewardTxt = (t) => (t.rewardType === 'coins' ? t.reward + ' 🪙' : stars(t.reward) + ' ⭐');
  const shortUrl = (u) => { const c = el('span', 'url-cell num', u || '—'); c.title = u || ''; return c; };
  async function loadAds() {
    const r = await guard(() => api('/api/admin/tasks')); if (!r) return; adsData = r; ADS_BOT_LINK = r.botLink || '';
    const state = (t) => (t.enabled ? tag('فعال', 'green') : tag('غیرفعال', 'red'));
    const ads = r.items.filter((t) => t.type === 'ad'); const subs = r.items.filter((t) => t.type === 'sub');
    $('adsTable').replaceChildren(table(['#', 'وضعیت', 'پاداش', 'سقف', 'لینک تبلیغ', 'شرط', 'دریافت (۲۴س / کل)', 'کلیک ۲۴س', 'پرداختی'],
      ads.map((t) => [num(t.key), state(t), num(rewardTxt(t), 'gold'), num(`${t.maxCount || r.settings.perTaskLimit} / ${t.windowH || r.settings.windowH}س`), shortUrl(t.url), [t.click ? 'کلیک اجباری' : '', t.postback ? 'پست‌بک' : ''].filter(Boolean).join(' + ') || '—',
        num(`${t.claims24} / ${t.claims}`), t.click ? num(`${t.clicks24} از ${t.sessions24}`) : '—', num(t.rewardType === 'coins' ? t.paid + ' 🪙' : stars(t.paid))]), (i) => openTask(ads[i])));
    const usd = (n) => (Math.round((n || 0) * 100) / 100).toLocaleString('en-US') + ' USDT';
    const fmtFx = (n) => { const R = rates || {}; return R.cryptoRate > 0 && n ? ` ≈ ${Math.round(n / R.cryptoRate).toLocaleString('en-US')} ⭐` : ''; }; // ⭐ equivalent via the payout rate (USD per star)
    const got = (t) => (t.orderStay > 0 ? t.orderKept : t.orderDone); // members counted for the order (stayers only when a minimum stay is set)
    const rev = (t) => Math.min(got(t), t.orderTarget || got(t)) * (t.orderPrice || 0); // USDT earned from this order
    const tot = subs.reduce((a, t) => ({ rev: a.rev + rev(t), got: a.got + (t.orderPaid || 0) }), { rev: 0, got: 0 });
    $('subsSummary').textContent = tot.rev || tot.got ? `💰 درآمد سفارش‌ها: ${usd(tot.rev)}${fmtFx(tot.rev)}\nدریافت‌شده: ${usd(tot.got)}${fmtFx(tot.got)} · مانده طلب: ${usd(tot.rev - tot.got)}${fmtFx(tot.rev - tot.got)}` : '';
    $('subsTable').replaceChildren(table(['#', 'وضعیت', 'پاداش', 'کانال', 'سفارش (انجام/هدف)', 'درآمد', 'مانده طلب', 'صاحب کانال', 'عضو فعلی', 'پرداختی'],
      subs.map((t) => [num(t.key), state(t), num(rewardTxt(t), 'gold'), num(t.channel), num((t.orderTarget ? `${got(t)} / ${t.orderTarget}` : String(got(t))) + (t.orderStay > 0 ? ` 🕒${t.orderStay}d` + (t.orderFinal ? ' ✔' : '') : '')), num(rev(t) ? usd(rev(t)) + fmtFx(rev(t)) : '—'), num(t.orderPrice ? usd(rev(t) - (t.orderPaid || 0)) : '—'), t.orderOwner || '—', num(String(t.subscribed)), num(t.rewardType === 'coins' ? t.paid + ' 🪙' : stars(t.paid))]), (i) => openTask(subs[i])));
    $('setLimit').value = r.settings.perTaskLimit; $('setRecheck').value = r.settings.subRecheckMin; $('setHideDone').value = r.settings.hideDoneH; $('setAnnChan').value = r.settings.annChannel || ''; $('setAnnChanOn').checked = !!r.settings.annChannelOn; $('setAnnChanLang').value = r.settings.annChannelLang || 'fa+en'; $('setAnnLeague').checked = !!r.settings.annLeagueOn; $('setAnnLottery').checked = !!r.settings.annLotteryOn; $('setAnnWd').checked = !!r.settings.annWdOn; $('setAnnWdHour').value = r.settings.annWdHour; $('setAnnWdMin').value = r.settings.annWdMin; $('setAnnQFrom').value = r.settings.annQuietFrom; $('setAnnQTo').value = r.settings.annQuietTo; $('setAnnCap').value = r.settings.annCap; $('setAnnSilent').checked = !!r.settings.annSilent; $('setRefTasks').value = r.settings.refAdsNeeded; $('setRefMinAds').value = r.settings.refMinAds; $('setRefBonus').value = r.settings.refBonus / 1000; $('setRefPct').value = r.settings.refPct; $('setWindow').value = r.settings.windowH; $('setSpinAd').value = r.settings.spinAdUrl || ''; $('setPayStars').value = r.settings.payUrlStars || '{profile}'; $('setPayGift').value = r.settings.payUrlGift || '{profile}';
    { const a = r.settings.giga; $('setGigaOn').checked = a.on; $('setGigaId').value = a.id; $('setGigaType').value = a.rtype; $('setGigaReward').value = a.rtype === 'stars' ? a.reward / 1000 : a.reward; $('setGigaCooldown').value = a.cooldownSec; $('setGigaDaily').value = a.daily; $('setGigaMin').value = a.minWatchSec; }
    { const a = r.settings.adsg; $('setAdsgOn').checked = a.on; $('setAdsgId').value = a.id; $('setAdsgType').value = a.rtype; $('setAdsgReward').value = a.rtype === 'stars' ? a.reward / 1000 : a.reward; $('setAdsgCooldown').value = a.cooldownSec; $('setAdsgDaily').value = a.daily; $('setAdsgMin').value = a.minWatchSec; $('setAdsgDebug').checked = a.debug; }
    $('setTadsId').value = r.settings.tadsId || ''; $('setTadsCoins').value = r.settings.tadsCoins; $('setTadsCooldown').value = r.settings.tadsCooldown; $('setTadsDaily').value = r.settings.tadsDaily; $('setTadsHook').value = r.settings.tadsHookUrl || ''; $('setTadsDebug').checked = !!r.settings.tadsDebug; $('setTadsTest').checked = !!r.settings.tadsTest; $('setOnGift').checked = !!r.settings.payGift; $('setOnBalance').checked = !!r.settings.payBalance; $('setOnCrypto').checked = !!r.settings.payCrypto; $('setCryptoRate').value = r.settings.cryptoRate; $('setCryptoMin').value = r.settings.cryptoMinUsd; $('setSupport').value = r.settings.supportUrl || ''; $('setOrderUrl').value = r.settings.orderUrl || ''; $('setOrderIntro').value = r.settings.orderIntro || ''; $('setOrderPrices').value = r.settings.orderPrices || ''; $('setOrderUnit').value = r.settings.orderUnit; $('setOrderMin').value = r.settings.orderMin; $('setOrderHide').value = r.settings.orderHideDays; rates = r.settings; { const n = r.settings.notif, sk = r.settings.streak; $('setNotifOn').checked = n.on; $('setNotifDaily').checked = n.daily; $('setNotifRisk').checked = n.risk; $('setNotifAdRest').checked = n.adRest; $('setNotifNewSub').checked = n.newSub; $('setNotifMax').value = n.maxPerDay; $('notifStat').textContent = `ارسال‌شده از آخرین راه‌اندازی سرور — روزانه: ${n.stat.daily}، زنجیره: ${n.stat.risk}، استراحت تبلیغ: ${n.stat.adRest}، تسک جدید: ${n.stat.newSub}، مسدودکنندگان ربات: ${n.stat.blocked}`; $('setStreakOn').checked = sk.on; $('setStreakBonuses').value = sk.bonuses.map((x) => x / 1000).join(', '); $('setStreakMarks').value = sk.marks.join(', '); } $('setEta').value = r.settings.payEtaH; $('setFaq').value = (r.settings.faq || []).map((x) => x.q + '\n' + x.a).join('\n---\n');
    $('adsHint').textContent = 'برای ویرایش، روی هر ردیف کلیک کنید. تغییرات تا حدود یک دقیقه بعد در مینی‌اپ کاربران اعمال می‌شود. تسک غیرفعال برای کاربران مخفی می‌شود.';
  }
  $('addAd').addEventListener('click', () => openTask(null, 'ad'));
  $('addSub').addEventListener('click', () => openTask(null, 'sub'));
  // each settings form saves only its own section
  const csv = (id) => $(id).value.split(/[,،\s]+/).filter(Boolean);
  const SEC = {
    fLimits: () => ({ annChannel: $('setAnnChan').value.trim(), annChannelOn: $('setAnnChanOn').checked, annChannelLang: $('setAnnChanLang').value, annLeagueOn: $('setAnnLeague').checked, annLotteryOn: $('setAnnLottery').checked, annWdOn: $('setAnnWd').checked, annWdHour: parseInt($('setAnnWdHour').value, 10), annWdMin: parseInt($('setAnnWdMin').value, 10), annQuietFrom: parseInt($('setAnnQFrom').value, 10), annQuietTo: parseInt($('setAnnQTo').value, 10), annCap: parseInt($('setAnnCap').value, 10), annSilent: $('setAnnSilent').checked, refAdsNeeded: parseInt($('setRefTasks').value, 10), refMinAds: parseInt($('setRefMinAds').value, 10), refBonus: Math.round(parseFloat($('setRefBonus').value) * 1000), refPct: parseInt($('setRefPct').value, 10), hideDoneH: parseInt($('setHideDone').value, 10), subRecheckMin: parseInt($('setRecheck').value, 10), perTaskLimit: parseInt($('setLimit').value, 10), windowH: parseInt($('setWindow').value, 10), spinAdUrl: $('setSpinAd').value.trim() }),
    fPay: () => ({ payUrlStars: $('setPayStars').value.trim(), payUrlGift: $('setPayGift').value.trim(), payGift: $('setOnGift').checked, payBalance: $('setOnBalance').checked, payCrypto: $('setOnCrypto').checked, cryptoRate: parseFloat($('setCryptoRate').value) || 0.01, cryptoMinUsd: parseFloat($('setCryptoMin').value) || 0 }),
    fGiga: () => ({ gigaOn: $('setGigaOn').checked, gigaId: $('setGigaId').value.trim(), gigaType: $('setGigaType').value, gigaReward: $('setGigaType').value === 'stars' ? Math.round((parseFloat($('setGigaReward').value) || 0) * 1000) : Math.round(parseFloat($('setGigaReward').value) || 0), gigaCooldown: parseInt($('setGigaCooldown').value, 10) || 0, gigaDaily: parseInt($('setGigaDaily').value, 10) || 0, gigaMinWatch: parseInt($('setGigaMin').value, 10) || 0 }),
    fAdsg: () => ({ adsgOn: $('setAdsgOn').checked, adsgId: $('setAdsgId').value.trim(), adsgType: $('setAdsgType').value, adsgReward: $('setAdsgType').value === 'stars' ? Math.round((parseFloat($('setAdsgReward').value) || 0) * 1000) : Math.round(parseFloat($('setAdsgReward').value) || 0), adsgCooldown: parseInt($('setAdsgCooldown').value, 10) || 0, adsgDaily: parseInt($('setAdsgDaily').value, 10) || 0, adsgMinWatch: parseInt($('setAdsgMin').value, 10) || 0, adsgDebug: $('setAdsgDebug').checked }),
    fTads: () => ({ tadsId: $('setTadsId').value.trim(), tadsDebug: $('setTadsDebug').checked, tadsTest: $('setTadsTest').checked, tadsCoins: parseInt($('setTadsCoins').value, 10) || 0, tadsCooldown: parseInt($('setTadsCooldown').value, 10) || 0, tadsDaily: parseInt($('setTadsDaily').value, 10) || 0 }),
    fNotif: () => ({ notifOn: $('setNotifOn').checked, notifDaily: $('setNotifDaily').checked, notifRisk: $('setNotifRisk').checked, notifAdRest: $('setNotifAdRest').checked, notifNewSub: $('setNotifNewSub').checked, notifMax: parseInt($('setNotifMax').value, 10) || 3 }),
    fStreak: () => ({ streakOn: $('setStreakOn').checked, streakBonuses: csv('setStreakBonuses').map((x) => Math.round(parseFloat(x) * 1000)), streakMarks: csv('setStreakMarks').map(Number) }),
    fOrder: () => ({ orderUrl: $('setOrderUrl').value.trim(), orderIntro: $('setOrderIntro').value.trim(), orderPrices: $('setOrderPrices').value.trim(), orderUnit: parseFloat($('setOrderUnit').value) || 0, orderHideDays: parseInt($('setOrderHide').value, 10), orderMin: parseInt($('setOrderMin').value, 10) || 100 }),
    fSupport: () => ({ supportUrl: $('setSupport').value.trim(), payEtaH: parseInt($('setEta').value, 10) || 0, faq: $('setFaq').value.split(/\n-{3,}\n/).map((b) => { const l = b.trim().split('\n'); return { q: (l.shift() || '').trim(), a: l.join('\n').trim() }; }).filter((x) => x.q && x.a) }),
  };
  Object.keys(SEC).forEach((id) => $(id).addEventListener('submit', async (e) => {
    e.preventDefault();
    if (await guard(() => api('/api/admin/settings', SEC[id]()))) { toast('ذخیره شد', 'good'); loadAds(); }
  }));
  // small sub-tabs inside a tab
  document.querySelectorAll('.subnav').forEach((nav) => nav.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-sub]'); if (!b) return; const sec = nav.parentElement;
    nav.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    sec.querySelectorAll(':scope > .subpane').forEach((pn) => pn.classList.toggle('active', pn.id === b.dataset.sub));
  }));

  function openTask(t, type) {
    const isNew = !t; type = t ? t.type : type; const isSub = type === 'sub';
    $('drawerTitle').textContent = isNew ? (isSub ? 'افزودن کانال عضویت' : 'افزودن تبلیغ') : (isSub ? 'کانال ' + t.channel : 'تبلیغ ' + t.key);
    const body = $('drawerBody'); body.replaceChildren();
    const form = el('form', 'task-form');
    const field = (label, input) => { const l = el('label'); l.append(el('span', '', label), input); form.append(l); return input; };
    const check = (label, checked) => { const l = el('label', 'chk'); const i = el('input'); i.type = 'checkbox'; i.checked = checked; l.append(i, el('span', '', label)); form.append(l); return i; };
    const rtype = el('select'); [['stars', '⭐ استارز (قابل برداشت)'], ['coins', '🪙 سکه‌ی درون‌بازی (برای جعبه‌های شانس)']].forEach(([v, n]) => { const o = el('option', '', n); o.value = v; rtype.append(o); });
    rtype.value = t && t.rewardType === 'coins' ? 'coins' : 'stars'; field('نوع پاداش (کادر تسک‌های سکه‌ای در مینی‌اپ رنگ متفاوت دارد)', rtype);
    const reward = el('input'); reward.type = 'number'; reward.required = true; reward.dir = 'ltr';
    const unit = () => { const c = rtype.value === 'coins'; reward.step = c ? '1' : '0.001'; reward.min = c ? '1' : '0.001'; };
    reward.value = t ? (t.rewardType === 'coins' ? t.reward : t.reward / 1000) : ''; unit();
    const rLabel = field('پاداش هر بار انجام (مقدار به واحد انتخاب‌شده)', reward);
    rtype.addEventListener('change', () => { unit(); reward.value = ''; });
    const url = el('input'); url.type = 'url'; url.dir = 'ltr'; url.placeholder = isSub ? 'https://t.me/your_channel' : 'https://…'; url.value = t ? t.url : ''; url.required = isSub || isNew;
    field(isSub ? 'لینک عضویت (https://t.me/…)' : 'لینک تبلیغ (از شبکه‌ی تبلیغاتی). می‌توانید {sid} و {uid} را در لینک بگذارید', url);
    let channel = null; let res = null;
    if (isSub) {
      channel = el('input'); channel.dir = 'ltr'; channel.placeholder = '@your_channel'; channel.value = t ? t.channel : ''; channel.required = true; channel.readOnly = !isNew && !!t.channel;
      field(isNew || !t.channel ? 'کانال (@username یا آیدی عددی -100…) — هنوز ثبت نشده، همین‌جا وارد کنید' : 'کانال (بعد از ثبت قابل تغییر نیست)', channel);
      res = el('div', 'checkres'); const cb = el('button', 'btn small', '🔍 بررسی کانال و دسترسی بات'); cb.type = 'button';
      cb.addEventListener('click', async () => {
        res.className = 'checkres'; res.textContent = '…';
        const r = await guard(() => api('/api/admin/check-channel', { channel: channel.value.trim() })); if (!r) { res.textContent = ''; return; }
        if (!r.ok) { res.className = 'checkres bad'; res.textContent = '❌ ' + r.error; return; }
        res.className = 'checkres ' + (r.botIsAdmin ? 'good' : 'bad');
        res.textContent = r.botIsAdmin ? `✅ «${r.title}» — بات ادمین است — اعضا: ${r.members ?? '؟'}` : `⚠️ «${r.title}» پیدا شد ولی بات ادمین نیست (وضعیت: ${r.botStatus}). بات را ادمین کانال کنید وگرنه بررسی عضویت کار نمی‌کند.`;
      });
      form.append(cb, res);
    }
    const click = !isSub ? check('کلیک اجباری (بدون کلیک فقط نصف پاداش)', t ? t.click : false) : null;
    const postback = !isSub ? check('تایید با پست‌بک شبکه‌ی تبلیغاتی (بدون تایید شبکه پاداش داده نمی‌شود)', t ? t.postback : false) : null;
    let maxc = null; let winh = null;
    if (!isSub) {
      maxc = el('input'); maxc.type = 'number'; maxc.min = '0'; maxc.max = '1000'; maxc.dir = 'ltr'; maxc.value = t ? t.maxCount : 0; maxc.placeholder = '0';
      field(`تعداد دفعات مجاز برای هر کاربر در هر بازه (۰ = پیش‌فرض عمومی: ${adsData ? adsData.settings.perTaskLimit : ''})`, maxc);
      winh = el('input'); winh.type = 'number'; winh.min = '0'; winh.max = '720'; winh.dir = 'ltr'; winh.value = t ? t.windowH : 0; winh.placeholder = '0';
      field(`ساعت استراحت بعد از رسیدن به سقف (۰ = پیش‌فرض عمومی: ${adsData ? adsData.settings.windowH : ''})`, winh);
    } else form.append(el('div', 'hintbox', 'تسک عضویت برای هر کاربر فقط یک‌بار قابل انجام است (سقف روزانه ندارد).'));
    let fTitle = null; let fDesc = null;
    if (isSub) {
      fTitle = field('نام نمایشی کانال در اپ (اختیاری؛ خالی = «کانال ۱» و ...)', el('input')); fTitle.value = (t && t.title) || ''; fTitle.maxLength = 40;
      fDesc = field('توضیح کوتاه (اختیاری، زیر نام کانال نمایش داده می‌شود)', el('input')); fDesc.value = (t && t.descr) || ''; fDesc.maxLength = 160;
    }
    let oTg = null; let oT = null; let oP = null; let oO = null; let oPaid = null; let oStay = null; let oRegen = null;
    if (isSub) { // channel order (campaign sold to a channel owner)
      form.append(el('div', 'hintbox', '📦 سفارش عضو (اختیاری): اگر هدف تعیین کنید، با رسیدن به آن تسک خودکار خاموش می‌شود و به شما پیام می‌آید.'));
      const num = (v, ph) => { const i = el('input'); i.type = 'number'; i.min = '0'; i.dir = 'ltr'; i.value = v || 0; i.placeholder = ph; return i; };
      oT = field('هدف تعداد عضو (۰ = بدون هدف)', num(t && t.orderTarget, '0'));
      oStay = field('حداقل ماندن اعضا در کانال (ساعت؛ ۲۴ = یک روز، ۰ = بررسی نشود). با مقدار بیشتر از ۰ فقط اعضای ماندگار به هدف شمرده می‌شوند و اگر کسی برود تسک دوباره باز می‌شود', num(t && t.orderStay, '0'));
      oP = field('قیمت هر عضو (USDT، مثلاً 0.05) — فقط برای محاسبه‌ی درآمد', num(t && t.orderPrice, '0'));
      oPaid = field('مبلغ دریافت‌شده از صاحب کانال تا الان (USDT)', num(t && t.orderPaid, '0'));
      oO = field('صاحب کانال / توضیح (فقط برای شما)', el('input')); oO.value = (t && t.orderOwner) || ''; oO.maxLength = 80;
      oTg = field('آیدی تلگرام صاحب کانال (عدد یا @username؛ اختیاری) — سفارش داخل «سفارش‌های من» او در مینی‌اپ دیده می‌شود', el('input')); oTg.dir = 'ltr'; oTg.value = t && t.ownerTg ? String(t.ownerTg) : ''; oTg.placeholder = '123456789 / @username'; oTg.maxLength = 40;
      if (t && t.ownerTg && t.ownerTgName) form.append(el('div', 'hintbox', 'صاحب فعلی: ' + t.ownerTgName));
      if (t && t.orderToken) {
        const link = ADS_BOT_LINK ? ADS_BOT_LINK + t.orderToken : location.origin + '/o/' + t.orderToken; const lb = el('div', 'hintbox'); lb.append('لینک خصوصی پیشرفت برای صاحب کانال (فقط‌خواندنی؛ داخل مینی‌اپ تلگرام باز می‌شود): ');
        const code = el('code', '', link); code.style.cssText = 'display:block;direction:ltr;word-break:break-all;margin:4px 0';
        lb.append(code, btn('📋 کپی لینک', '', async () => { try { await navigator.clipboard.writeText(link); toast('کپی شد', 'good'); } catch { prompt('لینک:', link); } }));
        form.append(lb); oRegen = check('ساخت لینک جدید و باطل‌کردن لینک قبلی (با ذخیره)', false);
      }
    }
    let imgPick = null;
    if (isSub) { form.append(el('div', 'hintbox', '🖼 بنر / تصویر کانال (اختیاری، JPG/PNG/WEBP؛ خودکار کوچک می‌شود). در کارت تسک داخل اپ نمایش داده می‌شود.')); imgPick = imagePicker(t && t.img ? '/img/task-' + t.key + '?v=' + t.img : ''); form.append(imgPick.node); }
    const enabled = check('فعال (برای کاربران نمایش داده شود)', t ? t.enabled : true);
    if (!isSub) { const h = el('div', 'hintbox'); h.append('لینک پست‌بک برای شبکه‌ی تبلیغاتی: '); const c = el('code', '', adsData && adsData.postbackTemplate ? adsData.postbackTemplate : 'ابتدا ADS_POSTBACK_SECRET را در .env تنظیم کنید'); h.append(c, el('br'), 'رویداد کلیک: همان لینک با ', el('code', '', '&event=click')); form.append(h); }
    const save = el('button', 'btn primary', isNew ? 'افزودن' : 'ذخیره'); save.type = 'submit'; form.append(save);
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); const coins = rtype.value === 'coins'; const m = coins ? Math.round(parseFloat(reward.value)) : Math.round(parseFloat(reward.value) * 1000);
      const b = { reward_type: rtype.value, reward_m: m, url: url.value.trim(), enabled: enabled.checked };
      if (isSub) { b.title = fTitle.value.trim(); b.descr = fDesc.value.trim(); b.ownerTg = oTg.value.trim(); b.orderTarget = parseInt(oT.value, 10) || 0; b.orderStay = parseInt(oStay.value, 10) || 0; b.orderPrice = parseFloat(oP.value) || 0; b.orderPaid = parseFloat(oPaid.value) || 0; b.orderOwner = oO.value.trim(); if (oRegen && oRegen.checked) b.orderRegen = true; }
      if (!isSub) { b.click = click.checked; b.postback = postback.checked; b.maxCount = parseInt(maxc.value, 10) || 0; b.windowH = parseInt(winh.value, 10) || 0; }
      if (isNew) { b.type = type; if (isSub) b.channel = channel.value.trim(); } else if (isSub && !t.channel) b.channel = channel.value.trim();
      const sv = await guard(() => api(isNew ? '/api/admin/tasks' : '/api/admin/tasks/' + t.key, b));
      if (sv) { if (imgPick) { const k = isNew ? sv.key : t.key; if (!(await guard(() => applyImage('/api/admin/tasks/' + k + '/image', imgPick.state)))) { loadAds(); return; } } toast('ذخیره شد', 'good'); drawer.classList.add('hidden'); loadAds(); }
    });
    body.append(form);
    if (!isNew) {
      const kv = el('div', 'kv'); [['دریافت‌ها (کل)', t.claims], ['دریافت‌ها (۲۴ساعت)', t.claims24], ['پرداختی', t.rewardType === 'coins' ? t.paid + ' 🪙' : stars(t.paid)], [isSub ? 'عضو فعلی' : 'کلیک ۲۴س', isSub ? t.subscribed : `${t.clicks24} از ${t.sessions24}`]].forEach(([k, v]) => { const d = el('div'); d.append(el('b', '', k), num(String(v))); kv.append(d); });
      body.append(kv);
      body.append(btn('🗑 حذف این تسک', 'bad', async () => { if (!confirm('این تسک برای همیشه حذف شود؟ (تاریخچه‌ی تراکنش‌ها می‌ماند). اگر فقط می‌خواهید مخفی شود، «فعال» را بردارید.')) return; if (await guard(() => api(`/api/admin/tasks/${t.key}/delete`, {}))) { toast('حذف شد', 'good'); drawer.classList.add('hidden'); loadAds(); } }));
    }
    drawer.classList.remove('hidden');
  }


  // ───────── wheel of fortune ─────────
  let wheelRows = [];
  const WTYPES = [['stars', '⭐ استارز'], ['coins', '🪙 سکه'], ['none', '💨 پوچ']];
  function renderWheelRows() {
    const total = wheelRows.reduce((a, r) => a + (r.w || 0), 0) || 1; const box = $('wheelRows'); box.replaceChildren();
    wheelRows.forEach((r, i) => {
      const row = el('div', 'wrow'); row.append(el('b', 'num', String(i + 1)));
      const sel = el('select'); WTYPES.forEach(([v, n]) => { const o = el('option', '', n); o.value = v; sel.append(o); }); sel.value = r.t;
      const amt = el('input'); amt.type = 'number'; amt.dir = 'ltr'; amt.min = '0'; amt.step = r.t === 'coins' ? '1' : '0.001'; amt.placeholder = r.t === 'coins' ? 'تعداد سکه' : 'مقدار ⭐';
      amt.value = r.t === 'none' ? '' : (r.t === 'coins' ? r.a : r.a / 1000); amt.disabled = r.t === 'none';
      const w = el('input'); w.type = 'number'; w.min = '0'; w.step = '1'; w.dir = 'ltr'; w.value = r.w; w.title = 'وزن';
      const pct = el('span', 'num muted', (r.w / total * 100).toFixed(1) + '٪');
      sel.addEventListener('change', () => { r.t = sel.value; if (r.t === 'none') r.a = 0; else if (!r.a) r.a = r.t === 'coins' ? 5 : 250; renderWheelRows(); });
      amt.addEventListener('input', () => { const v = parseFloat(amt.value); r.a = Number.isFinite(v) ? (r.t === 'coins' ? Math.round(v) : Math.round(v * 1000)) : 0; });
      w.addEventListener('input', () => { r.w = Math.max(0, parseInt(w.value, 10) || 0); const tt = wheelRows.reduce((a, x) => a + x.w, 0) || 1; box.querySelectorAll('.pct').forEach((p, k) => { p.textContent = (wheelRows[k].w / tt * 100).toFixed(1) + '٪'; }); });
      pct.classList.add('pct');
      const del = btn('🗑', 'bad', async () => { if (wheelRows.length <= 4) return toast('حداقل ۴ خانه لازم است', 'bad'); wheelRows.splice(i, 1); renderWheelRows(); });
      row.append(sel, amt, el('span', 'muted', 'وزن'), w, pct, del); box.append(row);
    });
  }
  async function loadWheel() {
    const r = await guard(() => api('/api/admin/wheel')); if (!r) return;
    wheelRows = r.slices.map((x) => ({ ...x })); renderWheelRows(); $('wheelEarn').value = r.spinEarn / 1000;
    const c = $('wheelSummary'); c.replaceChildren(
      stat('میانگین پرداخت هر چرخش', stars(r.ev.starsEquiv) + ' ⭐', `${stars(r.ev.stars)} ⭐ + ${r.ev.coins.toFixed(2)} 🪙 (ارزش هر سکه ${stars(r.coinValue)} ⭐)`),
      stat('شانس پوچ', (r.ev.noneChance * 100).toFixed(1) + '٪'), stat('چرخش‌ها (۷ روز)', String(r.spins7d)),
      stat('پرداختی گردونه (۷ روز)', stars(r.paid7d.stars) + ' ⭐', r.paid7d.coins + ' 🪙'), stat('جایزه‌ی منتظر دریافت', String(r.pendingPrizes)));
    $('wheelHint').textContent = 'بعد از هر چرخش، جایزه فقط پس از دیدن تبلیغ گردونه پرداخت می‌شود. لینک تبلیغ گردونه در تب «تبلیغات و کانال‌ها» تنظیم می‌شود.';
  }
  $('wheelAdd').addEventListener('click', () => { if (wheelRows.length >= 16) return toast('حداکثر ۱۶ خانه', 'bad'); wheelRows.push({ t: 'stars', a: 250, w: 10 }); renderWheelRows(); });
  $('wheelSave').addEventListener('click', async () => {
    if (await guard(() => api('/api/admin/wheel', { slices: wheelRows, spinEarn: Math.round(parseFloat($('wheelEarn').value) * 1000) }))) { toast('گردونه ذخیره شد', 'good'); loadWheel(); }
  });

  // ───────── lucky boxes / lottery ─────────
  const TN = { gold: 'طلایی', silver: 'نقره‌ای', bronze: 'برنزی' };
  async function loadLot() {
    const r = await guard(() => api('/api/admin/lottery')); if (!r) return; const c = r.config; const ev = r.event;
    $('lotSummary').replaceChildren(
      stat('رویداد فعلی', '#' + ev.id, 'پایان: ' + when(ev.end_at)),
      stat('جعبه‌های بازشده', String(ev.boxes.n), `${ev.boxes.users} کاربر · ${ev.boxes.coins} 🪙 خرج‌شده`),
      stat('سکه‌ی در گردش', String(r.coinsInCirculation) + ' 🪙'),
      ...['gold', 'silver', 'bronze'].map((t) => stat(`بلیط ${TN[t]}`, String(ev.tiers[t].holders) + ' دارنده', `${ev.tiers[t].pieces} تکه · جایزه‌ی فعلی ${stars(ev.prizesNow[t])} ⭐`)));
    const f = $('lotForm'); f.replaceChildren();
    const num_ = (label, get, set, step) => { const l = el('label'); const i = el('input'); i.type = 'number'; i.step = step || '1'; i.dir = 'ltr'; i.value = get(); i.addEventListener('input', () => set(parseFloat(i.value))); l.append(el('span', '', label), i); f.append(l); };
    const cfg = JSON.parse(JSON.stringify(c)); const star = (obj, k) => [() => obj[k] / 1000, (v) => { obj[k] = Math.round(v * 1000); }];
    const en = el('label', 'chk'); const eb = el('input'); eb.type = 'checkbox'; eb.checked = cfg.enabled; eb.addEventListener('change', () => { cfg.enabled = eb.checked; }); en.append(eb, el('span', '', 'بخش جعبه‌های شانس فعال باشد')); f.append(en);
    num_('هزینه‌ی باز کردن یک جعبه (🪙)', () => cfg.boxCost, (v) => { cfg.boxCost = v; });
    num_('ارزش هر سکه (به هزارم ⭐؛ ۱۰ = ۰٫۰۱ ⭐)', () => cfg.coinValue, (v) => { cfg.coinValue = v; });
    num_('تعداد تکه برای یک بلیط', () => cfg.perTicket, (v) => { cfg.perTicket = v; });
    num_('سقف بلیط برای هر نوع', () => cfg.maxTickets, (v) => { cfg.maxTickets = v; });
    num_('سقف جعبه در شبانه‌روز برای هر کاربر', () => cfg.boxesPerDay, (v) => { cfg.boxesPerDay = v; });
    num_('طول هر رویداد (روز)', () => cfg.eventDays, (v) => { cfg.eventDays = v; });
    num_('سقف جایزه نسبت به سکه‌ی خرج‌شده (٪) — برای ایمنی در رویدادهای کم‌شرکت‌کننده', () => cfg.prizePct, (v) => { cfg.prizePct = v; });
    for (const t of ['gold', 'silver', 'bronze']) num_(`شانس تکه‌ی ${TN[t]} (وزن)`, () => cfg.chances[t], (v) => { cfg.chances[t] = v; });
    for (const t of ['gold', 'silver', 'bronze']) num_(`جایزه‌ی ${TN[t]} — فقط یک برنده (⭐، سقف)`, ...star(cfg.prizes, t), '0.01');
    for (const t of ['gold', 'silver', 'bronze']) num_(`جایزه‌ی تسلیت هر بلیط ${TN[t]} برنده‌نشده (⭐)`, ...star(cfg.consolation, t), '0.01');
    num_('تبدیل: چند تکه‌ی برنزی ← یک تکه‌ی نقره‌ای', () => cfg.convert.bronzeToSilver, (v) => { cfg.convert.bronzeToSilver = v; });
    num_('تبدیل: چند تکه‌ی نقره‌ای ← یک تکه‌ی طلایی', () => cfg.convert.silverToGold, (v) => { cfg.convert.silverToGold = v; });
    const save = el('button', 'btn primary', '💾 ذخیره‌ی تنظیمات'); save.type = 'submit'; f.append(save);
    f.onsubmit = async (e) => { e.preventDefault(); if (await guard(() => api('/api/admin/lottery/config', cfg))) { toast('ذخیره شد (از رویداد بعدی برای طول دوره؛ بقیه فوری)', 'good'); loadLot(); } };
    f.append(el('p', 'muted', 'قانون جایزه: جایزه‌ی هر نوع = کمینه‌ی «سقف جایزه» و «درصد تعیین‌شده از ارزش سکه‌های خرج‌شده در همان رویداد». تنظیمات قرعه‌کشی‌ای که تمام می‌شود همان لحظه ثبت می‌گردد.'));
    $('lotHistory').replaceChildren(table(['#', 'پایان', 'سکه‌ی خرج‌شده', 'طلایی', 'نقره‌ای', 'برنزی', 'تسلیت پرداختی ⭐', 'seed'], r.history.map((h) => [num(String(h.id)), when(h.drawn_at), num(String(h.spent) + ' 🪙'),
      ...['gold', 'silver', 'bronze'].map((t) => { const x = h.tiers[t]; return x.winner ? num(`کاربر ${x.winner} · ${stars(x.prize)} ⭐ (از ${x.candidates})`) : `— (از ${x.candidates})`; }),
      num(h.consolation ? stars(h.consolation.paid) : '—'), num(h.seed.slice(0, 10) + '…')])));
  }
  $('lotDraw').addEventListener('click', async () => {
    if (!confirm('رویداد فعلی همین حالا بسته می‌شود، قرعه‌کشی انجام و جایزه‌ها پرداخت می‌شود و رویداد جدید شروع می‌شود. ادامه می‌دهید؟')) return;
    const r = await guard(() => api('/api/admin/lottery/draw-now', { confirm: true })); if (r) { toast(`قرعه‌کشی انجام شد (${r.notifications} پیام)`, 'good'); loadLot(); }
  });

  // ───────── activity & log ─────────
  Object.entries(KIND).forEach(([k, v]) => { const o = el('option', '', v); o.value = k; $('actKind').append(o); });
  async function loadAct() {
    const r = await guard(() => api('/api/admin/activity?kind=' + encodeURIComponent($('actKind').value))); if (!r) return;
    $('actTable').replaceChildren(table(['زمان', 'کاربر', 'نوع', 'مقدار ⭐', 'توضیح', ''], r.items.map((a) => [when(a.created_at), btn(userLabel({ id: a.user_id, first_name: a.first_name, username: a.username }), '', async () => openUser(a.user_id)), KIND[a.kind] || a.kind, signed(a.amount), a.ref || '—', btn('🗑', 'bad', async () => { if (await guard(() => api(`/api/admin/activity/${a.id}/hide`, {}))) loadAct(); })])));
  }
  $('copyTadsHook').addEventListener('click', async () => {
    const inp = $('setTadsHook'); if (!inp.value) return;
    try { await navigator.clipboard.writeText(inp.value); toast('کپی شد', 'good'); return; } catch { /* fall back below */ }
    try { inp.readOnly = false; inp.focus(); inp.select(); inp.setSelectionRange(0, inp.value.length); const ok = document.execCommand('copy'); inp.readOnly = true; toast(ok ? 'کپی شد' : 'کپی نشد؛ متن را دستی انتخاب کنید', ok ? 'good' : 'bad'); } catch { inp.readOnly = true; toast('کپی نشد', 'bad'); }
  });
  $('actKind').addEventListener('change', loadAct);
  $('actClear').addEventListener('click', async () => {
    const k = $('actKind').value;
    if (!confirm((k ? 'همه‌ی ردیف‌های این نوع' : 'همه‌ی ردیف‌های فعالیت') + ' از این نمایش پاک شوند؟\n(فقط از لیست مخفی می‌شود؛ موجودی و تراکنش‌های مالی کاربران دست‌نخورده می‌ماند.)')) return;
    const r = await guard(() => api('/api/admin/activity/all/hide', { kind: k })); if (r) { toast(`${r.removed} مورد پاک شد`, 'good'); loadAct(); }
  });
  async function loadLog() {
    const r = await guard(() => api('/api/admin/log')); if (!r) return;
    $('logTable').replaceChildren(table(['زمان', 'عملیات', 'هدف', 'جزئیات', ''], r.items.map((l) => [when(l.at), l.action, num(l.target || '—'), l.detail || '—', btn('🗑', 'bad', async () => { if (await guard(() => api(`/api/admin/log/${l.id}/delete`, {}))) loadLog(); })])));
  }
  $('logClear').addEventListener('click', async () => {
    if (!confirm('همه‌ی گزارش‌های مدیریت برای همیشه پاک شوند؟')) return;
    const r = await guard(() => api('/api/admin/log/all/delete', {})); if (r) { toast(`${r.removed} مورد پاک شد`, 'good'); loadLog(); }
  });

  // ───────── start ─────────
  if (token) enter();
  setInterval(() => { if (!document.hidden && !$('app').classList.contains('hidden') && current === 'dash') loadDash(); }, 60000);
})();
