export const ru = false;
document.documentElement.lang = 'en';

const plural = (n, a, b, c) => n % 10 == 1 && n % 100 != 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c;

export const T = {
  lead: 'A plate number is a chat. Enter one to read and write.',
  hint: 'No spaces: letters, then digits', subs: 'Following', recent: 'Latest activity', none: 'Nothing here yet. Be the first.',
  ago: s => s < 10 ? 'just now' : s < 60 ? s + 's ago' : s < 3600 ? Math.floor(s / 60) + 'm ago' : s < 86400 ? Math.floor(s / 3600) + 'h ago' : Math.floor(s / 86400) + 'd ago',
  msgs: n => n + ' message' + (n == 1 ? '' : 's'),
  followers: n => n + ' follower' + (n == 1 ? '' : 's'),
  sub: 'Follow', subbed: 'Followed', subHint: 'Follow to get notifications', subHintOn: 'Notifications on', pushTest: 'Test', pushSent: 'Test notification sent. If it did not arrive, check that notifications are allowed for your browser in phone settings.', pushFail: 'Could not send the notification', hintIOS: 'On iPhone, notifications only work in the installed app — tap Install', hintDenied: 'Notifications are blocked in browser settings', hintNoPush: 'This browser does not support notifications', hintAsk: 'Allow notifications', back: 'Back', writeTo: 'You are writing to', chatOf: 'Chat of car',
  ph: 'Write to this car…', anon: 'Anonymous', you: 'You', report: 'Report', sure: 'Sure?', reported: 'Reported', del: 'Delete',
  older: 'Show earlier', bad: 'Plate: letters and digits, e.g. A12345', slow: 'Too fast, wait a moment', long: '160 characters max',
  err: 'Something went wrong, try again', recog: 'Reading the plate…', recogOk: 'Plate found, check it', recogNo: 'No plate visible, type it in',
  mic: 'No microphone access', cancel: 'Cancel', send: 'Send', yest: 'yesterday',
  empty: 'Quiet here', emptySub: 'Write the first message to this car.',
  newFor: p => 'New message for ' + p, subOn: 'Followed. New messages for this plate will arrive as notifications.',
  nickTitle: 'Your nickname', nickHint: 'Optional. Shown on your messages instead of “Anonymous”. You can change it once a day.', nickPh: 'e.g. White Camry', nickSave: 'Save', nickClear: 'Write anonymously', nickSet: 'Set nickname', nickAs: 'as', nickBad: 'Nickname: 2 to 24 characters', nickTaken: 'This nickname is taken, choose another one', nickSaved: 'Nickname saved',
  carAdd: 'Add make, model, year, colour', carTitle: 'Car details', make: 'Make', model: 'Model', year: 'Year', color: 'Colour', none_: 'Not set', other: 'Other', carSave: 'Save', carClear: 'Clear', carSaved: 'Car details saved', carNote: 'All fields are optional. Details are visible to anyone who opens the plate.',
  newChat: p => 'Start a new chat ' + p, noMatch: 'No chats yet for this plate — start the first one',
  profMsgs: (n, p) => n + ' message' + (n == 1 ? '' : 's') + ' · ' + p + ' plate' + (p == 1 ? '' : 's'), profNone: 'Profile not found', myMsgs: 'My messages', profNote: 'All messages posted under this nickname. Anonymous messages are never linked to anyone.',
  nickWait: t => 'You can change it again ' + t, nickNow: 'You can change it once a day.',
  thanks: 'Thanks', noThanks: 'No thanks', legal: 'Terms & privacy', mcpLink: 'MCP for AI agents', countryTitle: 'Country', countryHint: 'Latest activity and search show plates from this country only.', countrySearch: 'Search country', countryPick: 'Change country', share: 'Share', copied: 'Link copied', shareText: p => 'Message the driver of #' + p + ' on Traffic.Chat', install: 'Install', later: 'Not now', installPitch: 'An icon on your home screen and notifications for the plates you follow.', installTitle: 'Install Traffic.Chat', installed: 'App installed', close: 'Got it',
  iosSteps: ['Tap the Share button at the bottom of Safari (square with an up arrow).', 'Scroll and choose “Add to Home Screen”.', 'Tap “Add”. The Traffic.Chat icon appears on your home screen.'],
  iosNotSafari: 'Open traffic.chat in Safari: on iPhone, apps can only be installed from Safari.',
  otherSteps: ['Open the browser menu (⋮ or ⋯).', 'Choose “Install app” or “Add to Home screen”.', 'Confirm. The Traffic.Chat icon appears with your other apps.'],
  pushDenied: 'Notifications are blocked in browser settings. While the app is open, messages arrive with a sound.', pushIOS: 'On iPhone, notifications work once you add the app to the Home Screen: Share → Add to Home Screen.',
  note: 'No sign-up. All messages are anonymous and visible to anyone who opens the plate. Messages with three reports are hidden.',
};

export const norm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const OKP = /^[A-Z0-9]{2,10}$/;
export const MAXLEN = 160;
// A chat is country + plate. pid = "AE:CC89576"; its page is /ae/cc89576.
export const pidOf = (country, plate) => (country || 'AE') + ':' + plate;
export const splitPid = pid => { const k = String(pid || ''); return k[2] === ':' ? { country: k.slice(0, 2), plate: k.slice(3) } : { country: 'AE', plate: k }; };
export const pathOfPid = pid => { const x = splitPid(pid); return '/' + x.country.toLowerCase() + '/' + x.plate.toLowerCase(); };
// Data saved before countries existed is keyed by the bare plate: those plates were all UAE.
export const migrateKeys = o => { const out = {}; for (const k of Object.keys(o || {})) out[k[2] === ':' ? k : 'AE:' + k] = o[k]; return out; };

export const EMO = [['1f621', '😡'], ['1f92c', '🤬'], ['1f644', '🙄'], ['1f44e', '👎'], ['1f60a', '😊'], ['1f970', '🥰'], ['1f44d', '👍'], ['1f44f', '👏'], ['2764_fe0f', '❤️'], ['1f602', '😂'], ['1f622', '😢'], ['1f631', '😱'], ['1f64f', '🙏'], ['1f91d', '🤝'], ['1f60e', '😎'], ['1f525', '🔥'], ['1f697', '🚗'], ['1f6a8', '🚨']];
export const emoSrc = k => 'https://fonts.gstatic.com/s/e/notoemoji/latest/' + k + '/512.webp';
export const emoNat = k => (EMO.find(e => e[0] === k) || [0, '🙂'])[1];

export const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
};
export const device = (() => { let d = ls.get('pc_dev2'); if (!d) { d = crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now(); ls.set('pc_dev2', d); } return d; })();
{ const q = new URLSearchParams(location.search); if (q.get('admin')) { ls.set('pc_admin', q.get('admin')); history.replaceState(null, '', location.pathname); } }
export const admin = ls.get('pc_admin', null);
export const mine = new Set(ls.get('pc_mine', []));
export const addMine = id => { mine.add(id); ls.set('pc_mine', [...mine].slice(-500)); };

export function fmtTime(t) {
  const d = new Date(t), n = new Date(), loc = 'en-GB';
  const hm = d.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === n.toDateString()) return hm;
  const y = new Date(n); y.setDate(n.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return T.yest + ' ' + hm;
  return d.toLocaleDateString(loc, { day: 'numeric', month: 'short', year: d.getFullYear() === n.getFullYear() ? undefined : 'numeric' }) + ' ' + hm;
}

export async function api(path, opts) {
  const r = await fetch(path, opts);
  const d = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, d };
}
export const postJson = (path, body, headers) => api(path, { method: 'POST', headers: { 'content-type': 'application/json', ...(headers || {}) }, body: JSON.stringify(body) });

// Notification chime. Browsers allow sound only after the person has tapped the page once.
let ctx = null;
const unlock = () => { try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); } catch (e) {} };
window.addEventListener('pointerdown', unlock, { passive: true });
window.addEventListener('keydown', unlock);
export function chime() {
  try {
    if (!ctx) return;
    const t = ctx.currentTime;
    [[880, 0], [1320, 0.13]].forEach(([f, dt]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + dt); g.gain.exponentialRampToValueAtTime(0.35, t + dt + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.35);
      o.connect(g).connect(ctx.destination); o.start(t + dt); o.stop(t + dt + 0.4);
    });
    if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
  } catch (e) {}
}

// Web Push: ask permission (must run from a tap), subscribe, and register this device on the server.
const VAPID = 'BM39zIJbwkbdhANctJma62VhbevLzRKagwLVxG5eMvFuoMbhik5izX2lzkDCCfYvr6s4BQWSA6zwepr-Vfk0XC8';
const keyBytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
export const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export async function enablePush(ask) {
  try {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return isIOS && !standalone ? 'ios_install' : 'unsupported';
    let perm = Notification.permission;
    if (perm === 'default' && ask) perm = await Notification.requestPermission();
    if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'skipped';
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID) });
    await fetch('/api/push', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ device, sub: sub.toJSON(), lang: navigator.language }) });
    return 'ok';
  } catch (e) { return 'error'; }
}

// Install prompt (Android / desktop Chrome, Edge). iOS has no prompt, so the UI shows steps instead.
let deferred = null; const installSubs = new Set();
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; installSubs.forEach(f => f()); });
window.addEventListener('appinstalled', () => { deferred = null; installSubs.forEach(f => f()); });
export const onInstallChange = f => { installSubs.add(f); return () => installSubs.delete(f); };
export const canPrompt = () => !!deferred;
export async function promptInstall() { if (!deferred) return false; const e = deferred; deferred = null; e.prompt(); const r = await e.userChoice.catch(() => ({})); installSubs.forEach(f => f()); return r.outcome === 'accepted'; }
export const isSafari = /safari/i.test(navigator.userAgent) && !/crios|fxios|edgios|chrome|android/i.test(navigator.userAgent);

import { COLORS } from './cars.js';
export const colorOf = k => COLORS.find(c => c[0] === k);
export const carText = car => {
  if (!car) return '';
  const c = colorOf(car.color);
  return [[car.make, car.model].filter(Boolean).join(' '), car.year, c ? c[3] : null].filter(Boolean).join(' · ');
};

export function pushState() {
  if (isIOS && !standalone) return 'ios_install';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  return Notification.permission; // 'granted' | 'denied' | 'default'
}
export async function testPush() {
  const r = await enablePush(true);
  if (r !== 'ok') return r;
  const res = await fetch('/api/push-test', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ device }) }).catch(() => null);
  return res && res.ok ? 'sent' : 'failed';
}

// Plate votes: one per device per plate, stored locally to show which one I picked.
export const myVotes = migrateKeys(ls.get('pc_votes', {}));
export async function sendVote(plate, v) {
  const cur = myVotes[plate] || 0, next = cur === v ? 0 : v;
  const r = await fetch('/api/vote', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ plate, device, v: next }) }).then(r => r.json()).catch(() => null);
  if (!r || !r.votes) return null;
  if (next) myVotes[plate] = next; else delete myVotes[plate];
  ls.set('pc_votes', myVotes);
  return r.votes;
}

// Countries: the selected country filters Latest activity and is attached to new plates.
const CODES = 'AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW'.split(' ');
const TOP = ['AE', 'SA', 'QA', 'KW', 'BH', 'OM'];
let dn = null; try { dn = new Intl.DisplayNames(['en'], { type: 'region' }); } catch (e) {}
export const countryName = c => { try { return (dn && dn.of(c)) || c; } catch (e) { return c; } };
export const flagOf = c => /^[A-Z]{2}$/.test(c || '') ? String.fromCodePoint(...[...c].map(ch => 0x1f1e6 + ch.charCodeAt(0) - 65)) : '';
export const COUNTRIES = [...TOP, ...CODES.filter(c => !TOP.includes(c)).sort((a, b) => countryName(a).localeCompare(countryName(b)))].map(c => ({ code: c, name: countryName(c), flag: flagOf(c) }));
const saved = ls.get('pc_country', null);
export const pref = { country: /^[A-Z]{2}$/.test(saved || '') ? saved : null, chosen: /^[A-Z]{2}$/.test(saved || '') };
export const chooseCountry = c => { pref.country = c; pref.chosen = true; ls.set('pc_country', c); };
