'use strict';
/**
 * CAReM backend — zero dependencies (Node >= 22.13: node:http, node:sqlite, fetch).
 * All money logic, limits, timers, referral and wheel results live HERE (server time),
 * never in the browser.
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const backup = require('./backup');

// ───────────────────────── config ─────────────────────────
function loadDotEnv() {
  const f = path.join(__dirname, '.env');
  if (!fs.existsSync(f)) return;
  for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || line.trim().startsWith('#')) continue;
    if (process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
loadDotEnv();
const env = process.env;
const num = (v, d) => (v !== undefined && v !== '' && !Number.isNaN(+v) ? +v : d);

const cfg = {
  port: num(env.PORT, 3000),
  botToken: env.BOT_TOKEN || '',
  botUsername: (env.BOT_USERNAME || '').replace(/^@/, ''),
  webappUrl: env.WEBAPP_URL || '',
  devMode: env.DEV_MODE === '1',
  testMode: env.NODE_ENV === 'test',
  adminToken: env.ADMIN_TOKEN || '',
  adminIps: (env.ADMIN_IPS || '').split(',').map((x) => x.trim()).filter(Boolean), // optional allow-list for the admin API
  adminIds: (env.ADMIN_IDS || '').split(',').map((s) => s.trim()).filter(Boolean).map(Number),
  dbPath: env.DB_PATH || path.join(__dirname, 'data', 'karem.db'),
  tgApi: env.TG_API_BASE || 'https://api.telegram.org',
  trustProxy: env.TRUST_PROXY === '1',
  botPolling: env.BOT_POLLING !== '0',
  maxAccountsPerDevice: num(env.MAX_ACCOUNTS_PER_DEVICE, 1),
  maxAccountsPerIp: num(env.MAX_ACCOUNTS_PER_IP, 5),
  initDataMaxAgeSec: num(env.INITDATA_MAX_AGE_SEC, 86400),
  postbackSecret: env.ADS_POSTBACK_SECRET || '',
  fpIpRule: env.FP_IP_RULE !== '0', // same hardware fingerprint + same IP counts as the same device
};

if (!cfg.devMode && !cfg.botToken) {
  console.error('FATAL: BOT_TOKEN is required (or set DEV_MODE=1 for local testing only).');
  process.exit(1);
}

const H = 3600 * 1000;
const RULES = {
  waitSec: num(env.WAIT_SEC, 10), // minimum time between "Play" and "Claim"
  captchaReward: 20, // paid for a correct captcha that was actually required
  spinWaitSec: num(env.SPIN_WAIT_SEC, 5),
  perTaskLimit: num(env.TASK_LIMIT, 10), // ads per window
  hideDoneH: num(env.HIDE_DONE_H, 24), // completed subscribe tasks / partner apps disappear from the user's list after this many hours (0 = never)
  windowMs: num(env.TASK_WINDOW_H, 8) * H, // rest period after an ad task hits its limit (global default)
  dailyMs: 24 * H,
  dailyReward: 100, // all amounts are integers in milli-stars (1 ⭐ = 1000)
  minWithdraw: 25000,
  spinEarn: 15000,
  refBonus: 200,
  refAdsNeeded: 5, // tasks (ads + channels + partner apps, all weighted equally) a friend must finish before the inviter is paid
  refMinAds: 1, // …of which at least this many must be ads (0 = no condition)
  refPct: 10,
  captchaEvery: num(env.CAPTCHA_EVERY, 5),
  sessionMaxAgeMs: 30 * 60 * 1000,
  leaguePrizes: [25000, 12500, 7500],
  subRecheckSec: num(env.SUB_RECHECK_SEC, 1800), // how often a finished subscribe task is re-verified
  maxPendingWithdrawals: 2,
};
// Wheel slices: { t: 'stars' | 'coins' | 'none', a: amount (milli-stars for stars, whole coins for coins), w: weight }.
// First-run defaults live here; after that the live wheel is stored in the DB and managed from the admin panel (🎡 tab).
const WHEEL_DEFAULT = [
  { t: 'none', a: 0, w: 10 }, { t: 'stars', a: 500, w: 10 }, { t: 'coins', a: 5, w: 10 }, { t: 'stars', a: 1500, w: 10 }, { t: 'stars', a: 250, w: 10 },
  { t: 'none', a: 0, w: 10 }, { t: 'stars', a: 5000, w: 7 }, { t: 'stars', a: 250, w: 10 }, { t: 'none', a: 0, w: 10 }, { t: 'coins', a: 20, w: 5 },
];
const WHEEL = JSON.parse(JSON.stringify((() => { // optional first-run override: WHEEL="0,500,1500,..." (milli-stars per slice, 0 = nothing)
  const w = (env.WHEEL || '').split(',').filter((x) => x.trim() !== '').map(Number);
  return w.length >= 4 && w.length <= 16 && w.every((x) => Number.isSafeInteger(x) && x >= 0) ? w.map((a) => ({ t: a > 0 ? 'stars' : 'none', a, w: 1 })) : WHEEL_DEFAULT;
})())); // mutable, loaded from DB below
function sanitizeWheel(list) {
  if (!Array.isArray(list) || list.length < 4 || list.length > 16) fail(400, 'BAD_AMOUNT');
  const out = list.map((x) => {
    if (!x || !['stars', 'coins', 'none'].includes(x.t)) fail(400, 'BAD_AMOUNT');
    const a = x.t === 'none' ? 0 : x.a;
    if (!Number.isSafeInteger(a) || a < 0 || (x.t !== 'none' && a < 1) || a > (x.t === 'coins' ? 100000 : 1e8)) fail(400, 'BAD_AMOUNT');
    if (!Number.isSafeInteger(x.w) || x.w < 0 || x.w > 1000) fail(400, 'BAD_AMOUNT');
    return { t: x.t, a, w: x.w };
  });
  if (!out.some((x) => x.w > 0)) fail(400, 'BAD_AMOUNT');
  return out;
}
function rollWheel() {
  const total = WHEEL.reduce((a, x) => a + x.w, 0); let r = crypto.randomInt(total);
  for (let i = 0; i < WHEEL.length; i++) { if (r < WHEEL[i].w) return i; r -= WHEEL[i].w; }
  return WHEEL.length - 1;
}

const httpsOrEmpty = (u) => (u && /^https:\/\//i.test(u) ? u : '');
// First-run defaults (from .env). After the first start the live configuration is stored in the database
// and is managed from the admin panel (📢 tab) — editing .env afterwards does not change existing tasks.
const TASK_DEFAULTS = {
  ad1: { type: 'ad', reward: 70, click: true, url: httpsOrEmpty(env.AD1_URL), postback: env.AD1_POSTBACK === '1' },
  ad2: { type: 'ad', reward: 1, rewardType: 'coins', url: httpsOrEmpty(env.AD2_URL), postback: env.AD2_POSTBACK === '1' }, // Ad #2 pays 1 in-game coin (🪙) instead of ⭐
  ad3: { type: 'ad', reward: 30, url: httpsOrEmpty(env.AD3_URL), postback: env.AD3_POSTBACK === '1' },
  sub1: { type: 'sub', reward: 75, url: httpsOrEmpty(env.SUB1_URL), channel: env.SUB1_CHANNEL || '' },
  sub2: { type: 'sub', reward: 8, rewardType: 'coins', url: httpsOrEmpty(env.SUB2_URL), channel: env.SUB2_CHANNEL || '' },
};
const TASKS = {}; // key -> { type, reward, url, channel, click, postback, enabled }  (mutable, loaded from DB)
// the wheel has exactly ONE ad: shown after the spin, before the prize is paid
// TADS sponsored widget (managed from the admin panel): id = widget id, coins = 🪙 per verified click, secret = random part of the webhook URL
/** withdrawal methods: each can be switched on/off by the admin; crypto is paid manually (USDT) at a fixed ⭐→USD rate */
const PAYOUT = { on: { gift: true, balance: true, crypto: false }, rate: 0.01, minUsd: 3 };
const CRYPTO_NETS = { TRC20: /^T[1-9A-HJ-NP-Za-km-z]{33}$/, TON: /^(EQ|UQ|kQ|0Q)[A-Za-z0-9_-]{46}$/ };
const cryptoUsd = (amountM) => Math.floor((amountM / 1000) * PAYOUT.rate * 100) / 100;
/** Adsgram rewarded video (managed from the admin panel). Reward is paid by the server after a one-time token + minimum watch time. */
const ADSG = { on: false, id: '', rtype: 'coins', reward: 1, cooldownSec: 180, daily: 10, minWatchSec: 5, debug: false };
const GIGA = { on: false, id: '', rtype: 'coins', reward: 1, cooldownSec: 180, daily: 10, minWatchSec: 5 }; // GigaPub rewarded ads (same token + minimum watch time scheme as Adsgram)
const TADS = { id: '', coins: 1, cooldownSec: 300, daily: 5, secret: '', debug: true, test: false };
const sanitizeFaq = (a) => (Array.isArray(a) ? a : []).slice(0, 30).map((x) => ({ q: String((x && x.q) || '').trim().slice(0, 200), a: String((x && x.a) || '').trim().slice(0, 1200) })).filter((x) => x.q && x.a);
/** bot reminders (each type switchable by the admin) and the daily-reward streak */
const NOTIF = { on: true, daily: true, risk: true, adRest: true, newSub: true, maxPerDay: 3 };
const STREAK = { on: true, bonuses: [0, 10, 20, 30, 40, 50, 70], marks: [1, 3, 5, 7] }; // bonus (milli-stars) for streak day 1..N (the last value repeats), and which days get a marker on the progress path
const streakBonus = (day) => (STREAK.on && day >= 1 ? STREAK.bonuses[Math.min(day, STREAK.bonuses.length) - 1] || 0 : 0);
const cleanMarks = (m, n) => [...new Set((Array.isArray(m) ? m : []).map(Number).filter((x) => Number.isSafeInteger(x) && x >= 1 && x <= n))].sort((a, b) => a - b).slice(0, 8);
const NSTAT = { daily: 0, risk: 0, adRest: 0, newSub: 0, blocked: 0 };
const ANN_CHAN_LANGS = ['fa+en', 'fa', 'en', 'ar', 'ru'];
const SETTINGS = { spinAdUrl: httpsOrEmpty(env.SPIN_CLAIM_AD_URL) || httpsOrEmpty(env.SPIN_AD_URL), payUrlStars: '{profile}', payUrlGift: '{profile}', orderUrl: '', orderIntro: '', orderPrices: '', orderUnit: 0, orderMin: 100, orderHideDays: 7, annChannel: '', annChannelOn: false, annChannelLang: 'fa+en', annLeagueOn: false, annLotteryOn: false, annWdOn: false, annWdHour: 21, annWdMin: 1, annWdDay: '', annQuietFrom: 0, annQuietTo: 8, annCap: 5, annSilent: true, supportUrl: '', payEtaH: 48, faq: [] }; // overridden by DB
const ANN = { popup: null, banner: null }; // in-app announcements: one popup slot + one banner slot (JSON in settings)
const EARN_KINDS = ['ad', 'sub', 'daily', 'ref_bonus', 'ref_commission', 'captcha', 'partner'];
const COMMISSION_KINDS = ['ad', 'sub', 'daily'];

// ───────────────────────── database ─────────────────────────
fs.mkdirSync(path.dirname(cfg.dbPath), { recursive: true });
const db = new DatabaseSync(cfg.dbPath);
// Telegram backup (keeps data alive on hosts with a wiped disk, e.g. Render free). Restore itself runs in start.js.
const restoredInfo = globalThis.__KAREM_RESTORED || { status: 'disabled' };
const backupSvc = backup.createService({
  db, dbPath: cfg.dbPath, token: cfg.botToken, chat: env.BACKUP_CHAT_ID || '', passphrase: env.BACKUP_PASSPHRASE || '', api: cfg.tgApi,
  minGapSec: num(env.BACKUP_MIN_GAP_SEC, 60), everySec: num(env.BACKUP_EVERY_SEC, 300),
  restored: restoredInfo, initialMessageId: restoredInfo.messageId, log: (...a) => console.log(new Date().toISOString(), ...a),
});
db.exec(`
PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, username TEXT, first_name TEXT, lang TEXT,
  balance INTEGER NOT NULL DEFAULT 0 CHECK(balance>=0),
  earned_total INTEGER NOT NULL DEFAULT 0, spin_mark INTEGER NOT NULL DEFAULT 0,
  referrer_id INTEGER, ref_ads INTEGER NOT NULL DEFAULT 0, ref_tasks INTEGER NOT NULL DEFAULT 0, ref_rewarded INTEGER NOT NULL DEFAULT 0,
  claims_since_captcha INTEGER NOT NULL DEFAULT 0,
  captcha_hash TEXT, captcha_exp INTEGER NOT NULL DEFAULT 0, captcha_tries INTEGER NOT NULL DEFAULT 0,
  daily_next_at INTEGER NOT NULL DEFAULT 0,
  banned INTEGER NOT NULL DEFAULT 0, flagged INTEGER NOT NULL DEFAULT 0,
  device_hash TEXT, ip TEXT, created_at INTEGER NOT NULL, last_seen INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS users_ref ON users(referrer_id);
CREATE INDEX IF NOT EXISTS users_ip ON users(ip, created_at);
CREATE TABLE IF NOT EXISTS pending_refs(user_id INTEGER PRIMARY KEY, referrer_id INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS task_limits(
  user_id INTEGER NOT NULL, task TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0,
  reset_at INTEGER NOT NULL DEFAULT 0, last_claim_at INTEGER NOT NULL DEFAULT 0, done INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(user_id, task));
CREATE TABLE IF NOT EXISTS sessions(
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, task TEXT NOT NULL, started_at INTEGER NOT NULL,
  confirmed INTEGER NOT NULL DEFAULT 0, used INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id, task);
CREATE TABLE IF NOT EXISTS ledger(
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, kind TEXT NOT NULL,
  amount INTEGER NOT NULL, ref TEXT, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS ledger_user ON ledger(user_id);
CREATE INDEX IF NOT EXISTS ledger_week ON ledger(created_at, kind);
CREATE TABLE IF NOT EXISTS withdrawals(
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, amount INTEGER NOT NULL,
  type TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', note TEXT,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS wd_user ON withdrawals(user_id);
CREATE TABLE IF NOT EXISTS ad_orders(
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, kind TEXT NOT NULL, link TEXT NOT NULL, qty INTEGER NOT NULL,
  price REAL NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'new', admin_note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS ado_user ON ad_orders(user_id);
CREATE TABLE IF NOT EXISTS ann_seen(user_id INTEGER NOT NULL, slot TEXT NOT NULL, ver INTEGER NOT NULL, seen_at INTEGER NOT NULL, closed_at INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user_id,slot,ver));
CREATE TABLE IF NOT EXISTS chan_queue(id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, text TEXT NOT NULL, created_at INTEGER NOT NULL, btn TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS chan_log(sent_at INTEGER NOT NULL, kind TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS images(id TEXT PRIMARY KEY, mime TEXT NOT NULL, data BLOB NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS partner_apps(
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, descr TEXT NOT NULL DEFAULT '', url TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0, enabled INTEGER NOT NULL DEFAULT 1, clicks INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS tasks(key TEXT PRIMARY KEY, type TEXT NOT NULL, reward INTEGER NOT NULL, url TEXT NOT NULL DEFAULT '', channel TEXT NOT NULL DEFAULT '',
  click INTEGER NOT NULL DEFAULT 0, postback INTEGER NOT NULL DEFAULT 0, enabled INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS admin_log(id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, action TEXT NOT NULL, target TEXT, detail TEXT);
CREATE TABLE IF NOT EXISTS league_awards(week TEXT NOT NULL, rank INTEGER NOT NULL, user_id INTEGER NOT NULL, amount INTEGER NOT NULL, PRIMARY KEY(week, rank));
CREATE TABLE IF NOT EXISTS devices(device_hash TEXT NOT NULL, user_id INTEGER NOT NULL, first_seen INTEGER NOT NULL, PRIMARY KEY(device_hash, user_id));
CREATE TABLE IF NOT EXISTS spin_log(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, idx INTEGER NOT NULL, t TEXT NOT NULL, a INTEGER NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS adsgram_log(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, token TEXT NOT NULL UNIQUE, started_at INTEGER NOT NULL, claimed_at INTEGER);
CREATE INDEX IF NOT EXISTS adsgram_user ON adsgram_log(user_id, claimed_at);
CREATE TABLE IF NOT EXISTS giga_log(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, token TEXT NOT NULL UNIQUE, started_at INTEGER NOT NULL, claimed_at INTEGER);
CREATE INDEX IF NOT EXISTS giga_user ON giga_log(user_id, claimed_at);
CREATE TABLE IF NOT EXISTS tads_log(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS tads_log_user ON tads_log(user_id, at);
CREATE TABLE IF NOT EXISTS coin_ledger(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, kind TEXT NOT NULL, amount INTEGER NOT NULL, ref TEXT, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS coin_ledger_user ON coin_ledger(user_id);
CREATE TABLE IF NOT EXISTS lottery_events(id INTEGER PRIMARY KEY AUTOINCREMENT, start_at INTEGER NOT NULL, end_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'active',
  seed TEXT NOT NULL, seed_hash TEXT NOT NULL, result TEXT, drawn_at INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS lottery_pieces(event_id INTEGER NOT NULL, user_id INTEGER NOT NULL, tier TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(event_id, user_id, tier));
CREATE TABLE IF NOT EXISTS lottery_boxes(id INTEGER PRIMARY KEY AUTOINCREMENT, event_id INTEGER NOT NULL, user_id INTEGER NOT NULL, tier TEXT NOT NULL, cost INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS lottery_boxes_user ON lottery_boxes(user_id, created_at);
CREATE TABLE IF NOT EXISTS lottery_results(event_id INTEGER NOT NULL, user_id INTEGER NOT NULL, tier TEXT NOT NULL, kind TEXT NOT NULL, amount INTEGER NOT NULL, PRIMARY KEY(event_id, user_id, tier, kind));
`);

function addColumn(table, col, def) { try { db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`); } catch { /* already exists */ } }
addColumn('users', 'streak', 'INTEGER NOT NULL DEFAULT 0');
addColumn('users', 'notif_off', 'INTEGER NOT NULL DEFAULT 0');
addColumn('users', 'n_daily', 'INTEGER NOT NULL DEFAULT 0');
addColumn('users', 'n_risk', 'INTEGER NOT NULL DEFAULT 0');
addColumn('users', 'notif_day', 'INTEGER NOT NULL DEFAULT 0');
addColumn('users', 'notif_n', 'INTEGER NOT NULL DEFAULT 0');
addColumn('task_limits', 'n_reset', 'INTEGER NOT NULL DEFAULT 0');
addColumn('devices', 'fp_hash', "TEXT NOT NULL DEFAULT ''");
addColumn('devices', 'ip', "TEXT NOT NULL DEFAULT ''");
addColumn('users', 'debt', 'INTEGER NOT NULL DEFAULT 0');
addColumn('users', 'coins', 'INTEGER NOT NULL DEFAULT 0 CHECK(coins>=0)');
addColumn('tasks', 'reward_type', "TEXT NOT NULL DEFAULT 'stars'");
addColumn('ledger', 'hidden', 'INTEGER NOT NULL DEFAULT 0'); // admin "clear" only hides a row from the Activity view; balances/audit trail stay intact
addColumn('tasks', 'max_count', 'INTEGER NOT NULL DEFAULT 0');
addColumn('tasks', 'window_h', 'INTEGER NOT NULL DEFAULT 0');
addColumn('tasks', 'order_target', 'INTEGER NOT NULL DEFAULT 0');
addColumn('tasks', 'order_price', 'INTEGER NOT NULL DEFAULT 0');
addColumn('tasks', 'order_paid', 'INTEGER NOT NULL DEFAULT 0');
addColumn('tasks', 'order_owner', "TEXT NOT NULL DEFAULT ''");
addColumn('tasks', 'order_token', "TEXT NOT NULL DEFAULT ''");
addColumn('tasks', 'order_stay', 'INTEGER NOT NULL DEFAULT 0'); // minimum HOURS members must stay (was days before the hours update)
if (!db.prepare("SELECT 1 FROM settings WHERE key='stayHours'").get()) { // one-time: convert old day values to hours
  db.prepare('UPDATE tasks SET order_stay=order_stay*24 WHERE order_stay>0').run();
  db.prepare("INSERT INTO settings(key,value) VALUES('stayHours','1')").run();
}
addColumn('tasks', 'order_done_at', 'INTEGER NOT NULL DEFAULT 0');
addColumn('tasks', 'order_final', 'INTEGER NOT NULL DEFAULT 0');
addColumn('partner_apps', 'reward', 'INTEGER NOT NULL DEFAULT 0');
addColumn('partner_apps', 'reward_type', "TEXT NOT NULL DEFAULT 'stars'");
addColumn('users', 'ref_tasks', 'INTEGER NOT NULL DEFAULT 0');
db.exec('UPDATE users SET ref_tasks=ref_ads WHERE ref_tasks=0 AND ref_ads>0');
addColumn('ad_orders', 'contact', "TEXT NOT NULL DEFAULT ''");
addColumn('ad_orders', 'txid', "TEXT NOT NULL DEFAULT ''");
addColumn('ad_orders', 'task_key', "TEXT NOT NULL DEFAULT ''");
addColumn('tasks', 'owner_tg', 'INTEGER NOT NULL DEFAULT 0'); // Telegram id of the channel owner (sees the order inside the mini app)
addColumn('tasks', 'title', "TEXT NOT NULL DEFAULT ''");
addColumn('tasks', 'descr', "TEXT NOT NULL DEFAULT ''");
addColumn('partner_apps', 'min_sec', 'INTEGER NOT NULL DEFAULT 30');
addColumn('partner_apps', 'verify', "TEXT NOT NULL DEFAULT 'time'");
addColumn('partner_apps', 'secret', "TEXT NOT NULL DEFAULT ''");
db.exec('CREATE TABLE IF NOT EXISTS partner_claims(user_id INTEGER NOT NULL, partner_id INTEGER NOT NULL, clicked_at INTEGER NOT NULL, claimed_at INTEGER NOT NULL DEFAULT 0, visit_secs INTEGER NOT NULL DEFAULT 0, visited_at INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user_id, partner_id))');
addColumn('partner_claims', 'visit_secs', 'INTEGER NOT NULL DEFAULT 0'); // tables created by an earlier version lack these
addColumn('partner_claims', 'visited_at', 'INTEGER NOT NULL DEFAULT 0');
addColumn('task_limits', 'paid', 'INTEGER NOT NULL DEFAULT 0');
addColumn('task_limits', 'paid_coins', 'INTEGER NOT NULL DEFAULT 0');
addColumn('sessions', 'ptype', "TEXT NOT NULL DEFAULT 'stars'");
addColumn('withdrawals', 'gift_id', "TEXT NOT NULL DEFAULT ''");
addColumn('withdrawals', 'gift_name', "TEXT NOT NULL DEFAULT ''");
addColumn('withdrawals', 'crypto_net', "TEXT NOT NULL DEFAULT ''");
addColumn('withdrawals', 'crypto_addr', "TEXT NOT NULL DEFAULT ''");
addColumn('withdrawals', 'crypto_usd', "TEXT NOT NULL DEFAULT ''");
addColumn('lottery_boxes', 'opened', 'INTEGER NOT NULL DEFAULT 1');
addColumn('task_limits', 'last_check', 'INTEGER NOT NULL DEFAULT 0');
addColumn('sessions', 'clicked', 'INTEGER NOT NULL DEFAULT 0');
addColumn('sessions', 'prize', 'INTEGER NOT NULL DEFAULT 0');
addColumn('sessions', 'idx', 'INTEGER NOT NULL DEFAULT 0');
db.exec('CREATE INDEX IF NOT EXISTS devices_fp ON devices(fp_hash, ip)');

const _q = new Map();
const q = (sql) => { let s = _q.get(sql); if (!s) { s = db.prepare(sql); _q.set(sql, s); } return s; };
function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { try { db.exec('ROLLBACK'); } catch { /* ignore */ } throw e; }
}

// ───────────────────────── helpers ─────────────────────────
class ApiError extends Error {
  constructor(status, code, extra) { super(code); this.status = status; this.code = code; this.extra = extra || {}; }
}
const fail = (status, code, extra) => { throw new ApiError(status, code, extra); };
const now = () => Date.now();
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString(), ...a);
const safeEq = (a, b) => {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const ri = (a, b) => a + crypto.randomInt(b - a + 1);

// ───────────────────────── Telegram ─────────────────────────
function verifyInitData(initData) {
  if (!cfg.botToken || typeof initData !== 'string' || initData.length > 4096) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) return null;
  params.delete('hash');
  const dcs = [...params.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(cfg.botToken).digest();
  const calc = crypto.createHmac('sha256', secret).update(dcs).digest('hex');
  if (!safeEq(calc, hash)) return null;
  const authDate = +params.get('auth_date');
  if (!authDate || Date.now() / 1000 - authDate > cfg.initDataMaxAgeSec) return null;
  try {
    const user = JSON.parse(params.get('user') || 'null');
    if (!user || !Number.isSafeInteger(user.id) || user.is_bot) return null;
    return { user, startParam: params.get('start_param') || '' };
  } catch { return null; }
}

async function tg(method, body) {
  const res = await fetch(`${cfg.tgApi}/bot${cfg.botToken}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body || {}), signal: AbortSignal.timeout(40000),
  });
  return res.json();
}
async function notify(userId, text) {
  if (!cfg.botToken) return;
  try { await tg('sendMessage', { chat_id: userId, text }); } catch (e) { log('notify failed', userId, e.message); }
}
async function isMember(channel, userId) {
  if (!channel) { if (cfg.devMode) return true; fail(503, 'NOT_CONFIGURED'); }
  let r;
  try { r = await tg('getChatMember', { chat_id: channel, user_id: userId }); }
  catch { fail(502, 'TG_ERROR'); }
  if (!r.ok) { log('getChatMember error', r.description); fail(502, 'TG_ERROR'); }
  const s = r.result.status;
  return ['creator', 'administrator', 'member'].includes(s) || (s === 'restricted' && r.result.is_member === true);
}

// ───────────────────────── users / auth ─────────────────────────
const getUser = (id) => q('SELECT * FROM users WHERE id=?').get(id);

// ───────────────────────── task / settings storage (managed from the admin panel) ─────────────────────────
function loadTasks() {
  if (!q('SELECT COUNT(*) c FROM tasks').get().c) {
    let i = 0;
    for (const [key, d] of Object.entries(TASK_DEFAULTS)) {
      q('INSERT INTO tasks(key,type,reward,url,channel,click,postback,enabled,sort,updated_at,reward_type) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
        .run(key, d.type, d.reward, d.url || '', d.channel || '', d.click ? 1 : 0, d.postback ? 1 : 0, 1, i++, now(), d.rewardType || 'stars');
    }
  }
  for (const k of Object.keys(TASKS)) delete TASKS[k];
  for (const r of q('SELECT * FROM tasks ORDER BY type, sort, key').all()) {
    TASKS[r.key] = { type: r.type, reward: r.reward, rewardType: r.reward_type === 'coins' ? 'coins' : 'stars', url: r.url, channel: r.channel, click: !!r.click, postback: !!r.postback, enabled: !!r.enabled, maxCount: r.max_count || 0, windowH: r.window_h || 0, orderTarget: r.order_target || 0, orderPrice: r.order_price || 0, orderPaid: r.order_paid || 0, orderOwner: r.order_owner || '', orderToken: r.order_token || '', orderStay: r.order_stay || 0, orderDoneAt: r.order_done_at || 0, orderFinal: !!r.order_final, title: r.title || '', descr: r.descr || '', ownerTg: r.owner_tg || 0 };
  }
  const st = Object.fromEntries(q('SELECT key, value FROM settings').all().map((r) => [r.key, r.value]));
  if (st.spinAdUrl !== undefined) SETTINGS.spinAdUrl = st.spinAdUrl;
  for (const k of ['on', 'daily', 'risk', 'adRest', 'newSub']) if (st['notif_' + k] !== undefined) NOTIF[k] = st['notif_' + k] === '1';
  if (st.notif_max !== undefined && Number.isSafeInteger(+st.notif_max) && +st.notif_max >= 1) NOTIF.maxPerDay = +st.notif_max;
  if (st.streakOn !== undefined) STREAK.on = st.streakOn === '1';
  if (st.streakBonuses) { try { const b = JSON.parse(st.streakBonuses); if (Array.isArray(b) && b.length >= 2 && b.length <= 30 && b.every((x) => Number.isSafeInteger(x) && x >= 0 && x <= 1e5)) STREAK.bonuses = b; } catch { /* keep */ } }
  if (st.streakMarks) { try { STREAK.marks = cleanMarks(JSON.parse(st.streakMarks), STREAK.bonuses.length); } catch { /* keep */ } }
  if (st.orderUrl !== undefined && /^https:\/\/t\.me\//i.test(st.orderUrl)) SETTINGS.orderUrl = st.orderUrl;
  if (st.orderIntro !== undefined) SETTINGS.orderIntro = String(st.orderIntro).slice(0, 600);
  if (st.orderPrices !== undefined) SETTINGS.orderPrices = String(st.orderPrices).slice(0, 1200);
  if (st.orderUnit !== undefined && Number.isFinite(+st.orderUnit) && +st.orderUnit >= 0) SETTINGS.orderUnit = +st.orderUnit;
  if (st.orderMin !== undefined && Number.isSafeInteger(+st.orderMin) && +st.orderMin >= 1) SETTINGS.orderMin = +st.orderMin;
  if (st.supportUrl !== undefined && /^https:\/\/t\.me\//i.test(st.supportUrl)) SETTINGS.supportUrl = st.supportUrl;
  if (st.payEtaH !== undefined && Number.isSafeInteger(+st.payEtaH) && +st.payEtaH >= 0) SETTINGS.payEtaH = +st.payEtaH;
  if (st.faq) { try { SETTINGS.faq = sanitizeFaq(JSON.parse(st.faq)); } catch { /* keep */ } }
  if (st.payUrlStars) SETTINGS.payUrlStars = st.payUrlStars;
  if (st.payUrlGift) SETTINGS.payUrlGift = st.payUrlGift;
  if (st.subRecheckMin !== undefined && Number.isSafeInteger(+st.subRecheckMin) && +st.subRecheckMin >= 5 && +st.subRecheckMin <= 1440) RULES.subRecheckSec = +st.subRecheckMin * 60;
  if (st.perTaskLimit !== undefined && Number.isSafeInteger(+st.perTaskLimit) && +st.perTaskLimit > 0) RULES.perTaskLimit = +st.perTaskLimit;
  if (st.windowH !== undefined && Number.isSafeInteger(+st.windowH) && +st.windowH > 0) RULES.windowMs = +st.windowH * H;
  if (st.orderHideDays !== undefined && Number.isSafeInteger(+st.orderHideDays) && +st.orderHideDays >= 0 && +st.orderHideDays <= 365) SETTINGS.orderHideDays = +st.orderHideDays;
  if (st.refAdsNeeded !== undefined && Number.isSafeInteger(+st.refAdsNeeded) && +st.refAdsNeeded >= 1 && +st.refAdsNeeded <= 1000) RULES.refAdsNeeded = +st.refAdsNeeded;
  if (st.refMinAds !== undefined && Number.isSafeInteger(+st.refMinAds) && +st.refMinAds >= 0 && +st.refMinAds <= 1000) RULES.refMinAds = +st.refMinAds;
  if (st.refBonus !== undefined && Number.isSafeInteger(+st.refBonus) && +st.refBonus >= 0 && +st.refBonus <= 1e7) RULES.refBonus = +st.refBonus;
  if (st.refPct !== undefined && Number.isSafeInteger(+st.refPct) && +st.refPct >= 0 && +st.refPct <= 100) RULES.refPct = +st.refPct;
  for (const sl of ['popup', 'banner']) if (st['ann_' + sl]) { try { ANN[sl] = JSON.parse(st['ann_' + sl]); } catch { /* ignore */ } }
  if (st.annChannel !== undefined && (st.annChannel === '' || CHANNEL_RE.test(st.annChannel))) SETTINGS.annChannel = st.annChannel;
  for (const [k, lo, hi] of [['annWdHour', 0, 23], ['annWdMin', 0, 100000], ['annQuietFrom', 0, 23], ['annQuietTo', 0, 23], ['annCap', 0, 100]]) if (st[k] !== undefined && Number.isSafeInteger(+st[k]) && +st[k] >= lo && +st[k] <= hi) SETTINGS[k] = +st[k];
  for (const k of ['annLeagueOn', 'annLotteryOn', 'annWdOn', 'annSilent']) if (st[k] !== undefined) SETTINGS[k] = st[k] === '1' || st[k] === 'true';
  if (st.annWdDay) SETTINGS.annWdDay = st.annWdDay;
  if (st.annChannelLang !== undefined && ANN_CHAN_LANGS.includes(st.annChannelLang)) SETTINGS.annChannelLang = st.annChannelLang;
  if (st.annChannelOn !== undefined) SETTINGS.annChannelOn = st.annChannelOn === '1' || st.annChannelOn === 'true';
  if (st.hideDoneH !== undefined && Number.isSafeInteger(+st.hideDoneH) && +st.hideDoneH >= 0 && +st.hideDoneH <= 720) RULES.hideDoneH = +st.hideDoneH;
  if (st.spinEarn !== undefined && Number.isSafeInteger(+st.spinEarn) && +st.spinEarn >= 1) RULES.spinEarn = +st.spinEarn;
  if (st.adsgOn !== undefined) ADSG.on = st.adsgOn === '1';
  if (/^[\w-]{1,32}$/.test(st.adsgId || '')) ADSG.id = st.adsgId;
  if (st.adsgType === 'coins' || st.adsgType === 'stars') ADSG.rtype = st.adsgType;
  for (const [k, f] of [['adsgReward', 'reward'], ['adsgCooldown', 'cooldownSec'], ['adsgDaily', 'daily'], ['adsgMinWatch', 'minWatchSec']]) if (st[k] !== undefined && Number.isSafeInteger(+st[k]) && +st[k] >= 0) ADSG[f] = +st[k];
  if (st.adsgDebug !== undefined) ADSG.debug = st.adsgDebug === '1';
  if (st.gigaOn !== undefined) GIGA.on = st.gigaOn === '1';
  if (/^\d{1,12}$/.test(st.gigaId || '')) GIGA.id = st.gigaId;
  if (st.gigaType === 'coins' || st.gigaType === 'stars') GIGA.rtype = st.gigaType;
  for (const [k, f] of [['gigaReward', 'reward'], ['gigaCooldown', 'cooldownSec'], ['gigaDaily', 'daily'], ['gigaMinWatch', 'minWatchSec']]) if (st[k] !== undefined && Number.isSafeInteger(+st[k]) && +st[k] >= 0) GIGA[f] = +st[k];
  if (/^\d{1,12}$/.test(st.tadsId || '')) TADS.id = st.tadsId;
  if (st.tadsCoins !== undefined && Number.isSafeInteger(+st.tadsCoins) && +st.tadsCoins >= 0) TADS.coins = +st.tadsCoins;
  if (st.tadsCooldown !== undefined && Number.isSafeInteger(+st.tadsCooldown) && +st.tadsCooldown >= 0) TADS.cooldownSec = +st.tadsCooldown;
  if (st.tadsDaily !== undefined && Number.isSafeInteger(+st.tadsDaily) && +st.tadsDaily >= 0) TADS.daily = +st.tadsDaily;
  if (/^[a-f0-9]{32}$/.test(st.tadsSecret || '')) TADS.secret = st.tadsSecret;
  if (st.tadsDebug !== undefined) TADS.debug = st.tadsDebug === '1';
  if (st.tadsTest !== undefined) TADS.test = st.tadsTest === '1';
  for (const m of ['gift', 'balance', 'crypto']) if (st['pay_' + m] !== undefined) PAYOUT.on[m] = st['pay_' + m] === '1';
  if (st.cryptoRate !== undefined && +st.cryptoRate > 0 && +st.cryptoRate <= 1) PAYOUT.rate = +st.cryptoRate;
  if (st.cryptoMinUsd !== undefined && +st.cryptoMinUsd >= 0 && +st.cryptoMinUsd <= 10000) PAYOUT.minUsd = +st.cryptoMinUsd;
  if (st.wheel) { try { const w = sanitizeWheel(JSON.parse(st.wheel)); WHEEL.length = 0; WHEEL.push(...w); } catch { /* keep defaults */ } }
}
const saveSetting = (k, v) => q('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, String(v));
loadTasks();
// one-time: on an existing database Ad #2 starts paying 1 coin instead of ⭐ (changeable any time in the admin panel)
if (!q("SELECT 1 x FROM settings WHERE key='coinAdMigrated'").get()) {
  if (TASKS.ad2 && TASKS.ad2.type === 'ad' && TASKS.ad2.rewardType !== 'coins') {
    q("UPDATE tasks SET reward_type='coins', reward=1, updated_at=? WHERE key='ad2'").run(now());
    loadTasks();
  }
  saveSetting('coinAdMigrated', '1');
}
// one-time: the second subscribe task pays 8 🪙 (≈ the old 0.075 ⭐) — changeable any time in the admin panel
if (!q("SELECT 1 x FROM settings WHERE key='coinSubMigrated'").get()) {
  if (TASKS.sub2 && TASKS.sub2.type === 'sub' && TASKS.sub2.rewardType !== 'coins') {
    q("UPDATE tasks SET reward_type='coins', reward=8, updated_at=? WHERE key='sub2'").run(now());
    loadTasks();
  }
  saveSetting('coinSubMigrated', '1');
}

function ensureUser(tgu, startParam, ctx) {
  const t = now();
  let u = getUser(tgu.id);
  if (u && u.banned) fail(403, 'BANNED');

  // one device ↔ limited number of accounts. A device is recognised by
  //  (a) a random id that the client stores in 4 places (localStorage, cookie, IndexedDB, Telegram Device/SecureStorage), or
  //  (b) its hardware fingerprint + IP — so clearing the browser storage alone does NOT free the device.
  if (ctx.deviceHash || ctx.fpHash) {
    const useFp = cfg.fpIpRule && ctx.fpHash && ctx.ip ? 1 : 0;
    const others = q(`SELECT COUNT(DISTINCT user_id) c FROM devices WHERE user_id != ?
      AND ((? != '' AND device_hash = ?) OR (? = 1 AND fp_hash = ? AND ip = ?))`)
      .get(tgu.id, ctx.deviceHash || '', ctx.deviceHash || '', useFp, ctx.fpHash || '', ctx.ip || '').c;
    if (others >= cfg.maxAccountsPerDevice) fail(403, 'DEVICE_LIMIT');
  }

  if (!u) {
    let rid = null;
    const m = /^ref_(\d{1,15})$/.exec(startParam || '');
    if (m) rid = +m[1];
    else { const p = q('SELECT referrer_id FROM pending_refs WHERE user_id=?').get(tgu.id); if (p) rid = p.referrer_id; }
    const ipCount = ctx.ip ? q('SELECT COUNT(*) c FROM users WHERE ip=? AND created_at>?').get(ctx.ip, t - 24 * H).c : 0;
    const flagged = ipCount >= cfg.maxAccountsPerIp ? 1 : 0;
    let referrer = null;
    if (rid && rid !== tgu.id && !flagged) {
      const r = getUser(rid);
      if (r && !r.banned && !(ctx.deviceHash && r.device_hash === ctx.deviceHash)) referrer = rid;
    }
    q('INSERT INTO users(id,username,first_name,lang,referrer_id,flagged,device_hash,ip,created_at,last_seen) VALUES(?,?,?,?,?,?,?,?,?,?)')
      .run(tgu.id, tgu.username || null, (tgu.first_name || '').slice(0, 64), tgu.language_code || null, referrer, flagged, ctx.deviceHash || null, ctx.ip || null, t, t);
    q('DELETE FROM pending_refs WHERE user_id=?').run(tgu.id);
    u = getUser(tgu.id);
  } else if (t - u.last_seen > 60000 || u.username !== (tgu.username || null)) {
    q('UPDATE users SET username=?, first_name=?, last_seen=? WHERE id=?').run(tgu.username || null, (tgu.first_name || '').slice(0, 64), t, u.id);
  }
  if (ctx.deviceHash || ctx.fpHash) {
    q(`INSERT INTO devices(device_hash,user_id,first_seen,fp_hash,ip) VALUES(?,?,?,?,?)
       ON CONFLICT(device_hash,user_id) DO UPDATE SET fp_hash=excluded.fp_hash, ip=excluded.ip`)
      .run(ctx.deviceHash || '', u.id, t, ctx.fpHash || '', ctx.ip || '');
  }
  return u;
}

function authenticate(req, ctx) {
  const h = String(req.headers.authorization || '');
  if (h.startsWith('tma ')) {
    const v = verifyInitData(h.slice(4));
    if (!v) fail(401, 'UNAUTHORIZED');
    return ensureUser(v.user, v.startParam, ctx);
  }
  if (cfg.devMode && h.startsWith('dev ')) {
    const id = +h.slice(4);
    if (!Number.isSafeInteger(id) || id <= 0) fail(401, 'UNAUTHORIZED');
    return ensureUser({ id, first_name: 'Dev' + id }, '', ctx);
  }
  return fail(401, 'UNAUTHORIZED');
}

// ───────────────────────── money ─────────────────────────
function credit(uid, kind, amount, ref) {
  if (!Number.isInteger(amount) || amount <= 0) return;
  const earned = EARN_KINDS.includes(kind) ? amount : 0;
  const debt = q('SELECT debt FROM users WHERE id=?').get(uid).debt;
  const repay = Math.min(debt, amount); // an earlier subscribe-penalty that the balance could not cover is repaid first
  q('UPDATE users SET balance=balance+?, earned_total=earned_total+?, debt=debt-? WHERE id=?').run(amount - repay, earned, repay, uid);
  q('INSERT INTO ledger(user_id,kind,amount,ref,created_at) VALUES(?,?,?,?,?)').run(uid, kind, amount, ref || null, now());
  if (repay > 0) q('INSERT INTO ledger(user_id,kind,amount,ref,created_at) VALUES(?,?,?,?,?)').run(uid, 'debt_repay', -repay, ref || null, now());
}
/** take a reward back (user left the channel). Whatever the balance can't cover becomes debt. */
function penalize(uid, amount, ref) {
  const u = getUser(uid); const take = Math.min(u.balance, amount);
  q('UPDATE users SET balance=balance-?, debt=debt+?, earned_total=MAX(spin_mark, earned_total-?) WHERE id=?').run(take, amount - take, amount, uid);
  q('INSERT INTO ledger(user_id,kind,amount,ref,created_at) VALUES(?,?,?,?,?)').run(uid, 'sub_penalty', -amount, ref || null, now());
}
/** credit an earning + pay the referrer's % commission (only for activated referrals) */
function earn(user, kind, amount, ref) {
  credit(user.id, kind, amount, ref);
  if (COMMISSION_KINDS.includes(kind) && user.referrer_id && user.ref_rewarded) {
    const c = Math.floor((amount * RULES.refPct) / 100);
    if (c > 0) credit(user.referrer_id, 'ref_commission', c, String(user.id));
  }
}

// ───────────────────────── limits & sessions ─────────────────────────
function limitRow(uid, key, t) {
  const r = q('SELECT count,reset_at,last_claim_at,done FROM task_limits WHERE user_id=? AND task=?').get(uid, key)
    || { count: 0, reset_at: 0, last_claim_at: 0, done: 0 };
  if (r.reset_at > 0 && t >= r.reset_at) return { count: 0, reset_at: 0, last_claim_at: r.last_claim_at, done: r.done };
  return { ...r };
}
function saveLimit(uid, key, r) {
  q(`INSERT INTO task_limits(user_id,task,count,reset_at,last_claim_at,done) VALUES(?,?,?,?,?,?)
     ON CONFLICT(user_id,task) DO UPDATE SET count=excluded.count,reset_at=excluded.reset_at,last_claim_at=excluded.last_claim_at,done=excluded.done`)
    .run(uid, key, r.count, r.reset_at, r.last_claim_at, r.done);
}
const taskAvailable = (t) => t.enabled && (t.type === 'ad' ? !!t.url || cfg.devMode : (!!t.channel && !!cfg.botToken) || cfg.devMode);
function baseUrl(req) {
  try { if (cfg.webappUrl) return new URL(cfg.webappUrl).origin; } catch { /* fall through */ }
  const proto = cfg.trustProxy ? String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim() : 'http';
  return `${proto}://${req.headers.host}`;
}
const fillUrl = (url, sid, uid) => (url || '').replaceAll('{sid}', sid).replaceAll('{uid}', String(uid));

const limitOf = (def) => def.maxCount || RULES.perTaskLimit; // per-task override, else the global default
const windowOf = (def) => (def.windowH ? def.windowH * H : RULES.windowMs);
// if the admin lowered the limit (or the window) after a user already reached it, re-derive the reset time instead of locking the user forever
function normLimit(lim, def, t) {
  if (def.type !== 'ad' || lim.count < limitOf(def)) return lim;
  const ra = lim.last_claim_at ? lim.last_claim_at + windowOf(def) : (lim.reset_at || t);
  if (t >= ra) return { ...lim, count: 0, reset_at: 0 };
  return { ...lim, reset_at: ra };
}
function checkTaskOpen(uid, key, def, t) {
  if (!taskAvailable(def)) fail(503, 'NOT_CONFIGURED');
  const lim = normLimit(limitRow(uid, key, t), def, t);
  if (def.type === 'sub' && lim.done) fail(409, 'ALREADY_DONE');
  if (def.type === 'sub' && def.orderTarget > 0 && orderProgress(key, def) >= def.orderTarget) fail(409, 'TASK_FULL');
  if (def.type === 'ad' && lim.count >= limitOf(def)) fail(429, 'LIMIT', { resetAt: lim.reset_at });
  return lim;
}

// ───────────────────────── state snapshot ─────────────────────────
const weekStart = (ts) => { const d = new Date(ts); const day = (d.getUTCDay() + 6) % 7; return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day); };
const EARN_IN = [...EARN_KINDS, 'sub_penalty'].map((k) => `'${k}'`).join(','); // league score also loses penalties

function weeklyScore(uid, t) {
  const ws = weekStart(t);
  return q(`SELECT COALESCE(SUM(amount),0) s FROM ledger WHERE user_id=? AND created_at>=? AND kind IN (${EARN_IN})`).get(uid, ws).s;
}
function weeklyRank(uid, t) {
  const s = weeklyScore(uid, t);
  if (s <= 0) return { rank: null, score: 0 };
  const ws = weekStart(t);
  const above = q(`SELECT COUNT(*) c FROM (SELECT user_id, SUM(amount) s FROM ledger l WHERE created_at>=? AND kind IN (${EARN_IN})
                   AND NOT EXISTS(SELECT 1 FROM users u WHERE u.id=l.user_id AND u.banned=1) GROUP BY user_id HAVING s>?)`).get(ws, s).c;
  return { rank: above + 1, score: s };
}
const mask = (name) => { const n = Array.from(String(name || 'User')); return n.slice(0, 2).join('') + '•••'; };

function buildState(uid) {
  const u = getUser(uid); const t = now();
  const tasks = {};
  for (const [key, def] of Object.entries(TASKS)) {
    if (!def.enabled) continue; // disabled tasks are hidden from users
    const lim = normLimit(limitRow(uid, key, t), def, t);
    tasks[key] = {
      type: def.type, reward: def.reward, rewardType: def.rewardType || 'stars', click: !!def.click, available: taskAvailable(def),
      count: lim.count, max: def.type === 'ad' ? limitOf(def) : 1,
      resetAt: def.type === 'ad' ? lim.reset_at : 0, done: !!lim.done, stay: def.type === 'sub' ? def.orderStay || 0 : 0, url: def.type === 'sub' && lim.done ? def.url : '', hidden: def.type === 'sub' && !!lim.done && RULES.hideDoneH > 0 && lim.last_claim_at > 0 && t - lim.last_claim_at >= RULES.hideDoneH * H, title: def.title || '', desc: def.descr || '', img: def.type === 'sub' ? imgVer('task-' + key) : 0,
    };
  }
  const refs = q('SELECT COUNT(*) c, COALESCE(SUM(ref_rewarded),0) a FROM users WHERE referrer_id=?').get(uid);
  const { rank, score } = weeklyRank(uid, t);
  const wd = q("SELECT id,amount,type,status,created_at,gift_name,crypto_net,crypto_usd FROM withdrawals WHERE user_id=? ORDER BY (status='pending') DESC, id DESC LIMIT 50").all(uid);
  return {
    now: t,
    user: { id: u.id, name: u.first_name || u.username || String(u.id) },
    balance: u.balance,
    coins: u.coins,
    lottery: lotteryState(uid),
    adsg: ADSG.on && ADSG.id ? (() => {
      const t = now(); const r = q('SELECT COUNT(*) n, MAX(claimed_at) m FROM adsgram_log WHERE user_id=? AND claimed_at>?').get(uid, t - 24 * H);
      return { id: ADSG.id, rtype: ADSG.rtype, reward: ADSG.reward, daily: ADSG.daily, left: Math.max(0, ADSG.daily - r.n), nextAt: r.m ? r.m + ADSG.cooldownSec * 1000 : 0, debug: ADSG.debug };
    })() : null,
    giga: GIGA.on && GIGA.id ? (() => {
      const t = now(); const r = q('SELECT COUNT(*) n, MAX(claimed_at) m FROM giga_log WHERE user_id=? AND claimed_at>?').get(uid, t - 24 * H);
      return { id: GIGA.id, rtype: GIGA.rtype, reward: GIGA.reward, daily: GIGA.daily, left: Math.max(0, GIGA.daily - r.n), nextAt: r.m ? r.m + GIGA.cooldownSec * 1000 : 0, debug: ADSG.debug };
    })() : null,
    tads: TADS.id ? { id: TADS.id, coins: TADS.coins, daily: TADS.daily, debug: TADS.debug, test: TADS.test } : null,
    spin: { progress: Math.min(u.earned_total - u.spin_mark, RULES.spinEarn), need: RULES.spinEarn, ready: u.earned_total - u.spin_mark >= RULES.spinEarn,
      pending: (() => { const p = pendingPrize(uid); return p ? { prize: p.prize, coins: p.ptype === 'coins' } : null; })() },
    daily: (() => {
      const sn = u.daily_next_at > 0 && t <= u.daily_next_at + RULES.dailyMs ? u.streak : 0;
      return { nextAt: u.daily_next_at, reward: RULES.dailyReward, streak: sn, bonus: streakBonus(sn + 1), streakOn: STREAK.on, days: STREAK.bonuses, marks: cleanMarks(STREAK.marks, STREAK.bonuses.length) };
    })(),
    notifOff: !!u.notif_off,
    tasks,
    refs: {
      count: refs.c, active: refs.a,
      link: cfg.botUsername ? `https://t.me/${cfg.botUsername}?startapp=ref_${u.id}` : '',
    },
    league: { rank, score, endsAt: weekStart(t) + 7 * 24 * H },
    withdrawals: wd,
    captchaRequired: u.claims_since_captcha >= RULES.captchaEvery,
    config: {
      partners: q('SELECT * FROM partner_apps WHERE enabled=1 ORDER BY sort, id').all()
      .map((r) => { const cl = q('SELECT clicked_at, claimed_at FROM partner_claims WHERE user_id=? AND partner_id=?').get(uid, r.id); return { id: r.id, name: r.name, desc: r.descr, url: r.url, img: imgVer('app-' + r.id), reward: r.reward, minSec: r.min_sec, rewardType: r.reward_type === 'coins' ? 'coins' : 'stars', st: cl ? (cl.claimed_at ? 2 : 1) : 0, at: cl ? cl.clicked_at : 0, hidden: !!(cl && cl.claimed_at && RULES.hideDoneH > 0 && t - cl.claimed_at >= RULES.hideDoneH * H) }; }), waitSec: RULES.waitSec, support: { url: SETTINGS.supportUrl, etaH: SETTINGS.payEtaH, faq: SETTINGS.faq },
      ann: annFor(uid),
      order: SETTINGS.orderIntro || SETTINGS.orderPrices || SETTINGS.orderUnit > 0 ? { unit: SETTINGS.orderUnit, min: SETTINGS.orderMin, intro: SETTINGS.orderIntro, prices: SETTINGS.orderPrices.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 12), url: SETTINGS.orderUrl || SETTINGS.supportUrl } : null, notifAvail: NOTIF.on, minWithdraw: RULES.minWithdraw, payout: { gift: PAYOUT.on.gift, balance: PAYOUT.on.balance, crypto: PAYOUT.on.crypto, rate: PAYOUT.rate, minUsd: PAYOUT.minUsd, nets: Object.keys(CRYPTO_NETS) }, wheel: WHEEL.map((x) => ({ t: x.t, a: x.a })),
      captchaReward: RULES.captchaReward, spinWaitSec: RULES.spinWaitSec, refAdsNeeded: RULES.refAdsNeeded, refBonus: RULES.refBonus, refPct: RULES.refPct,
      prizes: RULES.leaguePrizes, dev: cfg.devMode,
    },
  };
}


const H_ = {}; // route handlers

// ───────────────────────── lottery: coins → boxes → ticket pieces → draw ─────────────────────────
const TIERS = ['gold', 'silver', 'bronze'];
const LOTTERY_DEFAULT = {
  enabled: true, boxCost: 10, chances: { gold: 10, silver: 30, bronze: 60 }, perTicket: 9, maxTickets: 5, boxesPerDay: 50, eventDays: 10,
  coinValue: 10,   // value of 1 🪙 in milli-stars (10 = 0.01 ⭐)
  prizePct: 15,    // a tier's single prize is also capped at this % of the coin value spent in the event
  prizes: { gold: 30000, silver: 15000, bronze: 5000 }, // the one prize per tier (milli-stars) = upper cap
  consolation: { gold: 1200, silver: 400, bronze: 200 }, // milli-stars for every complete ticket that did not win
  convert: { bronzeToSilver: 3, silverToGold: 4 },       // pieces needed for one piece of the next tier
};
const LOTTERY = JSON.parse(JSON.stringify(LOTTERY_DEFAULT));
function sanitizeLottery(j) {
  const int = (v, lo, hi) => { if (!Number.isSafeInteger(v) || v < lo || v > hi) fail(400, 'BAD_AMOUNT'); return v; };
  const obj = (v) => { if (!v || typeof v !== 'object' || Array.isArray(v)) fail(400, 'BAD_AMOUNT'); return v; };
  const out = { enabled: !!j.enabled, boxCost: int(j.boxCost, 1, 100000), perTicket: int(j.perTicket, 1, 100), maxTickets: int(j.maxTickets, 1, 100),
    boxesPerDay: int(j.boxesPerDay, 1, 10000), eventDays: int(j.eventDays, 1, 60), coinValue: int(j.coinValue, 1, 100000), prizePct: int(j.prizePct, 0, 100),
    chances: {}, prizes: {}, consolation: {}, convert: {} };
  obj(j.chances); obj(j.prizes); obj(j.consolation); obj(j.convert);
  for (const t of TIERS) { out.chances[t] = int(j.chances[t], 0, 100); out.prizes[t] = int(j.prizes[t], 0, 1e8); out.consolation[t] = int(j.consolation[t], 0, 1e7); }
  out.convert.bronzeToSilver = int(j.convert.bronzeToSilver, 2, 100); out.convert.silverToGold = int(j.convert.silverToGold, 2, 100);
  if (!TIERS.some((t) => out.chances[t] > 0)) fail(400, 'BAD_AMOUNT');
  return out;
}
(function loadLottery() {
  const r = q("SELECT value FROM settings WHERE key='lottery'").get();
  if (!r) return;
  try { Object.assign(LOTTERY, sanitizeLottery(JSON.parse(r.value))); } catch { /* old/invalid format → keep defaults */ }
})();

const activeEvent = () => q("SELECT * FROM lottery_events WHERE status='active' ORDER BY id DESC LIMIT 1").get();
function newEvent(startAt) {
  const seed = crypto.randomBytes(32).toString('hex'); // committed (hash) at the start, revealed after the draw → anyone can verify
  const id = q('INSERT INTO lottery_events(start_at,end_at,seed,seed_hash) VALUES(?,?,?,?)').run(startAt, startAt + LOTTERY.eventDays * 24 * H, seed, sha(seed)).lastInsertRowid;
  return q('SELECT * FROM lottery_events WHERE id=?').get(id);
}
const ensureEvent = () => activeEvent() || newEvent(now());
const piecesOf = (eventId, uid) => {
  const o = { gold: 0, silver: 0, bronze: 0 };
  for (const r of q('SELECT tier, count FROM lottery_pieces WHERE event_id=? AND user_id=?').all(eventId, uid)) o[r.tier] = r.count;
  return o;
};
const coinsSpent = (eventId) => q('SELECT COALESCE(SUM(cost),0) s FROM lottery_boxes WHERE event_id=?').get(eventId).s;
/** the single prize of a tier: its cap, but never more than prizePct % of the coin value spent in the event */
const tierPrize = (L, spent, tier) => Math.min(L.prizes[tier], Math.floor((spent * L.coinValue * L.prizePct) / 100));
const pendingBox = (eventId, uid) => q('SELECT * FROM lottery_boxes WHERE event_id=? AND user_id=? AND opened=0 ORDER BY id DESC LIMIT 1').get(eventId, uid);
function lotteryState(uid) {
  const ev = ensureEvent(); const t = now();
  const last = q("SELECT * FROM lottery_events WHERE status='drawn' ORDER BY id DESC LIMIT 1").get();
  let lastOut = null;
  if (last) {
    let res = {}; try { res = JSON.parse(last.result || '{}'); } catch { /* ignore */ }
    const per = (res.config && res.config.perTicket) || LOTTERY.perTicket;
    const mine = q('SELECT tier, kind, amount FROM lottery_results WHERE event_id=? AND user_id=?').all(last.id, uid);
    lastOut = {
      id: last.id, drawnAt: last.drawn_at, seed: last.seed, seedHash: last.seed_hash, mine,
      prizes: Object.fromEntries(TIERS.map((k) => [k, ((res.tiers && res.tiers[k] && res.tiers[k].prize) || 0)])),
      joined: !!q('SELECT 1 x FROM lottery_pieces WHERE event_id=? AND user_id=? AND count>=?').get(last.id, uid, per),
    };
  }
  const spent = coinsSpent(ev.id);
  return {
    enabled: LOTTERY.enabled, event: { id: ev.id, startAt: ev.start_at, endAt: ev.end_at, seedHash: ev.seed_hash, ended: t >= ev.end_at },
    boxCost: LOTTERY.boxCost, chances: LOTTERY.chances, perTicket: LOTTERY.perTicket, maxTickets: LOTTERY.maxTickets,
    prizes: Object.fromEntries(TIERS.map((k) => [k, tierPrize(LOTTERY, spent, k)])), prizeCaps: LOTTERY.prizes, consolation: LOTTERY.consolation, convert: LOTTERY.convert,
    pieces: piecesOf(ev.id, uid), pendingBox: !!pendingBox(ev.id, uid),
    boxesLeft: Math.max(0, LOTTERY.boxesPerDay - q('SELECT COUNT(*) c FROM lottery_boxes WHERE user_id=? AND created_at>?').get(uid, t - 24 * H).c),
    last: lastOut,
  };
}
/** step 1: pay boxCost coins → the (blurred) boxes unlock. The piece is decided now (server RNG) but shown when the user picks a box. */
H_.lotteryUnlock = (c) => {
  const notes = drawDue(); notes.forEach(([id, text]) => notify(id, text)); // make sure an ended event is closed first
  return tx(() => {
    if (!LOTTERY.enabled) fail(403, 'DISABLED');
    const u = getUser(c.user.id); const t = now();
    if (u.flagged) fail(403, 'FLAGGED');
    const ev = ensureEvent(); if (t >= ev.end_at) fail(409, 'EVENT_ENDED');
    if (pendingBox(ev.id, u.id)) fail(409, 'PENDING_BOX');
    if (u.coins < LOTTERY.boxCost) fail(402, 'NO_COINS');
    if (q('SELECT COUNT(*) c FROM lottery_boxes WHERE user_id=? AND created_at>?').get(u.id, t - 24 * H).c >= LOTTERY.boxesPerDay) fail(429, 'DAILY_LIMIT');
    const have = piecesOf(ev.id, u.id); const cap = LOTTERY.maxTickets * LOTTERY.perTicket;
    const open = TIERS.filter((k) => have[k] < cap && LOTTERY.chances[k] > 0); // a tier at its ticket cap is skipped
    if (!open.length) fail(409, 'ALL_CAPPED');
    const total = open.reduce((a, k) => a + LOTTERY.chances[k], 0);
    let r = crypto.randomInt(total); let tier = open[open.length - 1];
    for (const k of open) { if (r < LOTTERY.chances[k]) { tier = k; break; } r -= LOTTERY.chances[k]; }
    q('UPDATE users SET coins=coins-? WHERE id=?').run(LOTTERY.boxCost, u.id);
    q('INSERT INTO coin_ledger(user_id,kind,amount,ref,created_at) VALUES(?,?,?,?,?)').run(u.id, 'box', -LOTTERY.boxCost, String(ev.id), t);
    q('INSERT INTO lottery_boxes(event_id,user_id,tier,cost,created_at,opened) VALUES(?,?,?,?,?,0)').run(ev.id, u.id, tier, LOTTERY.boxCost, t);
    return { state: buildState(u.id) };
  });
};
/** step 2: the user picks one of the 3 identical boxes → the piece is revealed and added */
H_.lotteryOpen = (c) => tx(() => {
  const u = getUser(c.user.id); const ev = activeEvent();
  const b = ev && pendingBox(ev.id, u.id); if (!b) fail(404, 'NO_BOX');
  q('UPDATE lottery_boxes SET opened=1 WHERE id=?').run(b.id);
  q('INSERT INTO lottery_pieces(event_id,user_id,tier,count) VALUES(?,?,?,1) ON CONFLICT(event_id,user_id,tier) DO UPDATE SET count=count+1').run(ev.id, u.id, b.tier);
  return { tier: b.tier, pieces: piecesOf(ev.id, u.id)[b.tier], state: buildState(u.id) };
});
/** one-way piece conversion: n bronze → 1 silver, m silver → 1 gold (not above the per-tier cap) */
H_.lotteryConvert = (c) => tx(() => {
  if (!LOTTERY.enabled) fail(403, 'DISABLED');
  const from = String(c.body.from || ''); const map = { bronze: ['silver', LOTTERY.convert.bronzeToSilver], silver: ['gold', LOTTERY.convert.silverToGold] };
  if (!map[from]) fail(400, 'BAD_TIER');
  const [to, need] = map[from]; const u = getUser(c.user.id);
  if (u.flagged) fail(403, 'FLAGGED');
  const ev = ensureEvent(); if (now() >= ev.end_at) fail(409, 'EVENT_ENDED');
  const have = piecesOf(ev.id, u.id);
  if (have[from] < need) fail(409, 'NOT_ENOUGH');
  if (have[to] >= LOTTERY.maxTickets * LOTTERY.perTicket) fail(409, 'ALL_CAPPED');
  q('UPDATE lottery_pieces SET count=count-? WHERE event_id=? AND user_id=? AND tier=?').run(need, ev.id, u.id, from);
  q('INSERT INTO lottery_pieces(event_id,user_id,tier,count) VALUES(?,?,?,1) ON CONFLICT(event_id,user_id,tier) DO UPDATE SET count=count+1').run(ev.id, u.id, to);
  return { from, to, used: need, state: buildState(u.id) };
});

/** deterministic, verifiable randomness: HMAC-SHA256(seed, counter) → [0,1) */
function seededRand(seed) { let n = 0; return () => crypto.createHmac('sha256', seed).update(String(n++)).digest().readUIntBE(0, 6) / 2 ** 48; }
function drawEvent(ev) {
  // boxes that were paid but never opened are opened automatically so nobody loses a piece
  for (const b of q('SELECT * FROM lottery_boxes WHERE event_id=? AND opened=0').all(ev.id)) {
    q('UPDATE lottery_boxes SET opened=1 WHERE id=?').run(b.id);
    q('INSERT INTO lottery_pieces(event_id,user_id,tier,count) VALUES(?,?,?,1) ON CONFLICT(event_id,user_id,tier) DO UPDATE SET count=count+1').run(ev.id, b.user_id, b.tier);
  }
  const L = JSON.parse(JSON.stringify(LOTTERY)); const rand = seededRand(ev.seed); const cap = L.maxTickets * L.perTicket;
  const spent = coinsSpent(ev.id);
  const result = { config: L, spent, tiers: {}, consolation: { users: 0, tickets: 0, paid: 0 } };
  const notes = []; const winnerOf = {}; const cons = new Map(); // user -> { total, parts: {tier: amount} }
  const holdersByTier = {};
  for (const tier of TIERS) {
    const rows = q(`SELECT p.user_id id, p.count c FROM lottery_pieces p JOIN users u ON u.id=p.user_id
      WHERE p.event_id=? AND p.tier=? AND p.count>=? AND u.banned=0 AND u.flagged=0 ORDER BY p.user_id`).all(ev.id, tier, L.perTicket);
    holdersByTier[tier] = rows;
    const cand = rows.map((r) => ({ id: r.id, w: Math.min(r.c, cap) / L.perTicket })); // every piece above a full ticket adds 1/perTicket ticket
    const prize = tierPrize(L, spent, tier); const info = { candidates: rows.length, prize: 0, winner: null, weight: 0 };
    if (cand.length && prize > 0) {
      const total = cand.reduce((a, x) => a + x.w, 0); let r = rand() * total; let i = 0;
      for (; i < cand.length - 1; i++) { if (r < cand[i].w) break; r -= cand[i].w; }
      const w = cand[i]; winnerOf[tier] = w.id; Object.assign(info, { prize, winner: w.id, weight: +w.w.toFixed(4) });
      credit(w.id, 'lottery_prize', prize, `${ev.id}:${tier}`);
      q('INSERT INTO lottery_results(event_id,user_id,tier,kind,amount) VALUES(?,?,?,?,?)').run(ev.id, w.id, tier, 'win', prize);
      notes.push([w.id, `🎉 Lottery #${ev.id}: you won ${prize / 1000} ⭐ (${tier})! / برنده‌ی قرعه‌کشی شدید: ${prize / 1000} ⭐`]);
    }
    result.tiers[tier] = info;
  }
  // every complete ticket that did not win pays its tier's consolation (the winning ticket is excluded; incomplete tickets get nothing)
  for (const tier of TIERS) {
    for (const r of holdersByTier[tier]) {
      const n = Math.floor(Math.min(r.c, cap) / L.perTicket) - (winnerOf[tier] === r.id ? 1 : 0);
      const amount = n * L.consolation[tier]; if (n <= 0 || amount <= 0) continue;
      const e = cons.get(r.id) || { total: 0, parts: {}, tickets: 0 };
      e.total += amount; e.parts[tier] = amount; e.tickets += n; cons.set(r.id, e);
    }
  }
  for (const [id, e] of cons) {
    credit(id, 'lottery_consolation', e.total, String(ev.id));
    for (const [tier, amount] of Object.entries(e.parts)) q('INSERT INTO lottery_results(event_id,user_id,tier,kind,amount) VALUES(?,?,?,?,?)').run(ev.id, id, tier, 'consolation', amount);
    result.consolation.users++; result.consolation.tickets += e.tickets; result.consolation.paid += e.total;
    notes.push([id, `🎁 Lottery #${ev.id}: ${e.tickets} ticket(s) did not win — consolation ${e.total / 1000} ⭐. / جایزه‌ی تسلیت بلیط‌های برنده‌نشده: ${e.total / 1000} ⭐`]);
  }
  q("UPDATE lottery_events SET status='drawn', result=?, drawn_at=? WHERE id=?").run(JSON.stringify(result), now(), ev.id);
  return notes;
}
/** closes + draws an ended event and opens the next one. force=true ends the running event right now (admin). → notifications to send */
function drawDue(force) {
  const ev = activeEvent();
  if (!ev) { tx(() => { if (!activeEvent()) newEvent(now()); }); return []; }
  if (!force && now() < ev.end_at) return [];
  return tx(() => {
    const cur = activeEvent(); if (!cur || cur.id !== ev.id) return [];
    if (force) q('UPDATE lottery_events SET end_at=? WHERE id=?').run(Math.min(cur.end_at, now()), cur.id);
    const notes = drawEvent(cur); drawnEvents.push(cur.id); newEvent(now()); log('lottery drawn', cur.id, 'notifications', notes.length);
    return notes;
  });
}
const drawnEvents = [];
const runLottery = () => { try { drawDue().forEach(([id, text]) => notify(id, text)); while (drawnEvents.length) postLotteryToChannel(drawnEvents.shift()); } catch (e) { log('lottery error', e.message); } };

// ───────────────────────── captcha ─────────────────────────
function makeCaptcha() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) code += alphabet[crypto.randomInt(alphabet.length)];
  const W = 170, Hh = 56;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}"><rect width="100%" height="100%" fill="#1e1b4b"/>`;
  for (let i = 0; i < 7; i++) s += `<line x1="${ri(0, W)}" y1="${ri(0, Hh)}" x2="${ri(0, W)}" y2="${ri(0, Hh)}" stroke="rgba(${ri(120, 255)},${ri(120, 255)},${ri(120, 255)},0.55)" stroke-width="${ri(1, 2)}"/>`;
  [...code].forEach((c, i) => {
    s += `<text x="${18 + i * 30}" y="${38 + ri(-5, 5)}" font-size="${ri(26, 32)}" font-family="monospace" font-weight="bold" fill="${i % 2 ? '#fde047' : '#34d399'}" transform="rotate(${ri(-25, 25)} ${18 + i * 30} 30)">${c}</text>`;
  });
  return { code, svg: s + '</svg>' };
}

// ───────────────────────── route handlers ─────────────────────────

H_.auth = (c) => ({ state: buildState(c.user.id) });
H_.state = H_.auth;

H_.taskStart = (c) => {
  const key = String(c.body.task || '');
  const def = TASKS[key]; if (!def) fail(400, 'BAD_TASK');
  const t = now();
  return tx(() => {
    const lim = checkTaskOpen(c.user.id, key, def, t);
    if (t - lim.last_claim_at < RULES.waitSec * 1000) fail(429, 'TOO_EARLY', { retryMs: RULES.waitSec * 1000 - (t - lim.last_claim_at) });
    q('DELETE FROM sessions WHERE user_id=? AND task=? AND used=0').run(c.user.id, key);
    const sid = crypto.randomBytes(16).toString('hex');
    q('INSERT INTO sessions(id,user_id,task,started_at) VALUES(?,?,?,?)').run(sid, c.user.id, key, t);
    // click-tracked ads open OUR interstitial page; its button goes through /r/:sid (records the click) and then redirects to the ad
    const url = def.click ? `${baseUrl(c.req)}/ad.html?sid=${sid}` : fillUrl(def.url, sid, c.user.id);
    return { sessionId: sid, url, waitSec: RULES.waitSec, state: buildState(c.user.id) };
  });
};

function checkClaimable(user, s, def, key, t) {
  if (user.claims_since_captcha >= RULES.captchaEvery) fail(428, 'CAPTCHA_REQUIRED');
  const age = t - s.started_at;
  if (age < RULES.waitSec * 1000) fail(429, 'TOO_EARLY', { retryMs: RULES.waitSec * 1000 - age });
  if (age > RULES.sessionMaxAgeMs) fail(410, 'EXPIRED');
  if (def.postback && !s.confirmed) fail(409, 'NOT_CONFIRMED');
  return checkTaskOpen(user.id, key, def, t);
}

H_.taskClaim = async (c) => {
  const sid = String(c.body.sessionId || '');
  const s = q('SELECT * FROM sessions WHERE id=?').get(sid);
  if (!s || s.user_id !== c.user.id || s.used || !TASKS[s.task]) fail(400, 'BAD_SESSION');
  const key = s.task; const def = TASKS[key];
  checkClaimable(getUser(c.user.id), s, def, key, now()); // cheap pre-check before calling Telegram
  if (def.type === 'sub' && !(await isMember(def.channel, c.user.id))) fail(400, 'NOT_MEMBER');
  return tx(() => {
    const t = now();
    const user = getUser(c.user.id);
    const s2 = q('SELECT * FROM sessions WHERE id=?').get(sid);
    if (!s2 || s2.used) fail(400, 'BAD_SESSION');
    const lim = checkClaimable(user, s2, def, key, t); // re-validate inside the transaction (race-safe)
    q('UPDATE sessions SET used=1 WHERE id=? AND used=0').run(sid);
    lim.last_claim_at = t;
    if (def.type === 'ad') {
      lim.count += 1;
      if (lim.count >= limitOf(def)) lim.reset_at = t + windowOf(def);
    } else lim.done = 1;
    saveLimit(user.id, key, lim);
    if (def.type === 'sub') q('UPDATE task_limits SET paid=?, paid_coins=?, last_check=? WHERE user_id=? AND task=?').run(def.reward, def.rewardType === 'coins' ? 1 : 0, t, user.id, key);

    const activated = refTaskDone(user, def.type === 'ad');
    q('UPDATE users SET claims_since_captcha=claims_since_captcha+1 WHERE id=?').run(user.id);
    const halved = !!def.click && !s2.clicked; // must click at least once for the full reward
    const reward = halved ? Math.floor(def.reward / 2) : def.reward;
    if (def.rewardType === 'coins') { // in-game coins (ad or subscribe): no ⭐, no league/spin progress, no referral commission
      q('UPDATE users SET coins=coins+? WHERE id=?').run(reward, user.id);
      q('INSERT INTO coin_ledger(user_id,kind,amount,ref,created_at) VALUES(?,?,?,?,?)').run(user.id, def.type === 'sub' ? 'sub' : 'ad', reward, key, t);
      if (def.type === 'sub') checkOrder(key);
      return { reward, halved, coins: true, state: buildState(user.id) };
    }
    earn(activated, def.type === 'ad' ? 'ad' : 'sub', reward, key);
    if (def.type === 'sub') checkOrder(key);
    return { reward, halved, state: buildState(user.id) };
  });
};

H_.postback = (c) => {
  if (!cfg.postbackSecret || !safeEq(c.query.get('secret') || '', cfg.postbackSecret)) fail(403, 'FORBIDDEN');
  const sid = String(c.query.get('sid') || '');
  const r = c.query.get('event') === 'click'
    ? q('UPDATE sessions SET clicked=1 WHERE id=? AND used=0').run(sid)
    : q('UPDATE sessions SET confirmed=1 WHERE id=? AND used=0').run(sid);
  return { ok: true, updated: r.changes };
};

/** Adsgram: step 1 — the user wants to watch an ad. Checks the cooldown/daily cap and hands out a one-time token. */
H_.adsgStart = (c) => tx(() => {
  if (!ADSG.on || !ADSG.id || ADSG.reward <= 0) fail(403, 'ADS_OFF');
  const u = c.user; const t = now(); const r = q('SELECT COUNT(*) n, MAX(claimed_at) m FROM adsgram_log WHERE user_id=? AND claimed_at>?').get(u.id, t - 24 * H);
  if (r.n >= ADSG.daily) fail(429, 'ADS_CAP');
  if (r.m && t - r.m < ADSG.cooldownSec * 1000) fail(429, 'ADS_COOLDOWN');
  q('DELETE FROM adsgram_log WHERE claimed_at IS NULL AND started_at<?').run(t - 3600 * 1000); // forget stale tokens
  const token = crypto.randomBytes(16).toString('hex');
  q('INSERT INTO adsgram_log(user_id,token,started_at) VALUES(?,?,?)').run(u.id, token, t);
  return { token };
});
/** Adsgram: step 2 — the ad finished in the app. Pays once per token and only after the minimum watch time. */
H_.adsgClaim = (c) => tx(() => {
  if (!ADSG.on || !ADSG.id || ADSG.reward <= 0) fail(403, 'ADS_OFF');
  const u = c.user; const t = now(); const token = String(c.body.token || '');
  const row = /^[a-f0-9]{32}$/.test(token) ? q('SELECT * FROM adsgram_log WHERE token=? AND user_id=?').get(token, u.id) : null;
  if (!row || row.claimed_at) fail(400, 'ADS_BAD_TOKEN');
  if (t - row.started_at < ADSG.minWatchSec * 1000) fail(429, 'ADS_TOO_FAST');
  if (t - row.started_at > 30 * 60 * 1000) fail(400, 'ADS_BAD_TOKEN');
  const r = q('SELECT COUNT(*) n, MAX(claimed_at) m FROM adsgram_log WHERE user_id=? AND claimed_at>?').get(u.id, t - 24 * H);
  if (r.n >= ADSG.daily) fail(429, 'ADS_CAP');
  if (r.m && t - r.m < ADSG.cooldownSec * 1000) fail(429, 'ADS_COOLDOWN');
  q('UPDATE adsgram_log SET claimed_at=? WHERE id=?').run(t, row.id);
  if (ADSG.rtype === 'coins') {
    q('UPDATE users SET coins=coins+? WHERE id=?').run(ADSG.reward, u.id);
    q('INSERT INTO coin_ledger(user_id,kind,amount,ref,created_at) VALUES(?,?,?,?,?)').run(u.id, 'adsgram', ADSG.reward, ADSG.id, t);
  } else earn(u, 'ad', ADSG.reward, 'adsgram');
  return { ok: true, rtype: ADSG.rtype, reward: ADSG.reward, state: buildState(u.id) };
});
/** GigaPub: step 1 — the user wants to watch an ad. Checks the cooldown/daily cap and hands out a one-time token. */
H_.gigaStart = (c) => tx(() => {
  if (!GIGA.on || !GIGA.id || GIGA.reward <= 0) fail(403, 'ADS_OFF');
  const u = c.user; const t = now(); const r = q('SELECT COUNT(*) n, MAX(claimed_at) m FROM giga_log WHERE user_id=? AND claimed_at>?').get(u.id, t - 24 * H);
  if (r.n >= GIGA.daily) fail(429, 'ADS_CAP');
  if (r.m && t - r.m < GIGA.cooldownSec * 1000) fail(429, 'ADS_COOLDOWN');
  q('DELETE FROM giga_log WHERE claimed_at IS NULL AND started_at<?').run(t - 3600 * 1000); // forget stale tokens
  const token = crypto.randomBytes(16).toString('hex');
  q('INSERT INTO giga_log(user_id,token,started_at) VALUES(?,?,?)').run(u.id, token, t);
  return { token };
});
/** GigaPub: step 2 — the ad finished in the app. Pays once per token and only after the minimum watch time. */
H_.gigaClaim = (c) => tx(() => {
  if (!GIGA.on || !GIGA.id || GIGA.reward <= 0) fail(403, 'ADS_OFF');
  const u = c.user; const t = now(); const token = String(c.body.token || '');
  const row = /^[a-f0-9]{32}$/.test(token) ? q('SELECT * FROM giga_log WHERE token=? AND user_id=?').get(token, u.id) : null;
  if (!row || row.claimed_at) fail(400, 'ADS_BAD_TOKEN');
  if (t - row.started_at < GIGA.minWatchSec * 1000) fail(429, 'ADS_TOO_FAST');
  if (t - row.started_at > 30 * 60 * 1000) fail(400, 'ADS_BAD_TOKEN');
  const r = q('SELECT COUNT(*) n, MAX(claimed_at) m FROM giga_log WHERE user_id=? AND claimed_at>?').get(u.id, t - 24 * H);
  if (r.n >= GIGA.daily) fail(429, 'ADS_CAP');
  if (r.m && t - r.m < GIGA.cooldownSec * 1000) fail(429, 'ADS_COOLDOWN');
  q('UPDATE giga_log SET claimed_at=? WHERE id=?').run(t, row.id);
  if (GIGA.rtype === 'coins') {
    q('UPDATE users SET coins=coins+? WHERE id=?').run(GIGA.reward, u.id);
    q('INSERT INTO coin_ledger(user_id,kind,amount,ref,created_at) VALUES(?,?,?,?,?)').run(u.id, 'gigapub', GIGA.reward, GIGA.id, t);
  } else earn(u, 'ad', GIGA.reward, 'gigapub');
  return { ok: true, rtype: GIGA.rtype, reward: GIGA.reward, state: buildState(u.id) };
});
// TADS calls this (POST JSON {telegram_id, widget_id}) when a user clicks a sponsored ad. TADS sends no signature, so the URL itself is the secret.
H_.tadsHook = (c) => {
  if (!TADS.secret || !safeEq(String(c.params.secret || ''), TADS.secret)) fail(403, 'FORBIDDEN');
  const b = c.body || {}; const uid = Number(b.telegram_id);
  if (!TADS.id || String(b.widget_id) !== TADS.id || !Number.isSafeInteger(uid) || uid <= 0) return { ok: true, ignored: 'bad_request' };
  return tx(() => {
    const u = getUser(uid); if (!u || u.banned) return { ok: true, ignored: 'no_user' };
    if (TADS.coins <= 0) return { ok: true, ignored: 'rewards_off' };
    const t = now(); const last = q('SELECT MAX(at) m, COUNT(*) n FROM tads_log WHERE user_id=? AND at>?').get(uid, t - 24 * H);
    if (last.n >= TADS.daily) return { ok: true, ignored: 'daily_cap' };
    if (last.m && t - last.m < TADS.cooldownSec * 1000) return { ok: true, ignored: 'cooldown' };
    q('INSERT INTO tads_log(user_id,at) VALUES(?,?)').run(uid, t);
    q('UPDATE users SET coins=coins+? WHERE id=?').run(TADS.coins, uid);
    q('INSERT INTO coin_ledger(user_id,kind,amount,ref,created_at) VALUES(?,?,?,?,?)').run(uid, 'tads', TADS.coins, TADS.id, t);
    return { ok: true, credited: TADS.coins };
  });
};

H_.notifSet = (c) => { q('UPDATE users SET notif_off=? WHERE id=?').run(c.body.off ? 1 : 0, c.user.id); return { state: buildState(c.user.id) }; };
H_.daily = (c) => tx(() => {
  const t = now(); const u = getUser(c.user.id);
  if (t < u.daily_next_at) fail(429, 'TOO_EARLY', { retryMs: u.daily_next_at - t });
  const alive = u.daily_next_at > 0 && t <= u.daily_next_at + RULES.dailyMs; // claimed within one day of becoming ready → streak continues
  const streak = alive ? u.streak + 1 : 1;
  const bonus = streakBonus(streak);
  q('UPDATE users SET daily_next_at=?, streak=? WHERE id=?').run(t + RULES.dailyMs, streak, u.id);
  earn(u, 'daily', RULES.dailyReward + bonus);
  return { reward: RULES.dailyReward + bonus, streak, bonus, state: buildState(u.id) };
});

H_.captchaGet = (c) => {
  const { code, svg } = makeCaptcha();
  q('UPDATE users SET captcha_hash=?, captcha_exp=?, captcha_tries=0 WHERE id=?').run(sha(`${code}:${c.user.id}`), now() + 5 * 60000, c.user.id);
  return cfg.testMode ? { svg, code } : { svg };
};
H_.captchaVerify = (c) => {
  const u = getUser(c.user.id);
  const ans = String(c.body.answer || '').trim().toUpperCase().slice(0, 8);
  if (!u.captcha_hash || now() > u.captcha_exp) fail(400, 'CAPTCHA_WRONG');
  if (safeEq(sha(`${ans}:${u.id}`), u.captcha_hash)) {
    return tx(() => {
      const required = getUser(u.id).claims_since_captcha >= RULES.captchaEvery; // no farming: only a REQUIRED captcha pays
      q('UPDATE users SET claims_since_captcha=0, captcha_hash=NULL, captcha_tries=0 WHERE id=?').run(u.id);
      if (required) credit(u.id, 'captcha', RULES.captchaReward);
      return { ok: true, reward: required ? RULES.captchaReward : 0, state: buildState(u.id) };
    });
  }
  if (u.captcha_tries + 1 >= 3) q('UPDATE users SET captcha_hash=NULL, captcha_tries=0 WHERE id=?').run(u.id);
  else q('UPDATE users SET captcha_tries=captcha_tries+1 WHERE id=?').run(u.id);
  return fail(400, 'CAPTCHA_WRONG');
};

const pendingPrize = (uid) => q("SELECT * FROM sessions WHERE user_id=? AND task='spin_claim' AND used=0 ORDER BY started_at DESC LIMIT 1").get(uid);

// Step 1: the spin (no ad before it). The prize is decided here on the server but is NOT paid yet.
H_.spin = (c) => tx(() => {
  const t = now(); const u = getUser(c.user.id);
  if (pendingPrize(u.id)) fail(409, 'PENDING_PRIZE');
  if (u.earned_total - u.spin_mark < RULES.spinEarn) fail(409, 'NOT_READY');
  const index = rollWheel(); // server-side RNG
  const slice = WHEEL[index]; const prize = slice.t === 'none' ? 0 : slice.a; const coins = slice.t === 'coins';
  q('UPDATE users SET spin_mark=earned_total WHERE id=?').run(u.id);
  if (prize > 0) {
    const sid = crypto.randomBytes(16).toString('hex');
    q("INSERT INTO sessions(id,user_id,task,started_at,prize,idx,ptype) VALUES(?,?,'spin_claim',?,?,?,?)").run(sid, u.id, t, prize, index, coins ? 'coins' : 'stars');
  }
  q('INSERT INTO spin_log(user_id,idx,t,a,at) VALUES(?,?,?,?,?)').run(u.id, index, slice.t, prize, t);
  return { index, prize, coins, state: buildState(u.id) };
});
// Step 2a: the ONE wheel ad — user opens it (timer starts now) (timer starts now)
H_.spinClaimStart = (c) => tx(() => {
  const p = pendingPrize(c.user.id); if (!p) fail(404, 'NOT_FOUND');
  q('UPDATE sessions SET confirmed=1, started_at=? WHERE id=?').run(now(), p.id);
  return { sessionId: p.id, url: fillUrl(SETTINGS.spinAdUrl, p.id, c.user.id), waitSec: RULES.spinWaitSec };
});
// Step 2b: after the ad wait → the prize is credited
H_.spinClaim = (c) => tx(() => {
  const t = now();
  const s = q('SELECT * FROM sessions WHERE id=?').get(String(c.body.sessionId || ''));
  if (!s || s.user_id !== c.user.id || s.used || s.task !== 'spin_claim' || !s.confirmed) fail(400, 'BAD_SESSION');
  if (t - s.started_at < RULES.spinWaitSec * 1000) fail(429, 'TOO_EARLY', { retryMs: RULES.spinWaitSec * 1000 - (t - s.started_at) });
  if (t - s.started_at > RULES.sessionMaxAgeMs) { q('UPDATE sessions SET confirmed=0 WHERE id=?').run(s.id); fail(410, 'EXPIRED'); }
  q('UPDATE sessions SET used=1 WHERE id=?').run(s.id);
  if (s.ptype === 'coins') { // coin slice: no ⭐, no league progress
    q('UPDATE users SET coins=coins+? WHERE id=?').run(s.prize, c.user.id);
    q('INSERT INTO coin_ledger(user_id,kind,amount,ref,created_at) VALUES(?,?,?,?,?)').run(c.user.id, 'wheel', s.prize, String(s.idx), t);
    return { prize: s.prize, coins: true, state: buildState(c.user.id) };
  }
  credit(c.user.id, 'spin', s.prize, String(s.idx));
  return { prize: s.prize, state: buildState(c.user.id) };
});

// Telegram gifts the user may choose from. Live list from the Bot API (getAvailableGifts), cached 1 h; built-in list as a fallback.
const GIFT_FALLBACK = [['heart', '💝', 15], ['bear', '🧸', 15], ['gift', '🎁', 25], ['rose', '🌹', 25], ['cake', '🎂', 50], ['bouquet', '💐', 50], ['rocket', '🚀', 50], ['champagne', '🍾', 50], ['trophy', '🏆', 100], ['ring', '💍', 100], ['diamond', '💎', 100]]
  .map(([id, emoji, stars]) => ({ id, emoji, stars }));
let giftCache = { at: 0, list: GIFT_FALLBACK };
async function giftCatalog() {
  if (now() - giftCache.at < H && giftCache.at) return giftCache.list;
  let list = GIFT_FALLBACK;
  if (cfg.botToken) {
    try {
      const r = await tg('getAvailableGifts', {});
      const l = ((r && r.gifts) || []).filter((g) => g && g.id && Number.isSafeInteger(g.star_count) && g.star_count > 0 && !g.remaining_count && !g.total_count)
        .map((g) => ({ id: String(g.id), emoji: (g.sticker && g.sticker.emoji) || '🎁', stars: g.star_count })); // limited-edition gifts (sold out / rare) are left out
      if (l.length) list = l.sort((x, y) => x.stars - y.stars);
    } catch (e) { log('getAvailableGifts failed', e.message); }
  }
  giftCache = { at: now(), list }; return list;
}
H_.gifts = async () => { if (!PAYOUT.on.gift) fail(403, 'METHOD_OFF'); return { gifts: await giftCatalog(), minWithdraw: RULES.minWithdraw }; };
H_.withdraw = async (c) => {
  const type = c.body.type; let amount = c.body.amount_m; let gift = null;
  if (PAYOUT.on[type] === false || (type === 'crypto' && !PAYOUT.on.crypto)) fail(403, 'METHOD_OFF');
  let cnet = '', caddr = '', cusd = '';
  if (type === 'crypto') {
    cnet = String(c.body.net || ''); caddr = String(c.body.address || '').trim();
    if (!CRYPTO_NETS[cnet]) fail(400, 'BAD_NET');
    if (!CRYPTO_NETS[cnet].test(caddr)) fail(400, 'BAD_ADDRESS');
    if (Number.isSafeInteger(amount) && amount > 0) {
      const usd = cryptoUsd(amount); if (usd < PAYOUT.minUsd) fail(400, 'MIN_CRYPTO');
      cusd = usd.toFixed(2);
    }
  }
  if (type === 'gift') {
    gift = (await giftCatalog()).find((g) => g.id === String(c.body.gift_id || '')); if (!gift) fail(400, 'BAD_GIFT');
    amount = gift.stars * 1000; // a gift has a fixed price
  }
  return tx(() => {
    const u = getUser(c.user.id);
    if (!Number.isSafeInteger(amount) || amount <= 0 || !['gift', 'balance', 'crypto'].includes(type)) fail(400, 'BAD_AMOUNT');
    if (amount < RULES.minWithdraw) fail(400, 'MIN_WITHDRAW');
    if (u.flagged) fail(403, 'BANNED');
    if (amount > u.balance) fail(400, 'INSUFFICIENT');
    const pend = q("SELECT COUNT(*) c FROM withdrawals WHERE user_id=? AND status='pending'").get(u.id).c;
    if (pend >= RULES.maxPendingWithdrawals) fail(429, 'TOO_MANY_PENDING');
    q('UPDATE users SET balance=balance-? WHERE id=?').run(amount, u.id); // CHECK(balance>=0) is the last line of defence
    const t = now(); const gname = gift ? `${gift.emoji} ${gift.stars}⭐` : '';
    const r = q('INSERT INTO withdrawals(user_id,amount,type,created_at,updated_at,gift_id,gift_name,crypto_net,crypto_addr,crypto_usd) VALUES(?,?,?,?,?,?,?,?,?,?)').run(u.id, amount, type, t, t, gift ? gift.id : '', gname, cnet, caddr, cusd);
    q('INSERT INTO ledger(user_id,kind,amount,ref,created_at) VALUES(?,?,?,?,?)').run(u.id, 'withdraw', -amount, String(r.lastInsertRowid), t);
    const wid = Number(r.lastInsertRowid); const uname = u.username || '';
    queueMicrotask(() => cfg.adminIds.forEach((a) => notifyAdminWithdrawal(a, { id: wid, user_id: u.id, username: uname, amount, type, gift_name: gname, crypto_net: cnet, crypto_addr: caddr, crypto_usd: cusd })));
    return { id: wid, state: buildState(u.id) };
  });
};
/** where the admin is sent to pay: the user's profile by default (settings templates: {uid} {username} {profile}) */
function payUrl(w) {
  const profile = w.username ? `https://t.me/${w.username}` : `tg://user?id=${w.user_id}`;
  const tpl = w.type === 'gift' ? SETTINGS.payUrlGift : SETTINGS.payUrlStars;
  return String(tpl || '{profile}').replaceAll('{profile}', profile).replaceAll('{uid}', String(w.user_id)).replaceAll('{username}', w.username || '');
}
async function notifyAdminWithdrawal(adminId, w) {
  if (!cfg.botToken) return;
  const what = w.type === 'gift' ? `🎁 gift ${w.gift_name}` : w.type === 'crypto' ? `💎 USDT ${w.crypto_net} ≈ $${w.crypto_usd}\n${w.crypto_addr}` : `⭐ Stars`;
  const text = `💸 New withdrawal #${w.id}: ${w.amount / 1000} ⭐ — ${what} — user ${w.user_id}${w.username ? ' @' + w.username : ''}\nاز پنل مدیریت «ارسال پاداش» را بزنید، پاداش را بفرستید و سپس «تایید» کنید.`;
  try { await tg('sendMessage', { chat_id: adminId, text, reply_markup: { inline_keyboard: [[{ text: '💸 ارسال پاداش / Send reward', url: payUrl(w) }]] } }); }
  catch { notify(adminId, text); } // e.g. the link type is refused in a button → plain message
}

// ───────── ad orders (users order promotion for their channel/group) ─────────
const AD_STATUS = ['new', 'contacted', 'awaiting', 'paid', 'running', 'done', 'rejected', 'cancelled'];
const AD_OPEN = ['new', 'contacted', 'awaiting', 'paid', 'running'];
const AD_OPEN_SQL = AD_OPEN.map((s) => `'${s}'`).join(',');
const AD_USER_CANCEL = ['new', 'contacted', 'awaiting']; // before payment is confirmed
const adContact = (v) => String(v || '').trim().slice(0, 80);
const AD_STATUS_TXT = { contacted: '📩 We contacted you / ما با شما تماس گرفتیم', awaiting: '⏳ Awaiting payment / در انتظار پرداخت', paid: '💰 Payment received / پرداخت دریافت شد', running: '🚀 Your promotion is running / تبلیغ شما در حال اجراست', done: '✅ Completed / انجام شد', rejected: '❌ Rejected / رد شد', cancelled: '🚫 Cancelled / لغو شد' };
function adOrderLink(v) {
  const t = String(v || '').trim().replace(/^https?:\/\/(www\.)?(t|telegram)\.me\//i, '').replace(/^@/, '');
  if (!/^[A-Za-z0-9_+\-]{3,64}$/.test(t)) fail(400, 'BAD_LINK');
  return /^\+/.test(t) ? 'https://t.me/' + t : '@' + t;
}
H_.adOrderCreate = (c) => {
  if (!(SETTINGS.orderIntro || SETTINGS.orderPrices || SETTINGS.orderUnit > 0)) fail(403, 'ORDER_OFF');
  const kind = ['channel', 'group'].includes(c.body.kind) ? c.body.kind : fail(400, 'BAD_KIND');
  const qty = c.body.qty; if (!Number.isSafeInteger(qty) || qty < SETTINGS.orderMin || qty > 1e6) fail(400, 'BAD_QTY');
  const link = adOrderLink(c.body.link); const note = String(c.body.note || '').trim().slice(0, 300);
  if (q(`SELECT COUNT(*) c FROM ad_orders WHERE user_id=? AND status IN (${AD_OPEN_SQL})`).get(c.user.id).c >= 5) fail(429, 'TOO_MANY_ORDERS');
  const price = Math.round(qty * SETTINGS.orderUnit * 100) / 100; const t = now();
  const id = Number(q('INSERT INTO ad_orders(user_id,kind,link,qty,price,note,contact,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)').run(c.user.id, kind, link, qty, price, note, adContact(c.body.contact), t, t).lastInsertRowid);
  const uname = c.user.username ? '@' + c.user.username : (c.user.first_name || String(c.user.id));
  queueMicrotask(() => cfg.adminIds.forEach((a) => notify(a, `📣 سفارش تبلیغ جدید #${id}\\nکاربر: ${uname} (${c.user.id})\\n${kind === 'group' ? 'گروه' : 'کانال'}: ${link}\\nتعداد: ${qty.toLocaleString('en-US')}${price ? `\\nمبلغ: ${price} USDT` : ''}${note ? `\\nتوضیح: ${note}` : ''}`)));
  return { ok: true, id, price };
};
const adOrderOut = (o) => ({ id: o.id, kind: o.kind, link: o.link, qty: o.qty, price: o.price, status: o.status, admin_note: o.admin_note, contact: o.contact, note: o.note, created_at: o.created_at, updated_at: o.updated_at, canEdit: o.status === 'new', canCancel: AD_USER_CANCEL.includes(o.status) });
H_.adOrderList = (c) => {
  const t = now(); const hideMs = SETTINGS.orderHideDays * 24 * H;
  const rows = q('SELECT * FROM ad_orders WHERE user_id=? ORDER BY id DESC LIMIT 50').all(c.user.id)
    .filter((o) => AD_OPEN.includes(o.status) || !(hideMs > 0 && t - o.updated_at >= hideMs)); // closed orders disappear after N days
  return { items: rows.slice(0, 20).map(adOrderOut) };
};
function readAdOrderFields(b) {
  const kind = ['channel', 'group'].includes(b.kind) ? b.kind : fail(400, 'BAD_KIND');
  const qty = b.qty; if (!Number.isSafeInteger(qty) || qty < SETTINGS.orderMin || qty > 1e6) fail(400, 'BAD_QTY');
  return { kind, qty, link: adOrderLink(b.link), note: String(b.note || '').trim().slice(0, 300), contact: adContact(b.contact), price: Math.round(qty * SETTINGS.orderUnit * 100) / 100 };
}
H_.adOrderEdit = (c) => tx(() => {
  const o = q('SELECT * FROM ad_orders WHERE id=? AND user_id=?').get(+c.params.id, c.user.id); if (!o) fail(404, 'NOT_FOUND');
  if (o.status !== 'new') fail(409, 'ORDER_LOCKED'); // once the admin has started working on it, changes go through support
  const f = readAdOrderFields(c.body);
  q('UPDATE ad_orders SET kind=?,link=?,qty=?,price=?,note=?,contact=?,updated_at=? WHERE id=?').run(f.kind, f.link, f.qty, f.price, f.note, f.contact, now(), o.id);
  queueMicrotask(() => cfg.adminIds.forEach((a) => notify(a, `✏️ سفارش #${o.id} ویرایش شد\n${f.link} · ${f.qty.toLocaleString('en-US')}`)));
  return { ok: true, price: f.price };
});
H_.adOrderCancel = (c) => tx(() => {
  const o = q('SELECT * FROM ad_orders WHERE id=? AND user_id=?').get(+c.params.id, c.user.id); if (!o) fail(404, 'NOT_FOUND');
  if (!AD_USER_CANCEL.includes(o.status)) fail(409, 'ORDER_LOCKED');
  q("UPDATE ad_orders SET status='cancelled', updated_at=? WHERE id=?").run(now(), o.id);
  queueMicrotask(() => cfg.adminIds.forEach((a) => notify(a, `🚫 سفارش #${o.id} توسط کاربر لغو شد\n${o.link} · ${o.qty.toLocaleString('en-US')}`)));
  return { ok: true };
});
/** turn an ad order into a subscribe task: channel/target/owner are taken from the order, the admin picks reward + stay */
H_.adminAdOrderTask = (c) => {
  const o = q('SELECT * FROM ad_orders WHERE id=?').get(+c.params.id); if (!o) fail(404, 'NOT_FOUND');
  if (o.task_key && TASKS[o.task_key]) fail(409, 'ALREADY_CREATED');
  const m = /^@([A-Za-z][A-Za-z0-9_]{3,31})$/.exec(o.link); if (!m) fail(400, 'PRIVATE_LINK'); // private invite links cannot be membership-checked
  const r = H_.adminTaskCreate({ ...c, body: { type: 'sub', channel: '@' + m[1], url: 'https://t.me/' + m[1], reward_m: c.body.reward_m, reward_type: c.body.reward_type || 'stars', orderTarget: o.qty, orderPrice: Math.round(o.price / o.qty * 1e4) / 1e4, orderPaid: ['paid', 'running'].includes(o.status) ? o.price : 0, orderStay: c.body.stay || 0, ownerTg: String(o.user_id), enabled: true } });
  q("UPDATE ad_orders SET task_key=?, status='running', updated_at=? WHERE id=?").run(r.key, now(), o.id);
  notify(o.user_id, `📣 Ad order #${o.id}: ${AD_STATUS_TXT.running}`);
  return { ok: true, key: r.key };
};
H_.adminAdOrders = (c) => {
  const st = c.query.get('status') || 'open';
  const where = st === 'all' ? '' : st === 'open' ? `WHERE o.status IN (${AD_OPEN_SQL})` : AD_STATUS.includes(st) ? `WHERE o.status='${st}'` : '';
  const items = q(`SELECT o.*, u.username, u.first_name FROM ad_orders o JOIN users u ON u.id=o.user_id ${where} ORDER BY o.id DESC LIMIT 200`).all();
  return { items, newCount: q("SELECT COUNT(*) c FROM ad_orders WHERE status='new'").get().c };
};
H_.adminAdOrderUpdate = (c) => {
  const id = +c.params.id; const o = q('SELECT * FROM ad_orders WHERE id=?').get(id); if (!o) fail(404, 'NOT_FOUND');
  const status = c.body.status !== undefined ? String(c.body.status) : o.status; if (!AD_STATUS.includes(status)) fail(400, 'BAD_ACTION');
  const adminNote = c.body.adminNote !== undefined ? String(c.body.adminNote).trim().slice(0, 300) : o.admin_note;
  let price = o.price; if (c.body.price !== undefined) { const n = Number(c.body.price); if (!Number.isFinite(n) || n < 0 || n > 1e7) fail(400, 'BAD_AMOUNT'); price = Math.round(n * 100) / 100; }
  let txid = o.txid; if (c.body.txid !== undefined) {
    txid = String(c.body.txid).trim(); if (txid && !/^[A-Za-z0-9]{8,100}$/.test(txid)) fail(400, 'BAD_TXID');
    if (txid && q('SELECT 1 FROM ad_orders WHERE txid=? AND id<>?').get(txid, id)) fail(409, 'DUPLICATE_TXID'); // the same payment cannot fund two orders
  }
  q('UPDATE ad_orders SET status=?, admin_note=?, price=?, txid=?, updated_at=? WHERE id=?').run(status, adminNote, price, txid, now(), id);
  logAdmin('adorder_' + status, String(id), `user ${o.user_id}, ${o.qty} → ${o.link}`.slice(0, 200));
  if (status !== o.status && AD_STATUS_TXT[status]) notify(o.user_id, `📣 Ad order #${id}: ${AD_STATUS_TXT[status]}${adminNote ? '\\n' + adminNote : ''}`);
  return { ok: true };
};
H_.league = (c) => {
  const t = now(); const ws = weekStart(t);
  const rows = q(`SELECT l.user_id id, SUM(l.amount) s, u.first_name name FROM ledger l JOIN users u ON u.id=l.user_id
                  WHERE l.created_at>=? AND l.kind IN (${EARN_IN}) AND u.banned=0 GROUP BY l.user_id ORDER BY s DESC, MIN(l.id) ASC LIMIT 10`).all(ws);
  const me = weeklyRank(c.user.id, t);
  return {
    weekEndsAt: ws + 7 * 24 * H,
    top: rows.map((r, i) => ({ rank: i + 1, name: r.id === c.user.id ? r.name : mask(r.name), score: r.s, me: r.id === c.user.id })),
    me, prizes: RULES.leaguePrizes,
  };
};

// ───────────────────────── admin ─────────────────────────
function logAdmin(action, target, detail) { q('INSERT INTO admin_log(at,action,target,detail) VALUES(?,?,?,?)').run(now(), action, target || null, detail || null); }
H_.adminWithdrawals = (c) => {
  const st = c.query.get('status') || 'pending';
  const where = st === 'all' ? '' : 'WHERE w.status=?';
  const sql = `SELECT w.*, u.username, u.first_name, u.balance, u.flagged, u.banned FROM withdrawals w JOIN users u ON u.id=w.user_id ${where} ORDER BY w.id ${st === 'pending' ? 'ASC' : 'DESC'} LIMIT 200`;
  const items = (st === 'all' ? q(sql).all() : q(sql).all(st)).map((w) => ({ ...w, pay_url: payUrl(w) }));
  return { items };
};
H_.adminWithdrawalAction = (c) => {
  const id = +c.params.id; const action = c.body.action;
  if (!['approve', 'reject'].includes(action)) fail(400, 'BAD_ACTION');
  const w = tx(() => {
    const row = q('SELECT * FROM withdrawals WHERE id=?').get(id);
    if (!row) fail(404, 'NOT_FOUND');
    if (row.status !== 'pending') fail(409, 'ALREADY_DONE');
    const status = action === 'approve' ? 'approved' : 'rejected';
    q('UPDATE withdrawals SET status=?, note=?, updated_at=? WHERE id=?').run(status, String(c.body.note || '').slice(0, 200), now(), id);
    if (status === 'rejected') credit(row.user_id, 'refund', row.amount, String(id)); // refund (not counted as earning)
    return { ...row, status };
  });
  logAdmin('withdrawal_' + w.status, String(w.id), `user ${w.user_id}, ${w.amount / 1000} ⭐`);
  notify(w.user_id, w.status === 'approved' ? `✅ Your withdrawal #${w.id} (${w.amount / 1000} ⭐) was approved.` : `❌ Your withdrawal #${w.id} was rejected and ${w.amount / 1000} ⭐ returned to your balance.`);
  return { ok: true, status: w.status };
};
H_.adminBan = (c) => {
  const id = +c.params.id; const banned = c.body.banned ? 1 : 0;
  const r = q('UPDATE users SET banned=? WHERE id=?').run(banned, id);
  if (!r.changes) fail(404, 'NOT_FOUND');
  logAdmin(banned ? 'ban' : 'unban', String(id));
  return { ok: true, banned };
};
H_.adminStats = () => {
  const t = now(); const day = 24 * H; const d0 = new Date(t); const midnight = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), d0.getUTCDate());
  const since = midnight - 13 * day;
  const series = {};
  const put = (rows, key) => rows.forEach((r) => { (series[r.d] = series[r.d] || {})[key] = r.v; });
  put(q("SELECT strftime('%Y-%m-%d', created_at/1000,'unixepoch') d, COUNT(*) v FROM users WHERE created_at>=? GROUP BY d").all(since), 'newUsers');
  put(q(`SELECT strftime('%Y-%m-%d', created_at/1000,'unixepoch') d, COUNT(DISTINCT user_id) v FROM ledger WHERE created_at>=? AND kind IN (${EARN_IN}) GROUP BY d`).all(since), 'activeUsers');
  put(q(`SELECT strftime('%Y-%m-%d', created_at/1000,'unixepoch') d, SUM(amount) v FROM ledger WHERE created_at>=? AND kind IN (${EARN_IN}) AND amount>0 GROUP BY d`).all(since), 'earned');
  put(q("SELECT strftime('%Y-%m-%d', created_at/1000,'unixepoch') d, SUM(amount) v FROM withdrawals WHERE created_at>=? GROUP BY d").all(since), 'withdrawn');
  const days = [];
  for (let i = 13; i >= 0; i--) { const k = new Date(midnight - i * day).toISOString().slice(0, 10); days.push({ day: k, newUsers: 0, activeUsers: 0, earned: 0, withdrawn: 0, ...(series[k] || {}) }); }
  return {
    users: q('SELECT COUNT(*) c FROM users').get().c,
    totalBalance: q('SELECT COALESCE(SUM(balance),0) s FROM users').get().s,
    totalDebt: q('SELECT COALESCE(SUM(debt),0) s FROM users').get().s,
    newAdOrders: q("SELECT COUNT(*) c FROM ad_orders WHERE status='new'").get().c,
    pendingWithdrawals: q("SELECT COUNT(*) c, COALESCE(SUM(amount),0) s FROM withdrawals WHERE status='pending'").get(),
    approvedWithdrawals: q("SELECT COUNT(*) c, COALESCE(SUM(amount),0) s FROM withdrawals WHERE status='approved'").get(),
    new24h: q('SELECT COUNT(*) c FROM users WHERE created_at>?').get(t - day).c,
    active24h: q('SELECT COUNT(*) c FROM users WHERE last_seen>?').get(t - day).c,
    backup: backupSvc.status(),
    online15m: q('SELECT COUNT(*) c FROM users WHERE last_seen>?').get(t - 15 * 60000).c,
    banned: q('SELECT COUNT(*) c FROM users WHERE banned=1').get().c,
    flagged: q('SELECT COUNT(*) c FROM users WHERE flagged=1').get().c,
    referred: q('SELECT COUNT(*) c FROM users WHERE referrer_id IS NOT NULL').get().c,
    byKind7d: q('SELECT kind, COUNT(*) n, SUM(amount) total FROM ledger WHERE created_at>? GROUP BY kind ORDER BY total DESC').all(t - 7 * day),
    days, serverTime: t,
  };
};
const userCols = 'id, username, first_name, balance, debt, earned_total, banned, flagged, referrer_id, ref_ads, ref_rewarded, ip, created_at, last_seen';
H_.adminUsers = (c) => {
  const qs = (c.query.get('q') || '').trim().slice(0, 64); const sort = c.query.get('sort') || 'recent';
  const page = Math.max(0, Math.min(10000, +c.query.get('page') || 0)); const per = 25;
  const where = []; const args = [];
  if (qs) {
    if (/^\d{1,15}$/.test(qs)) { where.push('id=?'); args.push(+qs); }
    else {
      const like = '%' + qs.replace(/[\\%_]/g, '\\$&') + '%';
      where.push("(username LIKE ? ESCAPE '\\' OR first_name LIKE ? ESCAPE '\\' OR ip=?)"); args.push(like, like, qs);
    }
  }
  if (c.query.get('banned') === '1') where.push('banned=1');
  if (c.query.get('flagged') === '1') where.push('flagged=1');
  const order = { recent: 'created_at DESC', balance: 'balance DESC', earned: 'earned_total DESC', seen: 'last_seen DESC' }[sort] || 'created_at DESC';
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = q(`SELECT COUNT(*) c FROM users ${w}`).get(...args).c;
  const items = q(`SELECT ${userCols}, (SELECT COUNT(*) FROM users r WHERE r.referrer_id=users.id) refs FROM users ${w} ORDER BY ${order} LIMIT ${per} OFFSET ${page * per}`).all(...args);
  return { items, total, page, per };
};
H_.adminUser = (c) => {
  const id = +c.params.id; const user = q(`SELECT ${userCols}, coins, device_hash, spin_mark, claims_since_captcha, daily_next_at FROM users WHERE id=?`).get(id);
  if (!user) fail(404, 'NOT_FOUND');
  const devices = q('SELECT substr(device_hash,1,10) device, substr(fp_hash,1,10) fp, ip, first_seen FROM devices WHERE user_id=?').all(id);
  const sameDevice = q(`SELECT DISTINCT u.id, u.first_name, u.username, u.banned FROM users u JOIN devices d ON d.user_id=u.id
    WHERE u.id!=? AND d.device_hash IN (SELECT device_hash FROM devices WHERE user_id=? AND device_hash!='')`).all(id, id);
  const sameIp = user.ip ? q('SELECT id, first_name, username, banned FROM users WHERE ip=? AND id!=? LIMIT 20').all(user.ip, id) : [];
  return {
    user: { ...user, device_hash: undefined },
    referrer: user.referrer_id ? q('SELECT id, first_name, username FROM users WHERE id=?').get(user.referrer_id) || null : null,
    referrals: q('SELECT id, first_name, username, ref_ads, ref_rewarded, created_at FROM users WHERE referrer_id=? ORDER BY created_at DESC LIMIT 100').all(id),
    ledger: q('SELECT id, kind, amount, ref, created_at FROM ledger WHERE user_id=? ORDER BY id DESC LIMIT 150').all(id),
    totals: q('SELECT kind, COUNT(*) n, SUM(amount) total FROM ledger WHERE user_id=? GROUP BY kind').all(id),
    withdrawals: q('SELECT id, amount, type, status, note, created_at FROM withdrawals WHERE user_id=? ORDER BY id DESC LIMIT 50').all(id),
    tasks: q('SELECT task, count, reset_at, done, last_claim_at FROM task_limits WHERE user_id=?').all(id),
    devices, sameDevice, sameIp,
  };
};
H_.adminActivity = (c) => {
  const kind = (c.query.get('kind') || '').replace(/[^a-z_]/g, '');
  const rows = q(`SELECT l.id, l.user_id, u.first_name, u.username, l.kind, l.amount, l.ref, l.created_at FROM ledger l JOIN users u ON u.id=l.user_id WHERE l.hidden=0 ${kind ? 'AND l.kind=?' : ''} ORDER BY l.id DESC LIMIT 150`);
  return { items: kind ? rows.all(kind) : rows.all() };
};
// ───────────────────────── admin: ads & channel tasks ─────────────────────────
const isHttps = (u) => typeof u === 'string' && u.length <= 500 && /^https:\/\/[^\s]+$/i.test(u);
const CHANNEL_RE = /^(@[A-Za-z][A-Za-z0-9_]{3,31}|-100\d{5,15})$/;
/** members delivered so far for a channel order (every paid subscribe claim counts, even if the user leaves later) */
const orderDone = (key) => q("SELECT (SELECT COUNT(*) FROM ledger WHERE kind='sub' AND ref=?) + (SELECT COUNT(*) FROM coin_ledger WHERE kind='sub' AND ref=?) n").get(key, key).n;
/** members of this channel that joined through the app and are still in it (checked by the periodic re-check) */
const orderKept = (key) => q('SELECT COUNT(*) n FROM task_limits WHERE task=? AND done=1').get(key).n;
/** order progress: with a minimum stay only members who are still in the channel count; without one every paid claim counts */
const fmtStayFa = (h) => (h % 24 === 0 ? `${h / 24} روز` : `${h} ساعت`);
const fmtStayEn = (h) => (h % 24 === 0 ? `${h / 24} day${h === 24 ? '' : 's'}` : `${h} hour${h === 1 ? '' : 's'}`);
const orderProgress = (key, d) => (d.orderStay > 0 ? orderKept(key) : orderDone(key));
const DAY = 86400000;
/** a channel order that reached its target switches itself off and tells the admins; with a minimum stay it reopens if members leave before the stay is over */
function checkOrder(key) {
  const d = TASKS[key]; if (!d || d.type !== 'sub' || !d.orderTarget) return;
  const prog = orderProgress(key, d);
  if (d.enabled && prog >= d.orderTarget) {
    d.enabled = false; if (d.orderStay > 0) { d.orderDoneAt = now(); d.orderFinal = false; }
    persistTask(key); logAdmin('order_done', key, `${prog}/${d.orderTarget} ${d.channel}`);
    queueMicrotask(() => cfg.adminIds.forEach((a) => notify(a, `✅ سفارش عضو کامل شد: ${d.channel} — ${prog}/${d.orderTarget}\nتسک خودکار خاموش شد. درآمد: ${(Math.round(Math.min(prog, d.orderTarget) * d.orderPrice * 100) / 100).toLocaleString('en-US')} USDT${d.orderStay > 0 ? `\nبررسی ماندگاری تا ${d.orderStay} روز ادامه دارد.` : ''}`)));
  } else if (!d.enabled && d.orderStay > 0 && d.orderDoneAt && !d.orderFinal && prog < d.orderTarget) {
    d.enabled = true; d.orderDoneAt = 0; persistTask(key); logAdmin('order_reopen', key, `${prog}/${d.orderTarget} ${d.channel}`);
    queueMicrotask(() => cfg.adminIds.forEach((a) => notify(a, `⚠️ ${d.channel}: عضوی کانال را ترک کرد (${prog}/${d.orderTarget}). تسک دوباره باز شد تا تعداد ماندگار کامل شود.`)));
  }
}
/** after the stay period ends the order is final: no more re-checks */
function finishStay(key) {
  const d = TASKS[key]; if (!d || d.enabled || !(d.orderStay > 0) || !d.orderDoneAt || d.orderFinal || now() < d.orderDoneAt + d.orderStay * H) return;
  d.orderFinal = true; persistTask(key); const kept = orderKept(key); logAdmin('order_final', key, `${kept}/${d.orderTarget} ${d.channel}`);
  queueMicrotask(() => cfg.adminIds.forEach((a) => notify(a, `🏁 ماندگاری ${d.channel} (${fmtStayFa(d.orderStay)}) کامل شد: ${kept}/${d.orderTarget} عضو هنوز در کانال هستند.`)));
}
const persistTask = (key) => {
  const d = TASKS[key];
  q(`INSERT INTO tasks(key,type,reward,url,channel,click,postback,enabled,sort,updated_at,reward_type,max_count,window_h,order_target,order_price,order_paid,order_owner,order_token,order_stay,order_done_at,order_final,title,descr,owner_tg) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(key) DO UPDATE SET order_target=excluded.order_target,order_price=excluded.order_price,order_paid=excluded.order_paid,order_owner=excluded.order_owner,order_token=excluded.order_token,order_stay=excluded.order_stay,order_done_at=excluded.order_done_at,order_final=excluded.order_final,title=excluded.title,descr=excluded.descr,owner_tg=excluded.owner_tg,max_count=excluded.max_count,window_h=excluded.window_h,reward=excluded.reward,reward_type=excluded.reward_type,url=excluded.url,channel=excluded.channel,click=excluded.click,postback=excluded.postback,enabled=excluded.enabled,updated_at=excluded.updated_at`)
    .run(key, d.type, d.reward, d.url, d.channel, d.click ? 1 : 0, d.postback ? 1 : 0, d.enabled ? 1 : 0, Number(key.replace(/\D/g, '')) || 0, now(), d.rewardType === 'coins' ? 'coins' : 'stars', d.maxCount || 0, d.windowH || 0, d.orderTarget || 0, d.orderPrice || 0, d.orderPaid || 0, d.orderOwner || '', d.orderToken || '', d.orderStay || 0, d.orderDoneAt || 0, d.orderFinal ? 1 : 0, d.title || '', d.descr || '', d.ownerTg || 0);
};
function tadsHookUrl(req) {
  if (!TADS.secret) { TADS.secret = crypto.randomBytes(16).toString('hex'); saveSetting('tadsSecret', TADS.secret); }
  const base = baseUrl(req).replace(/^http:\/\/(?!localhost|127\.|\[::1\])/, 'https://'); // public hosts are always https (a POST would be lost on an http→https redirect)
  return `${base}/api/tads/${TADS.secret}`;
}
/** read-only progress of a channel order, for the channel owner (private link with a random token) */
H_.orderPublic = (c) => {
  const ent = Object.entries(TASKS).find(([, d]) => d.type === 'sub' && d.orderToken && safeEq(d.orderToken, c.params.token));
  if (!ent) fail(404, 'NOT_FOUND');
  return orderInfo(...ent);
};
const orderInfo = (key, d) => {
  const done = orderProgress(key, d);
  return { channel: d.channel, target: d.orderTarget, done: Math.min(done, d.orderTarget || done), active: d.enabled && !(d.orderTarget && done >= d.orderTarget), complete: !!d.orderTarget && done >= d.orderTarget, stayHours: d.orderStay || 0, stayEndsAt: d.orderStay > 0 && d.orderDoneAt ? d.orderDoneAt + d.orderStay * H : 0, stayFinal: !!d.orderFinal, at: now() };
};
H_.myChannelOrders = (c) => ({ items: Object.entries(TASKS).filter(([, d]) => d.type === 'sub' && d.ownerTg && d.ownerTg === c.user.id).map(([k, d]) => orderInfo(k, d)) });
H_.adminTasks = (c) => {
  const t = now();
  const claims = Object.fromEntries(q("SELECT ref, COUNT(*) n, COALESCE(SUM(amount),0) paid, COALESCE(SUM(CASE WHEN created_at>? THEN 1 ELSE 0 END),0) n24 FROM ledger WHERE kind IN ('ad','sub') GROUP BY ref").all(t - 24 * H).map((r) => [r.ref, r]));
  const sess = Object.fromEntries(q('SELECT task, COUNT(*) n, COALESCE(SUM(clicked),0) c FROM sessions WHERE used=1 GROUP BY task').all().map((r) => [r.task, r]));
  const subs = Object.fromEntries(q('SELECT task, COUNT(*) n FROM task_limits WHERE done=1 GROUP BY task').all().map((r) => [r.task, r.n]));
  const coinClaims = Object.fromEntries(q("SELECT ref, COUNT(*) n, COALESCE(SUM(amount),0) paid, COALESCE(SUM(CASE WHEN created_at>? THEN 1 ELSE 0 END),0) n24 FROM coin_ledger WHERE kind IN ('ad','sub') GROUP BY ref").all(t - 24 * H).map((r) => [r.ref, r]));
  Object.assign(claims, coinClaims); // coin ads are tracked in coin_ledger (key names never collide with star ads)
  const items = Object.entries(TASKS).map(([key, d]) => ({
    key, ...d, ownerTgName: d.ownerTg ? (() => { const o = q('SELECT username, first_name FROM users WHERE id=?').get(d.ownerTg); return o ? (o.username ? '@' + o.username : o.first_name || '') : ''; })() : '', claims: (claims[key] || {}).n || 0, claims24: (claims[key] || {}).n24 || 0, paid: (claims[key] || {}).paid || 0,
    orderDone: d.type === 'sub' ? orderDone(key) : 0, orderKept: d.type === 'sub' && d.orderStay > 0 ? orderKept(key) : 0, sessions24: (sess[key] || {}).n || 0, clicks24: (sess[key] || {}).c || 0, subscribed: subs[key] || 0, img: d.type === 'sub' ? imgVer('task-' + key) : 0,
  }));
  return {
    botLink: cfg.botUsername ? `https://t.me/${cfg.botUsername}?startapp=o_` : '',
    items, settings: { spinAdUrl: SETTINGS.spinAdUrl, subRecheckMin: Math.round(RULES.subRecheckSec / 60), perTaskLimit: RULES.perTaskLimit, windowH: Math.round(RULES.windowMs / H), hideDoneH: RULES.hideDoneH, annChannel: SETTINGS.annChannel, annChannelOn: SETTINGS.annChannelOn, annChannelLang: SETTINGS.annChannelLang, annLeagueOn: SETTINGS.annLeagueOn, annLotteryOn: SETTINGS.annLotteryOn, annWdOn: SETTINGS.annWdOn, annWdHour: SETTINGS.annWdHour, annWdMin: SETTINGS.annWdMin, annQuietFrom: SETTINGS.annQuietFrom, annQuietTo: SETTINGS.annQuietTo, annCap: SETTINGS.annCap, annSilent: SETTINGS.annSilent, refAdsNeeded: RULES.refAdsNeeded, refMinAds: RULES.refMinAds, refBonus: RULES.refBonus, refPct: RULES.refPct, payUrlStars: SETTINGS.payUrlStars, payUrlGift: SETTINGS.payUrlGift,
      adsg: { ...ADSG }, giga: { ...GIGA }, notif: { ...NOTIF, stat: NSTAT }, streak: { ...STREAK }, orderUrl: SETTINGS.orderUrl, orderIntro: SETTINGS.orderIntro, orderPrices: SETTINGS.orderPrices, orderUnit: SETTINGS.orderUnit, orderMin: SETTINGS.orderMin, orderHideDays: SETTINGS.orderHideDays, supportUrl: SETTINGS.supportUrl, payEtaH: SETTINGS.payEtaH, faq: SETTINGS.faq, tadsId: TADS.id, tadsCoins: TADS.coins, tadsCooldown: TADS.cooldownSec, tadsDaily: TADS.daily, tadsDebug: TADS.debug, tadsTest: TADS.test, payGift: PAYOUT.on.gift, payBalance: PAYOUT.on.balance, payCrypto: PAYOUT.on.crypto, cryptoRate: PAYOUT.rate, cryptoMinUsd: PAYOUT.minUsd, tadsHookUrl: tadsHookUrl(c.req) }, botConfigured: !!cfg.botToken,
    postbackTemplate: cfg.postbackSecret ? `${baseUrl(c.req)}/api/postback?secret=${cfg.postbackSecret}&sid={sid}` : '',
  };
};
function readTaskFields(b, cur) {
  const out = { ...cur };
  if (b.reward_type !== undefined) {
    if (!['stars', 'coins'].includes(b.reward_type) || false) fail(400, 'BAD_AMOUNT');
    if (b.reward_type !== (cur.rewardType || 'stars') && b.reward_m === undefined) fail(400, 'BAD_AMOUNT'); // units change → a new amount is required
    out.rewardType = b.reward_type;
  }
  if (b.reward_m !== undefined) {
    const coins = out.rewardType === 'coins'; // coins are whole numbers (1 = 1 🪙), stars are milli-stars
    if (!Number.isSafeInteger(b.reward_m) || b.reward_m < 1 || b.reward_m > (coins ? 10000 : 1e7)) fail(400, 'BAD_AMOUNT'); out.reward = b.reward_m;
  }
  if (b.url !== undefined) { const u = String(b.url).trim(); if (u && !isHttps(u)) fail(400, 'BAD_URL'); out.url = u; }
  if (b.ownerTg !== undefined) { // numeric Telegram id, or @username of someone who has already opened the app
    const v = String(b.ownerTg).trim().replace(/^@/, '');
    if (!v) out.ownerTg = 0;
    else if (/^\d{1,15}$/.test(v)) out.ownerTg = +v;
    else { const r = q('SELECT id FROM users WHERE lower(username)=lower(?)').get(v); if (!r) fail(404, 'USER_NOT_FOUND'); out.ownerTg = r.id; }
  }
  if (b.title !== undefined) out.title = String(b.title).trim().slice(0, 40);
  if (b.descr !== undefined) out.descr = String(b.descr).trim().slice(0, 160);
  if (b.enabled !== undefined) { out.enabled = !!b.enabled; if (out.enabled) { out.orderDoneAt = 0; out.orderFinal = false; } } // switching a task on by hand restarts its stay window
  if (out.type === 'ad') {
    if (b.maxCount !== undefined) { if (!Number.isSafeInteger(b.maxCount) || b.maxCount < 0 || b.maxCount > 1000) fail(400, 'BAD_AMOUNT'); out.maxCount = b.maxCount; }
    if (b.windowH !== undefined) { if (!Number.isSafeInteger(b.windowH) || b.windowH < 0 || b.windowH > 720) fail(400, 'BAD_AMOUNT'); out.windowH = b.windowH; }
    if (b.click !== undefined) out.click = !!b.click;
    if (b.postback !== undefined) out.postback = !!b.postback;
    if (out.postback && !cfg.postbackSecret) fail(400, 'NO_POSTBACK_SECRET');
  } else { out.click = false; out.postback = false; }
  if (out.type === 'sub') { // channel order: target members, price per member (USDT), owner note, amount received so far
    const num = (v, max) => { if (!Number.isSafeInteger(v) || v < 0 || v > max) fail(400, 'BAD_AMOUNT'); return v; };
    const usdt = (v, max) => { if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > max) fail(400, 'BAD_AMOUNT'); return Math.round(v * 1e4) / 1e4; }; // USDT, 4 decimals
    if (b.orderTarget !== undefined) out.orderTarget = num(b.orderTarget, 1e6);
    if (b.orderPrice !== undefined) out.orderPrice = usdt(b.orderPrice, 1000);
    if (b.orderPaid !== undefined) out.orderPaid = usdt(b.orderPaid, 1e7);
    if (b.orderStay !== undefined) { out.orderStay = num(b.orderStay, 8760); if (!out.orderStay) { out.orderDoneAt = 0; out.orderFinal = false; } }
    if (b.orderOwner !== undefined) out.orderOwner = String(b.orderOwner).trim().slice(0, 80);
    if ((out.orderTarget > 0 && !out.orderToken) || b.orderRegen) out.orderToken = crypto.randomBytes(12).toString('hex'); // private progress link for the channel owner
  }
  if (out.type === 'ad' && out.enabled && !out.url) fail(400, 'BAD_URL');
  return out;
}
H_.adminTaskCreate = (c) => tx(() => {
  const type = c.body.type; if (!['ad', 'sub'].includes(type)) fail(400, 'BAD_TASK');
  let channel = '';
  if (type === 'sub') {
    channel = String(c.body.channel || '').trim(); if (!CHANNEL_RE.test(channel)) fail(400, 'BAD_CHANNEL');
    if (Object.values(TASKS).some((d) => d.type === 'sub' && d.channel.toLowerCase() === channel.toLowerCase())) fail(409, 'DUPLICATE');
    if (!isHttps(String(c.body.url || '').trim())) fail(400, 'BAD_URL');
  }
  const base = { type, reward: 0, rewardType: 'stars', url: '', channel, click: false, postback: false, enabled: true, maxCount: 0, windowH: 0, orderTarget: 0, orderPrice: 0, orderPaid: 0, orderOwner: '', orderToken: '', orderStay: 0, orderDoneAt: 0, orderFinal: false, title: '', descr: '', ownerTg: 0 };
  if (c.body.reward_m === undefined) fail(400, 'BAD_AMOUNT');
  const d = readTaskFields(c.body, base);
  const used = [...Object.keys(TASKS), ...q('SELECT DISTINCT task FROM task_limits WHERE task LIKE ?').all(type + '%').map((r) => r.task)];
  const key = type + (Math.max(0, ...used.filter((k) => k.startsWith(type)).map((k) => +k.slice(type.length) || 0)) + 1); // never reuse an old key (its history stays separate)
  TASKS[key] = d; persistTask(key);
  logAdmin('task_create', key, `${type} ${d.rewardType === 'coins' ? d.reward + ' coins' : d.reward / 1000 + ' ⭐'} ${d.channel || d.url}`.slice(0, 200));
  if (type === 'sub' && d.enabled) queueMicrotask(() => { broadcastNewSub(key, d); postTaskToChannel('sub', d.title || d.channel, d.rewardType === 'coins' ? `${d.reward} 🪙` : `${d.reward / 1000} ⭐`, d.descr); });
  return { ok: true, key };
});
H_.adminTaskUpdate = (c) => tx(() => {
  const key = c.params.key; const cur = TASKS[key]; if (!cur) fail(404, 'NOT_FOUND');
  if (cur.channel && c.body.channel !== undefined && String(c.body.channel).trim() !== cur.channel) fail(400, 'CHANNEL_LOCKED'); // changing it would make the re-check punish everyone who joined the old channel
  const d = readTaskFields(c.body, cur); TASKS[key] = d; persistTask(key);
  logAdmin('task_update', key, JSON.stringify({ reward: d.rewardType === 'coins' ? d.reward + ' coins' : d.reward / 1000, url: d.url, enabled: d.enabled, click: d.click, postback: d.postback }).slice(0, 200));
  return { ok: true };
});
H_.adminTaskDelete = (c) => tx(() => {
  const key = c.params.key; if (!TASKS[key]) fail(404, 'NOT_FOUND');
  delete TASKS[key]; q('DELETE FROM tasks WHERE key=?').run(key); q('DELETE FROM images WHERE id=?').run('task-' + key); q('DELETE FROM sessions WHERE task=? AND used=0').run(key);
  logAdmin('task_delete', key); return { ok: true };
});

// ───────────────────────── images (channel banners / partner icons) + partner apps ─────────────────────────
const IMG_MAX = 200 * 1024;
const imgVer = (id) => { const r = q('SELECT updated_at u FROM images WHERE id=?').get(id); return r ? r.u : 0; };
function readImage(body) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+\/=]+)$/.exec(String(body.data || ''));
  if (!m) fail(400, 'BAD_IMAGE');
  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length || buf.length > IMG_MAX) fail(400, 'IMAGE_TOO_LARGE');
  const ok = (m[1] === 'image/jpeg' && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)
    || (m[1] === 'image/png' && buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])))
    || (m[1] === 'image/webp' && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP');
  if (!ok) fail(400, 'BAD_IMAGE');
  return { mime: m[1], buf };
}
function saveImage(id, body) {
  if (body.remove) { q('DELETE FROM images WHERE id=?').run(id); return 0; }
  const { mime, buf } = readImage(body); const t = now();
  q('INSERT INTO images(id,mime,data,updated_at) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET mime=excluded.mime,data=excluded.data,updated_at=excluded.updated_at').run(id, mime, buf, t);
  return t;
}
H_.adminTaskImage = (c) => tx(() => {
  const key = c.params.key; if (!TASKS[key] || TASKS[key].type !== 'sub') fail(404, 'NOT_FOUND');
  const v = saveImage('task-' + key, c.body); logAdmin(v ? 'task_image' : 'task_image_remove', key); return { ok: true, v };
});
function serveImage(req, res, url) {
  const id = url.pathname.slice(5);
  const r = /^(?:task-[a-z]+\d+|app-\d+)$/.test(id) ? q('SELECT mime, data FROM images WHERE id=?').get(id) : null;
  if (!r) { res.writeHead(404, SEC_HEADERS); return res.end('Not found'); }
  res.writeHead(200, { 'Content-Type': r.mime, 'Cache-Control': 'public, max-age=86400', ...SEC_HEADERS });
  res.end(req.method === 'HEAD' ? undefined : Buffer.from(r.data));
}
const partnerOut = (r) => ({ id: r.id, name: r.name, desc: r.descr, url: r.url, sort: r.sort, enabled: !!r.enabled, clicks: r.clicks, img: imgVer('app-' + r.id), reward: r.reward, rewardType: r.reward_type === 'coins' ? 'coins' : 'stars', claimed: q('SELECT COUNT(*) n FROM partner_claims WHERE partner_id=? AND claimed_at>0').get(r.id).n, minSec: r.min_sec, verify: r.verify === 'postback' ? 'postback' : 'time', secret: r.secret, visits: q('SELECT COUNT(*) n FROM partner_claims WHERE partner_id=? AND visit_secs>0').get(r.id).n });
function readPartner(b, cur) {
  const out = { ...cur };
  if (b.name !== undefined) { out.name = String(b.name).trim().slice(0, 40); }
  if (b.desc !== undefined) out.descr = String(b.desc).trim().slice(0, 120);
  if (b.url !== undefined) { out.url = String(b.url).trim(); if (!isHttps(out.url) || out.url.length > 300) fail(400, 'BAD_URL'); }
  if (b.sort !== undefined) { const n = Number(b.sort); if (!Number.isSafeInteger(n) || n < 0 || n > 999) fail(400, 'BAD_AMOUNT'); out.sort = n; }
  if (b.enabled !== undefined) out.enabled = b.enabled ? 1 : 0;
  if (b.min_sec !== undefined) { const n = Number(b.min_sec); if (!Number.isSafeInteger(n) || n < 0 || n > 600) fail(400, 'BAD_AMOUNT'); out.min_sec = n; }
  if (b.verify !== undefined) out.verify = b.verify === 'postback' ? 'postback' : 'time';
  if (out.verify === 'postback' && (!out.secret || b.regen)) out.secret = crypto.randomBytes(12).toString('hex');
  if (b.reward_type !== undefined) out.reward_type = b.reward_type === 'coins' ? 'coins' : 'stars';
  if (b.reward_m !== undefined) { const n = Number(b.reward_m); if (!Number.isSafeInteger(n) || n < 0 || n > 1e6) fail(400, 'BAD_AMOUNT'); out.reward = n; }
  if (!out.name) fail(400, 'BAD_NAME');
  return out;
}
H_.adminPartners = () => ({ items: q('SELECT * FROM partner_apps ORDER BY sort, id').all().map(partnerOut) });
H_.adminPartnerCreate = (c) => tx(() => {
  if (q('SELECT COUNT(*) n FROM partner_apps').get().n >= 30) fail(400, 'TOO_MANY');
  const d = readPartner(c.body, { name: '', descr: '', url: '', sort: 0, enabled: 1, reward: 0, reward_type: 'stars', min_sec: 30, verify: 'time', secret: '' }); if (!d.url) fail(400, 'BAD_URL');
  const id = Number(q('INSERT INTO partner_apps(name,descr,url,sort,enabled,created_at,reward,reward_type,min_sec,verify,secret) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(d.name, d.descr, d.url, d.sort, d.enabled, now(), d.reward, d.reward_type, d.min_sec, d.verify, d.secret).lastInsertRowid);
  logAdmin('partner_create', String(id), d.name);
  if (d.enabled) queueMicrotask(() => postTaskToChannel('app', d.name, d.reward > 0 ? (d.reward_type === 'coins' ? `${d.reward} 🪙` : `${d.reward / 1000} ⭐`) : '', d.descr));
  return { ok: true, id };
});
H_.adminPartnerUpdate = (c) => tx(() => {
  const cur = q('SELECT * FROM partner_apps WHERE id=?').get(+c.params.id); if (!cur) fail(404, 'NOT_FOUND');
  const d = readPartner(c.body, cur);
  q('UPDATE partner_apps SET name=?,descr=?,url=?,sort=?,enabled=?,reward=?,reward_type=?,min_sec=?,verify=?,secret=? WHERE id=?').run(d.name, d.descr, d.url, d.sort, d.enabled, d.reward, d.reward_type, d.min_sec, d.verify, d.secret, cur.id);
  logAdmin('partner_update', String(cur.id), d.name); return { ok: true };
});
H_.adminPartnerDelete = (c) => tx(() => {
  const id = +c.params.id; if (!q('SELECT 1 FROM partner_apps WHERE id=?').get(id)) fail(404, 'NOT_FOUND');
  q('DELETE FROM partner_apps WHERE id=?').run(id); q('DELETE FROM partner_claims WHERE partner_id=?').run(id); q('DELETE FROM images WHERE id=?').run('app-' + id); logAdmin('partner_delete', String(id)); return { ok: true };
});
H_.adminPartnerImage = (c) => tx(() => {
  const id = +c.params.id; if (!q('SELECT 1 FROM partner_apps WHERE id=?').get(id)) fail(404, 'NOT_FOUND');
  const v = saveImage('app-' + id, c.body); logAdmin(v ? 'partner_image' : 'partner_image_remove', String(id)); return { ok: true, v };
});
H_.partnerClick = (c) => {
  const r = q('SELECT url FROM partner_apps WHERE id=? AND enabled=1').get(+c.params.id); if (!r) fail(404, 'NOT_FOUND');
  q('UPDATE partner_apps SET clicks=clicks+1 WHERE id=?').run(+c.params.id);
  q('INSERT OR IGNORE INTO partner_claims(user_id,partner_id,clicked_at) VALUES(?,?,?)').run(c.user.id, +c.params.id, now()); // first click starts the wait timer
  return { url: r.url, state: buildState(c.user.id) };
};
H_.partnerVisit = (c) => { // S2S: the partner's own app/backend confirms the user stayed `secs` seconds
  const secret = String(c.query.get('secret') || ''); const uid = +c.query.get('uid'); const secs = Math.min(86400, Math.max(0, Math.floor(Number(c.query.get('secs')) || 0)));
  const p = /^[a-f0-9]{24}$/.test(secret) ? q("SELECT id FROM partner_apps WHERE secret=? AND verify='postback'").get(secret) : null;
  if (!p) fail(403, 'FORBIDDEN');
  if (!Number.isSafeInteger(uid) || uid <= 0) return { ok: true, updated: 0 };
  const r = q('UPDATE partner_claims SET visit_secs=MAX(visit_secs,?), visited_at=? WHERE user_id=? AND partner_id=? AND claimed_at=0').run(secs, now(), uid, p.id);
  return { ok: true, updated: r.changes };
};
const ANN_LANGS = ['fa', 'en', 'ar', 'ru'];
const ANN_TYPES = ['info', 'promo', 'warn'];
const ANN_ACTIONS = ['none', 'tab', 'order', 'url'];
const ANN_TABS = ['home', 'partners', 'ref', 'league', 'lottery', 'wheel', 'wallet'];
function annMap(v, max) { const o = {}; for (const l of ANN_LANGS) o[l] = String((v && v[l]) || '').trim().slice(0, max); return o; }
function annClean(b, cur) {
  const type = ANN_TYPES.includes(b.type) ? b.type : 'info';
  const action = ANN_ACTIONS.includes(b.action) ? b.action : 'none';
  const url = String(b.url || '').trim(); if (action === 'url' && !isHttps(url)) fail(400, 'BAD_URL');
  const target = String(b.target || 'home'); if (action === 'tab' && !ANN_TABS.includes(target)) fail(400, 'BAD_ACTION');
  const num = (v) => { const n = Number(v) || 0; if (!Number.isFinite(n) || n < 0) fail(400, 'BAD_AMOUNT'); return Math.floor(n); };
  const out = { on: !!b.on, ver: cur ? cur.ver : 0, type, title: annMap(b.title, 60), text: annMap(b.text, 500), btn: annMap(b.btn, 30), action, target, url: action === 'url' ? url : '', start: num(b.start), end: num(b.end) };
  if (!out.title.en && !out.text.en && !Object.values(out.text).some(Boolean) && !Object.values(out.title).some(Boolean)) fail(400, 'BAD_AMOUNT');
  const sig = (o) => JSON.stringify([o.type, o.title, o.text, o.btn, o.action, o.target, o.url]);
  if (!cur || sig(cur) !== sig(out) || b.resend) out.ver = (cur ? cur.ver : 0) + 1; // new content → everybody sees it once more
  return out;
}
/** the announcements this user should see right now (inside the time window and not closed by them) */
function annFor(uid) {
  const t = now(); const out = {};
  for (const sl of ['popup', 'banner']) {
    const a = ANN[sl]; if (!a || !a.on || (a.start && t < a.start) || (a.end && t >= a.end)) continue;
    const r = q('SELECT closed_at FROM ann_seen WHERE user_id=? AND slot=? AND ver=?').get(uid, sl, a.ver);
    if (r && r.closed_at) continue;
    out[sl] = { ver: a.ver, type: a.type, title: a.title, text: a.text, btn: a.btn, action: a.action, target: a.target, url: a.url };
  }
  return out;
}
const annSlot = (c) => { const sl = c.params.slot; if (!ANN[sl] && !['popup', 'banner'].includes(sl)) fail(404, 'NOT_FOUND'); return sl; };
H_.annSeen = (c) => { const sl = annSlot(c); const a = ANN[sl]; if (!a || c.body.ver !== a.ver) return { ok: true }; q('INSERT OR IGNORE INTO ann_seen(user_id,slot,ver,seen_at) VALUES(?,?,?,?)').run(c.user.id, sl, a.ver, now()); return { ok: true }; };
H_.annClose = (c) => { const sl = annSlot(c); const a = ANN[sl]; if (!a || c.body.ver !== a.ver) return { ok: true }; const t = now(); q('INSERT OR IGNORE INTO ann_seen(user_id,slot,ver,seen_at) VALUES(?,?,?,?)').run(c.user.id, sl, a.ver, t); q('UPDATE ann_seen SET closed_at=? WHERE user_id=? AND slot=? AND ver=?').run(t, c.user.id, sl, a.ver); return { ok: true }; };
H_.adminAnn = () => {
  const stats = {}; for (const sl of ['popup', 'banner']) { const a = ANN[sl]; stats[sl] = a ? q('SELECT COUNT(*) v, COALESCE(SUM(closed_at>0),0) c FROM ann_seen WHERE slot=? AND ver=?').get(sl, a.ver) : { v: 0, c: 0 }; }
  return { popup: ANN.popup, banner: ANN.banner, stats };
};
H_.adminAnnSave = (c) => {
  const sl = c.params.slot; if (!['popup', 'banner'].includes(sl)) fail(404, 'NOT_FOUND');
  const a = annClean(c.body, ANN[sl]); ANN[sl] = a; saveSetting('ann_' + sl, JSON.stringify(a));
  logAdmin('announcement', sl, `${a.on ? 'on' : 'off'} v${a.ver} ${a.title.fa || a.title.en || a.text.en || ''}`.slice(0, 200));
  if (c.body.bot && a.on) queueMicrotask(() => broadcastAnn(a));
  return { ok: true, ver: a.ver };
};
async function broadcastAnn(a) { // also push the message through the bot (only to people who allow bot notifications)
  if (!cfg.botToken) return;
  const ids = q('SELECT id, lang FROM users WHERE banned=0 AND flagged=0 AND notif_off=0 AND last_seen>?').all(now() - 30 * 24 * H);
  let sent = 0;
  for (const u of ids) {
    const l = nl(u.lang); const ttl = a.title[l] || a.title.en || ''; const txt = a.text[l] || a.text.en || '';
    if (!ttl && !txt) continue;
    try { const r = await tg('sendMessage', { chat_id: u.id, text: (ttl ? '📣 ' + ttl + '\n\n' : '') + txt }); if (r && r.ok) sent++; } catch { /* blocked the bot */ }
    await sleep(50);
  }
  logAdmin('announcement_bot', 'send', `sent ${sent}/${ids.length}`);
}
const CHAN_TXT = {
  fa: { newTask: '🆕 تسک جدید', newApp: '🤝 اپ جدید', open: '🚀 باز کردن CAReM', test: 'پیام آزمایشی CAReM', league: '🏆 برندگان لیگ این هفته', leagueNew: 'لیگ جدید شروع شد؛ موفق باشید!', lottery: '🎁 نتیجه قرعه‌کشی جعبه‌های شانس', lotteryNew: 'دوره جدید شروع شد!', consol: 'جایزه تسلی', wdHead: '✅ برداشت‌های ۲۴ ساعت گذشته', people: 'نفر', gift: 'هدیه', balance: 'بالانس', crypto: 'ارز دیجیتال', max: 'بیشترین' },
  en: { newTask: '🆕 New task', newApp: '🤝 New app', open: '🚀 Open CAReM', test: 'CAReM test post', league: '🏆 This week’s league winners', leagueNew: 'A new league has started — good luck!', lottery: '🎁 Lucky boxes draw results', lotteryNew: 'A new round has started!', consol: 'Consolation prizes', wdHead: '✅ Withdrawals in the last 24 hours', people: 'people', gift: 'Gift', balance: 'Balance', crypto: 'Crypto', max: 'Largest' },
  ar: { newTask: '🆕 مهمة جديدة', newApp: '🤝 تطبيق جديد', open: '🚀 افتح CAReM', test: 'رسالة تجريبية من CAReM', league: '🏆 فائزو دوري هذا الأسبوع', leagueNew: 'بدأ دوري جديد — بالتوفيق!', lottery: '🎁 نتائج سحب الصناديق', lotteryNew: 'بدأت جولة جديدة!', consol: 'جوائز التعزية', wdHead: '✅ السحوبات خلال آخر 24 ساعة', people: 'شخص', gift: 'هدية', balance: 'رصيد', crypto: 'عملات رقمية', max: 'الأكبر' },
  ru: { newTask: '🆕 Новое задание', newApp: '🤝 Новое приложение', open: '🚀 Открыть CAReM', test: 'Тестовое сообщение CAReM', league: '🏆 Победители лиги этой недели', leagueNew: 'Началась новая лига — удачи!', lottery: '🎁 Итоги розыгрыша коробок', lotteryNew: 'Начался новый раунд!', consol: 'Утешительные призы', wdHead: '✅ Выводы за последние 24 часа', people: 'чел.', gift: 'Подарок', balance: 'Баланс', crypto: 'Крипто', max: 'Максимум' },
};
const chanTxt = (k) => SETTINGS.annChannelLang.split('+').map((l) => CHAN_TXT[l][k]).join(' / ');
/** announce a new task in the project's own channel (the bot must be an admin there with the "Post messages" right) */
async function postToChannel(text, opts = {}) {
  if (!cfg.botToken || !SETTINGS.annChannel) return false;
  const body = { chat_id: SETTINGS.annChannel, text, disable_web_page_preview: true, disable_notification: !!opts.silent };
  if (cfg.botUsername) body.reply_markup = { inline_keyboard: [[{ text: opts.btn || chanTxt('open'), url: `https://t.me/${cfg.botUsername}/app` }]] };
  try { const r = await tg('sendMessage', body); if (!r || !r.ok) throw new Error((r && r.description) || 'failed'); return true; } catch (e) { logAdmin('announce_channel_failed', SETTINGS.annChannel, String(e.message).slice(0, 150)); return false; }
}
// ---- automatic channel posts: queued, with quiet hours, a daily cap for task posts and silent delivery ----
const chanBlock = (fn) => SETTINGS.annChannelLang.split('+').map(fn).join('\n\n———\n\n');
const maskName = (n) => { const t = [...String(n || '').trim()]; return (t.slice(0, 2).join('') || 'U') + '***'; };
function tehranNow() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tehran', hour: 'numeric', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const g = (t) => parts.find((x) => x.type === t).value; return { hour: +g('hour') % 24, day: `${g('year')}-${g('month')}-${g('day')}` };
}
function inQuiet() {
  const a = SETTINGS.annQuietFrom, b = SETTINGS.annQuietTo; if (a === b) return false;
  const h = tehranNow().hour; return a < b ? h >= a && h < b : h >= a || h < b;
}
function chanPost(kind, text) {
  if (!SETTINGS.annChannelOn || !SETTINGS.annChannel) return;
  q('INSERT INTO chan_queue(kind,text,created_at,btn) VALUES(?,?,?,?)').run(kind, text, now(), chanTxt('open'));
  flushChan();
}
let chanFlushing = false;
async function flushChan() {
  if (chanFlushing || !cfg.botToken || !SETTINGS.annChannel) return; chanFlushing = true;
  try {
    q('DELETE FROM chan_queue WHERE created_at<?').run(now() - 12 * H); // a stale announcement is worse than none
    q('DELETE FROM chan_log WHERE sent_at<?').run(now() - 24 * H);
    if (inQuiet()) return;
    let first = true;
    for (;;) { // re-read the queue every round so posts added while we are sending are picked up too
      const capped = SETTINGS.annCap > 0 && q("SELECT COUNT(*) c FROM chan_log WHERE kind='task'").get().c >= SETTINGS.annCap;
      const r = q(`SELECT * FROM chan_queue ${capped ? "WHERE kind<>'task'" : ''} ORDER BY id LIMIT 1`).get(); if (!r) break;
      if (!first) await sleep(1100); first = false; // stay below Telegram's per-chat rate limit
      q('DELETE FROM chan_queue WHERE id=?').run(r.id);
      if (await postToChannel(r.text, { silent: SETTINGS.annSilent, btn: r.btn })) q('INSERT INTO chan_log(sent_at,kind) VALUES(?,?)').run(now(), r.kind);
    }
  } catch (e) { log('channel flush error', e.message); } finally { chanFlushing = false; }
}
function postTaskToChannel(kind, name, reward, descr) {
  chanPost('task', chanBlock((l) => {
    const lines = [CHAN_TXT[l][kind === 'app' ? 'newApp' : 'newTask'], '', String(name || '')];
    if (descr) lines.push(String(descr));
    if (reward) lines.push('', `🎁 ${reward}`);
    return lines.join('\n');
  }));
}
const starTxt = (m) => `${+(m / 1000).toFixed(3)} ⭐`;
function postLeagueToChannel(week, winners) { // winners: [{ id, name, prize }]
  if (!SETTINGS.annLeagueOn || !winners.length) return;
  const medals = ['🥇', '🥈', '🥉'];
  chanPost('league', chanBlock((l) => [CHAN_TXT[l].league, ...winners.map((w, i) => `${medals[i] || '🏅'} ${maskName(w.name)} — ${starTxt(w.prize)}`), '', CHAN_TXT[l].leagueNew].join('\n')));
}
function postLotteryToChannel(evId) {
  if (!SETTINGS.annLotteryOn) return;
  const row = q('SELECT result FROM lottery_events WHERE id=?').get(evId); if (!row || !row.result) return;
  let res; try { res = JSON.parse(row.result); } catch { return; }
  const em = { gold: '🥇', silver: '🥈', bronze: '🥉' }; const wins = [];
  for (const t of TIERS) { const i = res.tiers && res.tiers[t]; if (i && i.winner && i.prize > 0) { const u = getUser(i.winner); wins.push(`${em[t]} ${maskName(u && u.first_name)} — ${starTxt(i.prize)}`); } }
  if (!wins.length) return;
  chanPost('lottery', chanBlock((l) => [CHAN_TXT[l].lottery, ...wins, res.consolation && res.consolation.users ? `🎟 ${CHAN_TXT[l].consol}: ${res.consolation.users}` : '', '', CHAN_TXT[l].lotteryNew].filter((x, i, a) => x !== '' || a[i - 1] !== '').join('\n')));
}
function chanSummaryTick(force) { // one withdrawals summary per day, after the configured hour (Tehran time)
  if (!SETTINGS.annChannelOn || !SETTINGS.annChannel || (!force && !SETTINGS.annWdOn)) return;
  const { hour, day } = tehranNow(); if (!force && (hour < SETTINGS.annWdHour || SETTINGS.annWdDay === day)) return;
  if (!force) { SETTINGS.annWdDay = day; saveSetting('annWdDay', day); }
  const rows = q("SELECT type, COUNT(*) n, SUM(amount) s, MAX(amount) m FROM withdrawals WHERE status='approved' AND updated_at>=? GROUP BY type").all(now() - 24 * H);
  const n = rows.reduce((a, r) => a + r.n, 0); if (!n || n < SETTINGS.annWdMin) return;
  const total = rows.reduce((a, r) => a + r.s, 0); const max = Math.max(...rows.map((r) => r.m));
  chanPost('summary', chanBlock((l) => [CHAN_TXT[l].wdHead, `👥 ${n} ${CHAN_TXT[l].people} · 💰 ${starTxt(total)}`, rows.map((r) => `${{ gift: '🎁', balance: '🏦', crypto: '💵' }[r.type] || '•'} ${CHAN_TXT[l][r.type] || r.type}: ${r.n}`).join(' · '), `🔝 ${CHAN_TXT[l].max}: ${starTxt(max)}`].join('\n')));
}
H_.adminAnnounceSummary = () => { if (!SETTINGS.annChannel || !SETTINGS.annChannelOn) fail(400, 'BAD_CHANNEL'); chanSummaryTick(true); return { ok: true }; };
H_.adminAnnounceTest = async () => {
  if (!SETTINGS.annChannel) fail(400, 'BAD_CHANNEL');
  const ok = await postToChannel('✅ ' + chanTxt('test'), {});
  if (!ok) fail(502, 'TG_ERROR'); return { ok: true };
};
/** a finished task (ad, channel or partner app — equal weight) moves the invited friend towards activating the inviter's bonus */
function refTaskDone(user, isAd) {
  const tasksNow = (user.ref_tasks || 0) + 1; const adsNow = (user.ref_ads || 0) + (isAd ? 1 : 0);
  q('UPDATE users SET ref_tasks=?, ref_ads=? WHERE id=?').run(tasksNow, adsNow, user.id);
  if (user.referrer_id && !user.ref_rewarded && tasksNow >= RULES.refAdsNeeded && adsNow >= RULES.refMinAds) {
    q('UPDATE users SET ref_rewarded=1 WHERE id=?').run(user.id);
    credit(user.referrer_id, 'ref_bonus', RULES.refBonus, String(user.id));
    return { ...user, ref_tasks: tasksNow, ref_ads: adsNow, ref_rewarded: 1 };
  }
  return { ...user, ref_tasks: tasksNow, ref_ads: adsNow };
}
H_.partnerClaim = (c) => tx(() => {
  const id = +c.params.id; const t = now();
  const p = q('SELECT * FROM partner_apps WHERE id=? AND enabled=1').get(id); if (!p) fail(404, 'NOT_FOUND');
  const row = q('SELECT * FROM partner_claims WHERE user_id=? AND partner_id=?').get(c.user.id, id);
  if (!row) fail(400, 'BAD_SESSION');
  if (row.claimed_at) fail(409, 'ALREADY_DONE');
  if (!(p.reward > 0)) fail(400, 'NOT_FOUND');
  const need = p.min_sec * 1000;
  if (t - row.clicked_at < need) fail(429, 'TOO_EARLY');
  if (p.verify === 'postback') { if (row.visit_secs < p.min_sec) fail(409, 'NOT_VISITED'); } // the partner app itself confirmed the visit
  else { const away = c.body.awayMs; if (!Number.isSafeInteger(away) || away < Math.floor(need * 0.9) || away > t - row.clicked_at + 5000) fail(409, 'NOT_AWAY'); } // time spent outside CAReM (reported by the client)
  q('UPDATE partner_claims SET claimed_at=? WHERE user_id=? AND partner_id=? AND claimed_at=0').run(t, c.user.id, id);
  refTaskDone(q('SELECT * FROM users WHERE id=?').get(c.user.id), false);
  if (p.reward_type === 'coins') {
    q('UPDATE users SET coins=coins+? WHERE id=?').run(p.reward, c.user.id);
    q('INSERT INTO coin_ledger(user_id,kind,amount,ref,created_at) VALUES(?,?,?,?,?)').run(c.user.id, 'partner', p.reward, 'app' + id, t);
    return { reward: p.reward, coins: true, state: buildState(c.user.id) };
  }
  credit(c.user.id, 'partner', p.reward, 'app' + id); // no referral commission on partner rewards
  return { reward: p.reward, state: buildState(c.user.id) };
});
H_.adminSettings = (c) => {
  if (c.body.spinAdUrl !== undefined) { const u = String(c.body.spinAdUrl).trim(); if (u && !isHttps(u)) fail(400, 'BAD_URL'); SETTINGS.spinAdUrl = u; saveSetting('spinAdUrl', u); }
  for (const [k, f] of [['notifOn', 'on'], ['notifDaily', 'daily'], ['notifRisk', 'risk'], ['notifAdRest', 'adRest'], ['notifNewSub', 'newSub']]) if (c.body[k] !== undefined) { NOTIF[f] = !!c.body[k]; saveSetting('notif_' + f, NOTIF[f] ? '1' : '0'); }
  if (c.body.notifMax !== undefined) { const n = c.body.notifMax; if (!Number.isSafeInteger(n) || n < 1 || n > 20) fail(400, 'BAD_AMOUNT'); NOTIF.maxPerDay = n; saveSetting('notif_max', n); }
  if (c.body.streakOn !== undefined) { STREAK.on = !!c.body.streakOn; saveSetting('streakOn', STREAK.on ? '1' : '0'); }
  if (c.body.streakBonuses !== undefined) {
    const b = c.body.streakBonuses; if (!Array.isArray(b) || b.length < 2 || b.length > 30 || !b.every((x) => Number.isSafeInteger(x) && x >= 0 && x <= 1e5)) fail(400, 'BAD_AMOUNT');
    STREAK.bonuses = b; saveSetting('streakBonuses', JSON.stringify(b)); STREAK.marks = cleanMarks(STREAK.marks, b.length); saveSetting('streakMarks', JSON.stringify(STREAK.marks));
  }
  if (c.body.streakMarks !== undefined) { STREAK.marks = cleanMarks(c.body.streakMarks, STREAK.bonuses.length); saveSetting('streakMarks', JSON.stringify(STREAK.marks)); }
  if (c.body.orderUrl !== undefined) { const u = String(c.body.orderUrl).trim(); if (u && !/^https:\/\/t\.me\/[A-Za-z0-9_+\/-]{2,}$/i.test(u)) fail(400, 'BAD_URL'); SETTINGS.orderUrl = u; saveSetting('orderUrl', u); }
  if (c.body.orderIntro !== undefined) { SETTINGS.orderIntro = String(c.body.orderIntro).trim().slice(0, 600); saveSetting('orderIntro', SETTINGS.orderIntro); }
  if (c.body.orderPrices !== undefined) { SETTINGS.orderPrices = String(c.body.orderPrices).trim().slice(0, 1200); saveSetting('orderPrices', SETTINGS.orderPrices); }
  if (c.body.orderUnit !== undefined) { const n = Number(c.body.orderUnit); if (!Number.isFinite(n) || n < 0 || n > 1000) fail(400, 'BAD_AMOUNT'); SETTINGS.orderUnit = Math.round(n * 1e4) / 1e4; saveSetting('orderUnit', String(SETTINGS.orderUnit)); }
  if (c.body.orderMin !== undefined) { const n = Number(c.body.orderMin); if (!Number.isSafeInteger(n) || n < 1 || n > 1e6) fail(400, 'BAD_AMOUNT'); SETTINGS.orderMin = n; saveSetting('orderMin', String(n)); }
  if (c.body.supportUrl !== undefined) { const u = String(c.body.supportUrl).trim(); if (u && !/^https:\/\/t\.me\/[A-Za-z0-9_+\/-]{2,}$/i.test(u)) fail(400, 'BAD_URL'); SETTINGS.supportUrl = u; saveSetting('supportUrl', u); }
  if (c.body.payEtaH !== undefined) { const n = c.body.payEtaH; if (!Number.isSafeInteger(n) || n < 0 || n > 720) fail(400, 'BAD_AMOUNT'); SETTINGS.payEtaH = n; saveSetting('payEtaH', n); }
  if (c.body.faq !== undefined) { if (!Array.isArray(c.body.faq) || c.body.faq.length > 30) fail(400, 'BAD_AMOUNT'); SETTINGS.faq = sanitizeFaq(c.body.faq); saveSetting('faq', JSON.stringify(SETTINGS.faq)); }
  for (const k of ['payUrlStars', 'payUrlGift']) {
    if (c.body[k] === undefined) continue; const u = String(c.body[k]).trim() || '{profile}';
    if (!/^(https:\/\/t\.me\/|tg:\/\/)/i.test(u.replace('{profile}', 'https://t.me/x'))) fail(400, 'BAD_URL'); SETTINGS[k] = u; saveSetting(k, u);
  }
  if (c.body.subRecheckMin !== undefined) { const n = c.body.subRecheckMin; if (!Number.isSafeInteger(n) || n < 5 || n > 1440) fail(400, 'BAD_AMOUNT'); RULES.subRecheckSec = n * 60; saveSetting('subRecheckMin', n); }
  if (c.body.perTaskLimit !== undefined) { const n = c.body.perTaskLimit; if (!Number.isSafeInteger(n) || n < 1 || n > 1000) fail(400, 'BAD_AMOUNT'); RULES.perTaskLimit = n; saveSetting('perTaskLimit', n); }
  if (c.body.orderHideDays !== undefined) { const n = c.body.orderHideDays; if (!Number.isSafeInteger(n) || n < 0 || n > 365) fail(400, 'BAD_AMOUNT'); SETTINGS.orderHideDays = n; saveSetting('orderHideDays', n); }
  for (const [k, lo, hi] of [['refAdsNeeded', 1, 1000], ['refMinAds', 0, 1000], ['refBonus', 0, 1e7], ['refPct', 0, 100]]) {
    if (c.body[k] !== undefined) { const n = c.body[k]; if (!Number.isSafeInteger(n) || n < lo || n > hi) fail(400, 'BAD_AMOUNT'); RULES[k] = n; saveSetting(k, n); }
  }
  if (c.body.annChannel !== undefined) { const v = String(c.body.annChannel).trim(); if (v && !CHANNEL_RE.test(v)) fail(400, 'BAD_CHANNEL'); SETTINGS.annChannel = v; saveSetting('annChannel', v); }
  for (const [k, lo, hi] of [['annWdHour', 0, 23], ['annWdMin', 0, 100000], ['annQuietFrom', 0, 23], ['annQuietTo', 0, 23], ['annCap', 0, 100]]) {
    if (c.body[k] !== undefined) { const n = c.body[k]; if (!Number.isSafeInteger(n) || n < lo || n > hi) fail(400, 'BAD_AMOUNT'); SETTINGS[k] = n; saveSetting(k, n); }
  }
  for (const k of ['annLeagueOn', 'annLotteryOn', 'annWdOn', 'annSilent']) if (c.body[k] !== undefined) { SETTINGS[k] = !!c.body[k]; saveSetting(k, SETTINGS[k] ? '1' : '0'); }
  if (c.body.annChannelLang !== undefined) { if (!ANN_CHAN_LANGS.includes(c.body.annChannelLang)) fail(400, 'BAD_ACTION'); SETTINGS.annChannelLang = c.body.annChannelLang; saveSetting('annChannelLang', c.body.annChannelLang); }
  if (c.body.annChannelOn !== undefined) { SETTINGS.annChannelOn = !!c.body.annChannelOn; saveSetting('annChannelOn', SETTINGS.annChannelOn ? '1' : '0'); }
  if (c.body.hideDoneH !== undefined) { const n = c.body.hideDoneH; if (!Number.isSafeInteger(n) || n < 0 || n > 720) fail(400, 'BAD_AMOUNT'); RULES.hideDoneH = n; saveSetting('hideDoneH', n); }
  if (c.body.windowH !== undefined) { const n = c.body.windowH; if (!Number.isSafeInteger(n) || n < 1 || n > 720) fail(400, 'BAD_AMOUNT'); RULES.windowMs = n * H; saveSetting('windowH', n); }
  if (c.body.gigaOn !== undefined) { GIGA.on = !!c.body.gigaOn; saveSetting('gigaOn', GIGA.on ? '1' : '0'); }
  if (c.body.gigaId !== undefined) { const v = String(c.body.gigaId).trim(); if (v && !/^\d{1,12}$/.test(v)) fail(400, 'BAD_AMOUNT'); GIGA.id = v; saveSetting('gigaId', v); }
  if (c.body.gigaType !== undefined) { if (!['coins', 'stars'].includes(c.body.gigaType)) fail(400, 'BAD_AMOUNT'); GIGA.rtype = c.body.gigaType; saveSetting('gigaType', GIGA.rtype); }
  for (const [k, f, max] of [['gigaReward', 'reward', 1e6], ['gigaCooldown', 'cooldownSec', 86400], ['gigaDaily', 'daily', 1000], ['gigaMinWatch', 'minWatchSec', 120]]) {
    if (c.body[k] === undefined) continue; const n = c.body[k]; if (!Number.isSafeInteger(n) || n < 0 || n > max) fail(400, 'BAD_AMOUNT'); GIGA[f] = n; saveSetting(k, n);
  }
  if (c.body.adsgOn !== undefined) { ADSG.on = !!c.body.adsgOn; saveSetting('adsgOn', ADSG.on ? '1' : '0'); }
  if (c.body.adsgDebug !== undefined) { ADSG.debug = !!c.body.adsgDebug; saveSetting('adsgDebug', ADSG.debug ? '1' : '0'); }
  if (c.body.adsgId !== undefined) { const v = String(c.body.adsgId).trim(); if (v && !/^[\w-]{1,32}$/.test(v)) fail(400, 'BAD_AMOUNT'); ADSG.id = v; saveSetting('adsgId', v); }
  if (c.body.adsgType !== undefined) { if (!['coins', 'stars'].includes(c.body.adsgType)) fail(400, 'BAD_AMOUNT'); ADSG.rtype = c.body.adsgType; saveSetting('adsgType', ADSG.rtype); }
  for (const [k, f, max] of [['adsgReward', 'reward', 1e6], ['adsgCooldown', 'cooldownSec', 86400], ['adsgDaily', 'daily', 1000], ['adsgMinWatch', 'minWatchSec', 120]]) {
    if (c.body[k] === undefined) continue; const n = c.body[k]; if (!Number.isSafeInteger(n) || n < 0 || n > max) fail(400, 'BAD_AMOUNT'); ADSG[f] = n; saveSetting(k, n);
  }
  if (c.body.tadsId !== undefined) { const v = String(c.body.tadsId).trim(); if (v && !/^\d{1,12}$/.test(v)) fail(400, 'BAD_AMOUNT'); TADS.id = v; saveSetting('tadsId', v); }
  for (const [k, m] of [['payGift', 'gift'], ['payBalance', 'balance'], ['payCrypto', 'crypto']]) if (c.body[k] !== undefined) { PAYOUT.on[m] = !!c.body[k]; saveSetting('pay_' + m, PAYOUT.on[m] ? '1' : '0'); }
  if (c.body.cryptoRate !== undefined) { const n = +c.body.cryptoRate; if (!(n > 0 && n <= 1)) fail(400, 'BAD_AMOUNT'); PAYOUT.rate = n; saveSetting('cryptoRate', String(n)); }
  if (c.body.cryptoMinUsd !== undefined) { const n = +c.body.cryptoMinUsd; if (!(n >= 0 && n <= 10000)) fail(400, 'BAD_AMOUNT'); PAYOUT.minUsd = n; saveSetting('cryptoMinUsd', String(n)); }
  if (c.body.tadsTest !== undefined) { TADS.test = !!c.body.tadsTest; saveSetting('tadsTest', TADS.test ? '1' : '0'); }
  if (c.body.tadsDebug !== undefined) { TADS.debug = !!c.body.tadsDebug; saveSetting('tadsDebug', TADS.debug ? '1' : '0'); }
  for (const [k, f, max] of [['tadsCoins', 'coins', 1000], ['tadsCooldown', 'cooldownSec', 86400], ['tadsDaily', 'daily', 1000]]) {
    if (c.body[k] === undefined) continue; const n = c.body[k]; if (!Number.isSafeInteger(n) || n < 0 || n > max) fail(400, 'BAD_AMOUNT'); TADS[f] = n; saveSetting(k, n);
  }
  logAdmin('settings', null, JSON.stringify({ spinAdUrl: SETTINGS.spinAdUrl, perTaskLimit: RULES.perTaskLimit, windowH: Math.round(RULES.windowMs / H) }).slice(0, 200));
  return { ok: true };
};
let botId = 0;
H_.adminCheckChannel = async (c) => {
  const channel = String(c.body.channel || '').trim(); if (!CHANNEL_RE.test(channel)) fail(400, 'BAD_CHANNEL');
  if (!cfg.botToken) fail(503, 'NOT_CONFIGURED');
  try {
    if (!botId) { const me = await tg('getMe'); if (me.ok) botId = me.result.id; }
    const chat = await tg('getChat', { chat_id: channel });
    if (!chat.ok) return { ok: false, error: chat.description || 'chat not found' };
    const me = await tg('getChatMember', { chat_id: channel, user_id: botId });
    const status = me.ok ? me.result.status : 'unknown';
    const cnt = await tg('getChatMemberCount', { chat_id: channel });
    return { ok: true, title: chat.result.title || '', type: chat.result.type, botStatus: status, botIsAdmin: ['administrator', 'creator'].includes(status), members: cnt.ok ? cnt.result : null };
  } catch { fail(502, 'TG_ERROR'); }
};
H_.adminBackup = () => backupSvc.status();
H_.adminBackupRun = async () => { const r = await backupSvc.run(true); logAdmin('backup_run', '', r.ok ? 'ok' : r.error); return { ...r, status: backupSvc.status() }; };
H_.adminBackupVerify = async () => { const r = await backupSvc.verify(); logAdmin('backup_verify', '', r.ok ? 'ok' : r.error); return r; };
H_.adminBackupDownload = (c) => {
  const buf = backupSvc.exportDb(); logAdmin('backup_download', '', `${buf.length} bytes`);
  c.res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="karem-${new Date().toISOString().slice(0, 10)}.db"`, 'Cache-Control': 'no-store', ...SEC_HEADERS });
  c.res.end(buf);
  return RAW;
};
H_.adminLottery = () => {
  const ev = ensureEvent();
  const per = q('SELECT tier, COUNT(*) users, COALESCE(SUM(count),0) pieces, COALESCE(SUM(CASE WHEN count>=? THEN 1 ELSE 0 END),0) holders FROM lottery_pieces WHERE event_id=? GROUP BY tier').all(LOTTERY.perTicket, ev.id);
  const boxes = q('SELECT COUNT(*) n, COUNT(DISTINCT user_id) users, COALESCE(SUM(cost),0) coins FROM lottery_boxes WHERE event_id=?').get(ev.id);
  const history = q("SELECT id, start_at, end_at, drawn_at, seed, seed_hash, result FROM lottery_events WHERE status='drawn' ORDER BY id DESC LIMIT 10").all().map((e) => {
    let r = {}; try { r = JSON.parse(e.result || '{}'); } catch { /* ignore */ }
    return { id: e.id, start_at: e.start_at, end_at: e.end_at, drawn_at: e.drawn_at, seed: e.seed, seed_hash: e.seed_hash,
      spent: r.spent || 0, tiers: Object.fromEntries(TIERS.map((k) => [k, { candidates: 0, prize: 0, winner: null, ...((r.tiers || {})[k] || {}) }])), consolation: r.consolation || null };
  });
  return {
    config: LOTTERY, defaults: LOTTERY_DEFAULT,
    event: { id: ev.id, start_at: ev.start_at, end_at: ev.end_at, seed_hash: ev.seed_hash, boxes, prizesNow: Object.fromEntries(TIERS.map((k) => [k, tierPrize(LOTTERY, boxes.coins, k)])), tiers: Object.fromEntries(TIERS.map((k) => [k, per.find((r) => r.tier === k) || { users: 0, pieces: 0, holders: 0 }])) },
    history, coinsInCirculation: q('SELECT COALESCE(SUM(coins),0) s FROM users').get().s,
  };
};
H_.adminLotteryConfig = (c) => {
  const b = c.body; const m = (k) => ({ ...LOTTERY[k], ...((b[k] && typeof b[k] === 'object') ? b[k] : {}) });
  const v = sanitizeLottery({ ...LOTTERY, ...b, chances: m('chances'), prizes: m('prizes'), consolation: m('consolation'), convert: m('convert') });
  Object.assign(LOTTERY, v); saveSetting('lottery', JSON.stringify(LOTTERY));
  logAdmin('lottery_config', null, JSON.stringify(LOTTERY).slice(0, 200));
  return { ok: true, config: LOTTERY };
};
H_.adminLotteryDraw = (c) => {
  if (c.body.confirm !== true) fail(400, 'BAD_AMOUNT');
  const ev = ensureEvent(); const notes = drawDue(true); notes.forEach(([id, text]) => notify(id, text));
  logAdmin('lottery_draw_now', String(ev.id), `${notes.length} notifications`);
  return { ok: true, drawn: ev.id, notifications: notes.length };
};
// ───────────────────────── admin: wheel of fortune ─────────────────────────
H_.adminWheel = () => {
  const total = WHEEL.reduce((a, x) => a + x.w, 0) || 1;
  const ev = (t) => WHEEL.reduce((a, x) => a + (x.t === t ? x.a * x.w : 0), 0) / total;
  const log7 = q('SELECT idx, t, COUNT(*) n, COALESCE(SUM(a),0) s FROM spin_log WHERE at>? GROUP BY idx, t').all(now() - 7 * 24 * H);
  return {
    slices: WHEEL, spinEarn: RULES.spinEarn, spinAdUrl: SETTINGS.spinAdUrl, coinValue: LOTTERY.coinValue,
    ev: { stars: ev('stars'), coins: ev('coins'), starsEquiv: ev('stars') + ev('coins') * LOTTERY.coinValue, noneChance: WHEEL.filter((x) => x.t === 'none').reduce((a, x) => a + x.w, 0) / total },
    spins7d: log7.reduce((a, r) => a + r.n, 0), paid7d: { stars: log7.filter((r) => r.t === 'stars').reduce((a, r) => a + r.s, 0), coins: log7.filter((r) => r.t === 'coins').reduce((a, r) => a + r.s, 0) },
    pendingPrizes: q("SELECT COUNT(*) c FROM sessions WHERE task='spin_claim' AND used=0").get().c,
  };
};
H_.adminWheelSave = (c) => tx(() => {
  const w = sanitizeWheel(c.body.slices); WHEEL.length = 0; WHEEL.push(...w); saveSetting('wheel', JSON.stringify(w));
  if (c.body.spinEarn !== undefined) { const n = c.body.spinEarn; if (!Number.isSafeInteger(n) || n < 1000 || n > 1e8) fail(400, 'BAD_AMOUNT'); RULES.spinEarn = n; saveSetting('spinEarn', n); }
  logAdmin('wheel_config', null, JSON.stringify({ slices: w.length, spinEarn: RULES.spinEarn }).slice(0, 200));
  return { ok: true };
});
H_.adminLog = () => ({ items: q('SELECT * FROM admin_log ORDER BY id DESC LIMIT 100').all() });
H_.adminLogDelete = (c) => {
  const id = c.params.id;
  if (id === 'all') { const n = q('DELETE FROM admin_log').run().changes; logAdmin('log_cleared', null, `${n} entries`); return { ok: true, removed: n }; }
  return { ok: true, removed: q('DELETE FROM admin_log WHERE id=?').run(+id).changes };
};
// "clearing" the activity feed only hides rows from this view (the ledger is the financial record and is never deleted)
H_.adminActivityHide = (c) => {
  const id = c.params.id;
  if (id === 'all') {
    const kind = String(c.body.kind || '').replace(/[^a-z_]/g, '');
    const n = (kind ? q('UPDATE ledger SET hidden=1 WHERE hidden=0 AND kind=?').run(kind) : q('UPDATE ledger SET hidden=1 WHERE hidden=0').run()).changes;
    logAdmin('activity_cleared', kind || 'all', `${n} rows hidden`); return { ok: true, removed: n };
  }
  return { ok: true, removed: q('UPDATE ledger SET hidden=1 WHERE id=?').run(+id).changes };
};
const adminUserId = (c) => { const id = +c.params.id; if (!getUser(id)) fail(404, 'NOT_FOUND'); return id; };
H_.adminFlag = (c) => { const id = adminUserId(c); const f = c.body.flagged ? 1 : 0; q('UPDATE users SET flagged=? WHERE id=?').run(f, id); logAdmin(f ? 'flag' : 'unflag', String(id)); return { ok: true, flagged: f }; };
H_.adminResetDevices = (c) => { const id = adminUserId(c); const r = q('DELETE FROM devices WHERE user_id=?').run(id); logAdmin('reset_devices', String(id), `${r.changes} rows`); return { ok: true, removed: Number(r.changes) }; };
H_.adminAdjust = (c) => tx(() => {
  const id = adminUserId(c); const amt = c.body.amount_m; const reason = String(c.body.reason || '').trim().slice(0, 200);
  if (!Number.isSafeInteger(amt) || amt === 0 || Math.abs(amt) > 1e9) fail(400, 'BAD_AMOUNT');
  if (!reason) fail(400, 'REASON_REQUIRED');
  const u = getUser(id);
  if (amt > 0) credit(id, 'admin_adjust', amt, reason);
  else {
    if (-amt > u.balance) fail(400, 'INSUFFICIENT');
    q('UPDATE users SET balance=balance-? WHERE id=?').run(-amt, id);
    q('INSERT INTO ledger(user_id,kind,amount,ref,created_at) VALUES(?,?,?,?,?)').run(id, 'admin_adjust', amt, reason, now());
  }
  logAdmin('adjust', String(id), `${amt / 1000} ⭐ — ${reason}`);
  return { ok: true, balance: getUser(id).balance };
});
H_.adminSupportMessage = async (c) => {
  const id = adminUserId(c); const text = String(c.body.text || '').trim().slice(0, 1000);
  if (!text) fail(400, 'BAD_AMOUNT');
  if (!cfg.botToken) fail(503, 'NOT_CONFIGURED');
  const body = { chat_id: id, text: '💬 پشتیبانی CAReM / CAReM Support\n\n' + text };
  if (SETTINGS.supportUrl) body.reply_markup = { inline_keyboard: [[{ text: '💬 پاسخ به پشتیبانی / Reply to support', url: SETTINGS.supportUrl }]] };
  const r = await tg('sendMessage', body).catch(() => null);
  logAdmin('support_message', String(id), text.slice(0, 80));
  return { ok: !!(r && r.ok) };
};
H_.adminMessage = async (c) => {
  const id = adminUserId(c); const text = String(c.body.text || '').trim().slice(0, 500);
  if (!text) fail(400, 'BAD_AMOUNT');
  if (!cfg.botToken) fail(503, 'NOT_CONFIGURED');
  const r = await tg('sendMessage', { chat_id: id, text }).catch(() => null);
  logAdmin('message', String(id), text.slice(0, 80));
  return { ok: !!(r && r.ok) };
};

// ───────────────────────── weekly league prizes ─────────────────────────
function awardLastWeek() {
  const t = now(); const thisWeek = weekStart(t); const prev = thisWeek - 7 * 24 * H;
  const key = new Date(prev).toISOString().slice(0, 10);
  if (q('SELECT 1 x FROM league_awards WHERE week=?').get(key)) return;
  const winners = q(`SELECT l.user_id id, SUM(l.amount) s FROM ledger l JOIN users u ON u.id=l.user_id
    WHERE l.created_at>=? AND l.created_at<? AND l.kind IN (${EARN_IN}) AND u.banned=0 AND u.flagged=0
    GROUP BY l.user_id ORDER BY s DESC, MIN(l.id) ASC LIMIT ${RULES.leaguePrizes.length}`).all(prev, thisWeek);
  tx(() => {
    winners.forEach((w, i) => {
      q('INSERT INTO league_awards(week,rank,user_id,amount) VALUES(?,?,?,?)').run(key, i + 1, w.id, RULES.leaguePrizes[i]);
      credit(w.id, 'league_prize', RULES.leaguePrizes[i], key);
    });
    if (!winners.length) q('INSERT INTO league_awards(week,rank,user_id,amount) VALUES(?,?,?,?)').run(key, 0, 0, 0); // marker: week processed
  });
  winners.forEach((w, i) => notify(w.id, `🏆 Weekly league: you placed #${i + 1} and won ${RULES.leaguePrizes[i] / 1000} ⭐!`));
  postLeagueToChannel(key, winners.map((w, i) => ({ id: w.id, name: (getUser(w.id) || {}).first_name, prize: RULES.leaguePrizes[i] })));
  log('league awarded for week', key, winners.length);
}

// ───────────────────────── rate limiting ─────────────────────────
const buckets = new Map();
function limited(key, max, perMs) {
  const t = now(); let b = buckets.get(key);
  if (!b || t - b.start > perMs) { b = { start: t, n: 0 }; buckets.set(key, b); }
  return ++b.n > max;
}
setInterval(() => { const t = now(); for (const [k, b] of buckets) if (t - b.start > 120000) buckets.delete(k); }, 60000).unref();

// ───────────────────────── HTTP server ─────────────────────────
const PUBLIC_DIR = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };
const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' https://telegram.org https://w.tads.me https://sad.adsgram.ai https://ad.gigapub.tech https://ru-ad.gigapub.tech https://*.gigapub.tech; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self' https://*.tads.me https://*.adsgram.ai https://*.adsgram.com https://*.gigapub.tech; media-src https: blob:; frame-src https://*.adsgram.ai https://*.adsgram.com https://*.gigapub.tech; frame-ancestors https://web.telegram.org https://webk.telegram.org https://webz.telegram.org https://*.telegram.org; base-uri 'none'; form-action 'none'",
};

const RAW = Symbol('raw'); // handler already wrote the response itself
function send(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SEC_HEADERS });
  res.end(body);
}
function readBody(req, max = 8192) {
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', (d) => { n += d.length; if (n > max) { reject(new ApiError(413, 'TOO_LARGE')); req.destroy(); } else chunks.push(d); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { const j = JSON.parse(Buffer.concat(chunks).toString('utf8')); resolve(j && typeof j === 'object' ? j : {}); }
      catch { reject(new ApiError(400, 'BAD_JSON')); }
    });
    req.on('error', reject);
  });
}
function clientIp(req) {
  if (cfg.trustProxy) { const x = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim(); if (x) return x; }
  return req.socket.remoteAddress || '';
}

// route table: [method, regex, handler, auth]   auth: 'user' | 'admin' | 'none'
const ROUTES = [
  ['POST', /^\/api\/auth$/, H_.auth, 'user'],
  ['GET', /^\/api\/state$/, H_.state, 'user'],
  ['POST', /^\/api\/task\/start$/, H_.taskStart, 'user'],
  ['POST', /^\/api\/task\/claim$/, H_.taskClaim, 'user'],
  ['POST', /^\/api\/lottery\/unlock$/, H_.lotteryUnlock, 'user'],
  ['POST', /^\/api\/lottery\/open$/, H_.lotteryOpen, 'user'],
  ['POST', /^\/api\/lottery\/convert$/, H_.lotteryConvert, 'user'],
  ['POST', /^\/api\/daily$/, H_.daily, 'user'],
  ['POST', /^\/api\/notif$/, H_.notifSet, 'user'],
  ['POST', /^\/api\/giga\/start$/, H_.gigaStart, 'user'],
  ['POST', /^\/api\/giga\/claim$/, H_.gigaClaim, 'user'],
  ['POST', /^\/api\/adsgram\/start$/, H_.adsgStart, 'user'],
  ['POST', /^\/api\/adsgram\/claim$/, H_.adsgClaim, 'user'],
  ['GET', /^\/api\/captcha$/, H_.captchaGet, 'user'],
  ['POST', /^\/api\/captcha\/verify$/, H_.captchaVerify, 'user'],
  ['POST', /^\/api\/spin$/, H_.spin, 'user'],
  ['POST', /^\/api\/spin\/claim\/start$/, H_.spinClaimStart, 'user'],
  ['POST', /^\/api\/spin\/claim$/, H_.spinClaim, 'user'],
  ['GET', /^\/api\/gifts$/, H_.gifts, 'user'],
  ['POST', /^\/api\/withdraw$/, H_.withdraw, 'user'],
  ['POST', /^\/api\/ad-order$/, H_.adOrderCreate, 'user'],
  ['GET', /^\/api\/ad-orders$/, H_.adOrderList, 'user'],
  ['POST', /^\/api\/ann\/(?<slot>[a-z]+)\/seen$/, H_.annSeen, 'user'],
  ['POST', /^\/api\/ann\/(?<slot>[a-z]+)\/close$/, H_.annClose, 'user'],
  ['GET', /^\/api\/admin\/ann$/, H_.adminAnn, 'admin'],
  ['POST', /^\/api\/admin\/announce-test$/, H_.adminAnnounceTest, 'admin'],
  ['POST', /^\/api\/admin\/announce-summary-test$/, H_.adminAnnounceSummary, 'admin'],
  ['POST', /^\/api\/admin\/ann\/(?<slot>[a-z]+)$/, H_.adminAnnSave, 'admin'],
  ['POST', /^\/api\/ad-order\/(?<id>\d+)\/edit$/, H_.adOrderEdit, 'user'],
  ['POST', /^\/api\/ad-order\/(?<id>\d+)\/cancel$/, H_.adOrderCancel, 'user'],
  ['POST', /^\/api\/admin\/ad-orders\/(?<id>\d+)\/create-task$/, H_.adminAdOrderTask, 'admin'],
  ['GET', /^\/api\/my-channel-orders$/, H_.myChannelOrders, 'user'],
  ['GET', /^\/api\/admin\/ad-orders$/, H_.adminAdOrders, 'admin'],
  ['POST', /^\/api\/admin\/ad-orders\/(?<id>\d+)$/, H_.adminAdOrderUpdate, 'admin'],
  ['GET', /^\/api\/league$/, H_.league, 'user'],
  ['GET', /^\/api\/postback$/, H_.postback, 'none'],
  ['POST', /^\/api\/tads\/(?<secret>[a-f0-9]+)$/, H_.tadsHook, 'none'],
  ['GET', /^\/api\/admin\/stats$/, H_.adminStats, 'admin'],
  ['GET', /^\/api\/admin\/users$/, H_.adminUsers, 'admin'],
  ['GET', /^\/api\/admin\/users\/(?<id>\d+)$/, H_.adminUser, 'admin'],
  ['POST', /^\/api\/admin\/users\/(?<id>\d+)\/flag$/, H_.adminFlag, 'admin'],
  ['POST', /^\/api\/admin\/users\/(?<id>\d+)\/reset-devices$/, H_.adminResetDevices, 'admin'],
  ['POST', /^\/api\/admin\/users\/(?<id>\d+)\/adjust$/, H_.adminAdjust, 'admin'],
  ['POST', /^\/api\/admin\/users\/(?<id>\d+)\/message$/, H_.adminMessage, 'admin'],
  ['POST', /^\/api\/admin\/users\/(?<id>\d+)\/support-message$/, H_.adminSupportMessage, 'admin'],
  ['GET', /^\/api\/order\/(?<token>[a-f0-9]{24})$/, H_.orderPublic, 'none'],
  ['GET', /^\/api\/admin\/tasks$/, H_.adminTasks, 'admin'],
  ['POST', /^\/api\/admin\/tasks\/(?<key>[a-z]+\d+)\/image$/, H_.adminTaskImage, 'admin'],
  ['GET', /^\/api\/admin\/partners$/, H_.adminPartners, 'admin'],
  ['POST', /^\/api\/admin\/partners$/, H_.adminPartnerCreate, 'admin'],
  ['POST', /^\/api\/admin\/partners\/(?<id>\d+)$/, H_.adminPartnerUpdate, 'admin'],
  ['POST', /^\/api\/admin\/partners\/(?<id>\d+)\/delete$/, H_.adminPartnerDelete, 'admin'],
  ['POST', /^\/api\/admin\/partners\/(?<id>\d+)\/image$/, H_.adminPartnerImage, 'admin'],
  ['POST', /^\/api\/partner\/(?<id>\d+)\/click$/, H_.partnerClick, 'user'],
  ['POST', /^\/api\/partner\/(?<id>\d+)\/claim$/, H_.partnerClaim, 'user'],
  ['GET', /^\/api\/partner-visit$/, H_.partnerVisit, 'none'],
  ['POST', /^\/api\/admin\/tasks$/, H_.adminTaskCreate, 'admin'],
  ['POST', /^\/api\/admin\/tasks\/(?<key>[a-z]+\d+)$/, H_.adminTaskUpdate, 'admin'],
  ['POST', /^\/api\/admin\/tasks\/(?<key>[a-z]+\d+)\/delete$/, H_.adminTaskDelete, 'admin'],
  ['POST', /^\/api\/admin\/settings$/, H_.adminSettings, 'admin'],
  ['POST', /^\/api\/admin\/check-channel$/, H_.adminCheckChannel, 'admin'],
  ['GET', /^\/api\/admin\/activity$/, H_.adminActivity, 'admin'],
  ['GET', /^\/api\/admin\/log$/, H_.adminLog, 'admin'],
  ['POST', /^\/api\/admin\/log\/(?<id>all|\d+)\/delete$/, H_.adminLogDelete, 'admin'],
  ['POST', /^\/api\/admin\/activity\/(?<id>all|\d+)\/hide$/, H_.adminActivityHide, 'admin'],
  ['GET', /^\/api\/admin\/wheel$/, H_.adminWheel, 'admin'],
  ['POST', /^\/api\/admin\/wheel$/, H_.adminWheelSave, 'admin'],
  ['GET', /^\/api\/admin\/lottery$/, H_.adminLottery, 'admin'],
  ['POST', /^\/api\/admin\/lottery\/config$/, H_.adminLotteryConfig, 'admin'],
  ['POST', /^\/api\/admin\/lottery\/draw-now$/, H_.adminLotteryDraw, 'admin'],
  ['GET', /^\/api\/admin\/backup$/, H_.adminBackup, 'admin'],
  ['POST', /^\/api\/admin\/backup\/run$/, H_.adminBackupRun, 'admin'],
  ['POST', /^\/api\/admin\/backup\/verify$/, H_.adminBackupVerify, 'admin'],
  ['GET', /^\/api\/admin\/backup\/download$/, H_.adminBackupDownload, 'admin'],
  ['GET', /^\/api\/admin\/withdrawals$/, H_.adminWithdrawals, 'admin'],
  ['POST', /^\/api\/admin\/withdrawals\/(?<id>\d+)$/, H_.adminWithdrawalAction, 'admin'],
  ['POST', /^\/api\/admin\/users\/(?<id>\d+)\/ban$/, H_.adminBan, 'admin'],
];

async function handleApi(req, res, url) {
  const ip = clientIp(req);
  if (limited(`ip:${ip}`, num(env.IP_RATE_PER_MIN, 300), 60000)) fail(429, 'RATE_LIMIT');
  const route = ROUTES.find(([m, re]) => m === req.method && re.test(url.pathname));
  if (!route) fail(404, 'NOT_FOUND');
  const [method, re, handler, auth] = route;
  const ctx = { req, res, ip, query: url.searchParams, params: re.exec(url.pathname).groups || {}, body: {} };

  if (auth === 'admin') {
    if (cfg.adminIps.length && !cfg.adminIps.includes(ip)) fail(403, 'FORBIDDEN');
    if (!cfg.adminToken || !safeEq(String(req.headers['x-admin-token'] || ''), cfg.adminToken)) {
      if (limited(`admfail:${ip}`, 10, 10 * 60000)) fail(429, 'RATE_LIMIT'); // max 10 wrong tokens / 10 min / IP
      fail(401, 'UNAUTHORIZED');
    }
  } else if (auth === 'user') {
    const dev = String(req.headers['x-device'] || '').slice(0, 100);
    const fp = String(req.headers['x-fp'] || '').slice(0, 200);
    ctx.user = authenticate(req, { ip, deviceHash: dev ? sha(dev) : '', fpHash: fp ? sha('fp:' + fp) : '' });
    if (method === 'POST' && limited(`u:${ctx.user.id}`, num(env.USER_RATE_PER_MIN, 40), 60000)) fail(429, 'RATE_LIMIT');
  }
  if (method === 'POST') ctx.body = await readBody(req, /\/image$/.test(url.pathname) ? 400 * 1024 : 8192); // only admin image uploads may be big (auth already passed)
  const out = await handler(ctx);
  if (method === 'POST') backupSvc.request(); // any write → schedule a (debounced) backup
  return out;
}

function redirectClick(req, res, url) {
  const ip = clientIp(req);
  const sid = url.pathname.slice(3);
  const s = /^[0-9a-f]{32}$/.test(sid) && !limited(`r:${ip}`, 60, 60000) ? q('SELECT * FROM sessions WHERE id=?').get(sid) : null;
  const def = s && TASKS[s.task];
  if (!s || !def || !def.click || !def.url) { res.writeHead(404, SEC_HEADERS); return res.end('Not found'); }
  // a click only counts if it happens a moment after Play (and before the session is consumed)
  if (!s.used && now() - s.started_at >= 1500) q('UPDATE sessions SET clicked=1 WHERE id=?').run(sid);
  res.writeHead(302, { Location: fillUrl(def.url, sid, s.user_id), 'Cache-Control': 'no-store', ...SEC_HEADERS });
  return res.end();
}

function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  let rel = decodeURIComponent(url.pathname);
  if (rel.includes('\0')) { res.writeHead(400); return res.end(); }
  if (rel === '/') rel = '/index.html';
  if (rel === '/admin') rel = '/admin.html';
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep) || path.basename(file).startsWith('.')) { res.writeHead(404); return res.end('Not found'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, SEC_HEADERS); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ...SEC_HEADERS });
    res.end(req.method === 'HEAD' ? undefined : data);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/healthz') return send(res, 200, { ok: true });
    if (url.pathname.startsWith('/api/')) { const out = await handleApi(req, res, url); return out === RAW ? undefined : send(res, 200, out); }
    if (url.pathname.startsWith('/r/') && req.method === 'GET') return redirectClick(req, res, url);
    if (url.pathname.startsWith('/img/') && (req.method === 'GET' || req.method === 'HEAD')) return serveImage(req, res, url);
    if (/^\/o\/[a-f0-9]{24}$/.test(url.pathname) && req.method === 'GET') { url.pathname = '/order.html'; return serveStatic(req, res, url); }
    return serveStatic(req, res, url);
  } catch (e) {
    if (e instanceof ApiError) return send(res, e.status, { error: e.code, ...e.extra });
    log('ERROR', req.method, req.url, e);
    return send(res, 500, { error: 'UNKNOWN' });
  }
});
server.requestTimeout = 30000;

// ───────────────────────── Telegram bot (long polling) ─────────────────────────
async function onUpdate(up) {
  const m = up.message;
  if (!m || !m.text || !m.from || m.chat.type !== 'private') return;
  if (m.forward_origin && m.forward_origin.chat && m.forward_origin.chat.type === 'channel') { // helper to find BACKUP_CHAT_ID
    await tg('sendMessage', { chat_id: m.chat.id, text: `Channel ID / آیدی کانال:\n${m.forward_origin.chat.id}` }); return;
  }
  if (!m.text.startsWith('/start')) return;
  const payload = (m.text.split(/\s+/)[1] || '');
  const rm = /^ref_(\d{1,15})$/.exec(payload);
  if (rm && +rm[1] !== m.from.id && !getUser(m.from.id)) {
    q('INSERT OR REPLACE INTO pending_refs(user_id,referrer_id,created_at) VALUES(?,?,?)').run(m.from.id, +rm[1], now());
  }
  const fa = (m.from.language_code || '').startsWith('fa');
  const body = { chat_id: m.chat.id, text: fa ? '⭐ به CAReM خوش آمدید! با دکمه زیر برنامه را باز کنید.' : '⭐ Welcome to CAReM! Tap the button below to open the app.' };
  if (/^https:\/\//.test(cfg.webappUrl)) body.reply_markup = { inline_keyboard: [[{ text: fa ? '🚀 باز کردن برنامه' : '🚀 Open app', web_app: { url: cfg.webappUrl } }]] };
  await tg('sendMessage', body);
}
let stopping = false;
async function pollBot() {
  let offset = 0;
  while (!stopping) {
    try {
      const r = await tg('getUpdates', { offset, timeout: 25, allowed_updates: ['message'] });
      if (!r.ok) { log('getUpdates failed:', r.description); await sleep(5000); continue; }
      for (const up of r.result) { offset = up.update_id + 1; try { await onUpdate(up); } catch (e) { log('update error', e.message); } }
    } catch (e) { if (!stopping) { log('poll error', e.message); await sleep(5000); } }
  }
}

// ───────────────────────── subscribe re-check ─────────────────────────
let rechecking = false;
async function recheckSubs() {
  if (rechecking || !cfg.botToken) return;
  rechecking = true;
  try {
    for (const [key, def] of Object.entries(TASKS)) {
      if (def.type !== 'sub' || !def.channel) continue;
      finishStay(key);
      if (!def.enabled && !(def.orderStay > 0 && def.orderDoneAt && !def.orderFinal)) continue; // closed order: keep checking only during its stay period
      const rows = q('SELECT user_id, paid, paid_coins FROM task_limits WHERE task=? AND done=1 AND last_check<=? ORDER BY last_check ASC LIMIT 100').all(key, now() - RULES.subRecheckSec * 1000);
      for (const r of rows) {
        let member;
        try { member = await isMember(def.channel, r.user_id); }
        catch { await sleep(200); continue; } // Telegram/API error → never punish, retry next run
        if (member) { q('UPDATE task_limits SET last_check=? WHERE user_id=? AND task=?').run(now(), r.user_id, key); }
        else {
          const amount = r.paid || def.reward;
          const done = tx(() => {
            const cur = q('SELECT done FROM task_limits WHERE user_id=? AND task=?').get(r.user_id, key);
            if (!cur || !cur.done) return false;
            q('UPDATE task_limits SET done=0, last_check=? WHERE user_id=? AND task=?').run(now(), r.user_id, key);
            if (r.paid_coins) { // coin reward: take back whatever coins are still there (coins can't go negative)
              const take = Math.min(getUser(r.user_id).coins, amount);
              if (take > 0) { q('UPDATE users SET coins=coins-? WHERE id=?').run(take, r.user_id); q('INSERT INTO coin_ledger(user_id,kind,amount,ref,created_at) VALUES(?,?,?,?,?)').run(r.user_id, 'sub_penalty', -take, key, now()); }
            } else penalize(r.user_id, amount, key);
            return true;
          });
          if (done) { log('sub penalty', r.user_id, key, amount); notify(r.user_id, (r.paid_coins ? `⚠️ You left the channel, so ${amount} 🪙 was deducted. / کانال را ترک کردید و ${amount} 🪙 کسر شد.` : `⚠️ You left the channel, so ${amount / 1000} ⭐ was deducted. / کانال را ترک کردید و ${amount / 1000} ⭐ کسر شد.`) + (def.orderStay > 0 ? `\n🕒 Please stay at least ${fmtStayEn(def.orderStay)}. / حداقل ${fmtStayFa(def.orderStay)} در کانال بمانید.` : '')); }
        }
        await sleep(60); // stay far below Telegram's rate limits
      }
      checkOrder(key); // members who left may reopen a closed order that still has a stay period
    }
  } catch (e) { log('recheck error', e.message); }
  finally { rechecking = false; }
}

// ───────────────────────── start ─────────────────────────
// ───────────────────────── bot reminders ─────────────────────────
const NMSG = {
  en: { daily: '🎁 Your daily reward is ready! Open the app to claim it.', risk: (n) => `🔥 Your ${n}-day streak ends soon! Claim today's reward to keep it.`, adRest: '⏰ Rest time is over — ad tasks are available again!', newSub: (ch, r) => `📢 New channel task: join ${ch} and earn ${r}!`, open: '🚀 Open' },
  fa: { daily: '🎁 جایزه‌ی روزانه‌ات آماده است! برای دریافت، برنامه را باز کن.', risk: (n) => `🔥 زنجیره‌ی ${n} روزه‌ات رو به پایان است! جایزه‌ی امروز را بگیر تا از دست نرود.`, adRest: '⏰ زمان استراحت تمام شد — تسک‌های تبلیغاتی دوباره فعال شدند!', newSub: (ch, r) => `📢 تسک جدید عضویت: عضو ${ch} شو و ${r} بگیر!`, open: '🚀 باز کردن' },
  ar: { daily: '🎁 مكافأتك اليومية جاهزة! افتح التطبيق لاستلامها.', risk: (n) => `🔥 سلسلتك لمدة ${n} أيام توشك على الانتهاء! استلم مكافأة اليوم.`, adRest: '⏰ انتهت فترة الراحة — مهام الإعلانات متاحة مجدداً!', newSub: (ch, r) => `📢 مهمة قناة جديدة: انضم إلى ${ch} واحصل على ${r}!`, open: '🚀 فتح' },
  ru: { daily: '🎁 Ваша ежедневная награда готова! Откройте приложение.', risk: (n) => `🔥 Серия из ${n} дн. скоро прервётся! Заберите награду сегодня.`, adRest: '⏰ Перерыв окончен — рекламные задания снова доступны!', newSub: (ch, r) => `📢 Новое задание: подпишитесь на ${ch} и получите ${r}!`, open: '🚀 Открыть' },
};
const nl = (l) => (NMSG[String(l || '').slice(0, 2)] ? String(l).slice(0, 2) : 'en');
/** one reminder to one user; `capped` reminders count against the per-day limit; a user who blocked the bot is switched off */
async function sendNotif(uid, lang, kind, text, capped) {
  const t = now(); const day = Math.floor(t / (24 * H));
  if (capped) {
    const u = q('SELECT notif_day, notif_n FROM users WHERE id=?').get(uid); if (!u) return false;
    const n = u.notif_day === day ? u.notif_n : 0; if (n >= NOTIF.maxPerDay) return false;
    q('UPDATE users SET notif_day=?, notif_n=? WHERE id=?').run(day, n + 1, uid);
  }
  const body = { chat_id: uid, text };
  if (/^https:\/\//i.test(cfg.webappUrl)) body.reply_markup = { inline_keyboard: [[{ text: NMSG[nl(lang)].open, web_app: { url: cfg.webappUrl } }]] };
  try {
    const r = await tg('sendMessage', body);
    if (r && r.ok) { NSTAT[kind] = (NSTAT[kind] || 0) + 1; return true; }
    if (r && (r.error_code === 403 || r.error_code === 400)) { q('UPDATE users SET notif_off=1 WHERE id=?').run(uid); NSTAT.blocked++; } // blocked the bot / chat not found
  } catch (e) { log('reminder failed', uid, e.message); }
  return false;
}
let remBusy = false;
async function runReminders() {
  if (remBusy || !cfg.botToken || !NOTIF.on) return; remBusy = true;
  try {
    const t = now(); const D = RULES.dailyMs; const active = t - 30 * 24 * H;
    const base = 'banned=0 AND flagged=0 AND notif_off=0 AND last_seen>?';
    if (NOTIF.daily) {
      for (const u of q(`SELECT id, lang, daily_next_at d FROM users WHERE ${base} AND daily_next_at>0 AND daily_next_at<=? AND daily_next_at>? AND n_daily<>daily_next_at LIMIT 200`).all(active, t, t - 2 * D)) {
        q('UPDATE users SET n_daily=? WHERE id=?').run(u.d, u.id); await sendNotif(u.id, u.lang, 'daily', NMSG[nl(u.lang)].daily, true); await sleep(40);
      }
    }
    if (NOTIF.risk) {
      for (const u of q(`SELECT id, lang, streak, daily_next_at d FROM users WHERE ${base} AND streak>=2 AND daily_next_at>0 AND daily_next_at+?<=? AND daily_next_at+?>? AND n_risk<>daily_next_at LIMIT 200`).all(active, Math.floor(D / 2), t, D, t)) {
        q('UPDATE users SET n_risk=? WHERE id=?').run(u.d, u.id); await sendNotif(u.id, u.lang, 'risk', NMSG[nl(u.lang)].risk(u.streak), true); await sleep(40);
      }
    }
    if (NOTIF.adRest) {
      const keys = Object.keys(TASKS).filter((k) => TASKS[k].type === 'ad' && TASKS[k].enabled);
      if (keys.length) {
        const rows = q(`SELECT l.user_id id, l.task, l.reset_at r, u.lang FROM task_limits l JOIN users u ON u.id=l.user_id WHERE u.banned=0 AND u.flagged=0 AND u.notif_off=0 AND u.last_seen>? AND l.reset_at>0 AND l.reset_at<=? AND l.reset_at>? AND l.n_reset<>l.reset_at AND l.task IN (${keys.map(() => '?').join(',')}) LIMIT 400`).all(active, t, t - 24 * H, ...keys);
        const seen = new Set();
        for (const r of rows) {
          q('UPDATE task_limits SET n_reset=? WHERE user_id=? AND task=?').run(r.r, r.id, r.task);
          if (seen.has(r.id)) continue; seen.add(r.id);
          await sendNotif(r.id, r.lang, 'adRest', NMSG[nl(r.lang)].adRest, true); await sleep(40);
        }
      }
    }
  } catch (e) { log('reminders error', e.message); } finally { remBusy = false; }
}
/** a new subscribe task was added → tell every recently active user (throttled; not counted in the daily limit) */
async function broadcastNewSub(key, d) {
  if (!cfg.botToken || !NOTIF.on || !NOTIF.newSub) return;
  const ids = q('SELECT id, lang FROM users WHERE banned=0 AND flagged=0 AND notif_off=0 AND last_seen>?').all(now() - 30 * 24 * H);
  let sent = 0;
  for (const u of ids) {
    const rw = d.rewardType === 'coins' ? `${d.reward} 🪙` : `${d.reward / 1000} ⭐`;
    if (await sendNotif(u.id, u.lang, 'newSub', NMSG[nl(u.lang)].newSub(d.channel, rw), false)) sent++;
    await sleep(50);
  }
  logAdmin('notify_new_sub', key, `sent ${sent}/${ids.length}`);
}

function maintenance() {
  try {
    q("DELETE FROM sessions WHERE started_at<? AND task!='spin_claim'").run(now() - 24 * H);
    q("DELETE FROM sessions WHERE started_at<? AND task='spin_claim'").run(now() - 7 * 24 * H);
    q('DELETE FROM pending_refs WHERE created_at<?').run(now() - 7 * 24 * H);
    awardLastWeek();
  } catch (e) { log('maintenance error', e.message); }
}

server.listen(cfg.port, async () => {
  log(`CAReM listening on :${cfg.port} (devMode=${cfg.devMode})`);
  maintenance();
  backupSvc.start();
  runLottery(); setInterval(runLottery, 60000).unref(); // closes + draws an ended lottery event
  setInterval(maintenance, H).unref();
  setInterval(runReminders, 60000).unref();
  setInterval(() => { chanSummaryTick(); flushChan(); }, 60000).unref(); // channel: daily summary + queued posts (quiet hours / daily cap)
  const recheckLoop = () => { recheckSubs().catch(() => {}).finally(() => setTimeout(recheckLoop, Math.max(1, Math.min(60, RULES.subRecheckSec)) * 1000).unref()); }; // interval follows the admin setting
  setTimeout(recheckLoop, Math.max(1, Math.min(60, RULES.subRecheckSec)) * 1000).unref();
  if (cfg.botToken) {
    try {
      if (!cfg.botUsername) { const me = await tg('getMe'); if (me.ok) cfg.botUsername = me.result.username; }
    } catch (e) { log('getMe failed:', e.message); }
    if (cfg.botPolling) pollBot();
  }
});

let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return; shuttingDown = true; stopping = true;
  const hard = setTimeout(() => process.exit(0), 15000); hard.unref();
  server.close(); // stop accepting new connections
  try { await backupSvc.flush(10000); } catch (e) { log('final backup failed', e.message); } // last snapshot before the disk disappears
  try { db.close(); } catch { /* ignore */ }
  process.exit(0);
}
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
process.on('unhandledRejection', (e) => log('unhandledRejection', e));
