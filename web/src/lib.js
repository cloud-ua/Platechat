export const ru = (navigator.language || '').toLowerCase().startsWith('ru');
document.documentElement.lang = ru ? 'ru' : 'en';

const plural = (n, a, b, c) => n % 10 == 1 && n % 100 != 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c;

export const T = ru ? {
  lead: 'Номер машины — это чат. Введите номер, чтобы читать и писать.',
  hint: 'Слитно: буквы, потом цифры', subs: 'Я слежу', recent: 'Сейчас пишут', none: 'Пока никто ничего не написал. Будьте первым.',
  ago: s => s < 10 ? 'только что' : s < 60 ? s + ' сек назад' : s < 3600 ? Math.floor(s / 60) + ' мин назад' : s < 86400 ? Math.floor(s / 3600) + ' ч назад' : Math.floor(s / 86400) + ' дн назад',
  msgs: n => n + ' ' + plural(n, 'сообщение', 'сообщения', 'сообщений'),
  followers: n => n + ' ' + plural(n, 'подписчик', 'подписчика', 'подписчиков'),
  sub: 'Следить', subbed: 'Вы следите', subHint: 'Нажмите «Следить», чтобы получать уведомления', subHintOn: 'Уведомления включены', pushTest: 'Проверить', pushSent: 'Тестовое уведомление отправлено. Если оно не пришло, проверьте, разрешены ли уведомления для браузера в настройках телефона.', pushFail: 'Не удалось отправить уведомление', hintIOS: 'На iPhone уведомления приходят только в установленном приложении — нажмите «Установить»', hintDenied: 'Уведомления запрещены в настройках браузера', hintNoPush: 'Этот браузер не поддерживает уведомления', hintAsk: 'Разрешите уведомления', back: 'Назад', writeTo: 'Вы пишете машине', chatOf: 'Чат машины',
  ph: 'Написать машине…', anon: 'Аноним', you: 'Вы', report: 'Пожаловаться', sure: 'Точно?', reported: 'Жалоба отправлена', del: 'Удалить',
  older: 'Показать ранние', bad: 'Номер: буквы и цифры, например A12345', slow: 'Слишком часто, подождите пару секунд', long: 'Не больше 160 символов',
  err: 'Не получилось, попробуйте ещё раз', recog: 'Распознаю номер…', recogOk: 'Номер определён, проверьте его', recogNo: 'Номер не виден, введите вручную',
  mic: 'Нет доступа к микрофону', cancel: 'Отмена', send: 'Отправить', yest: 'вчера',
  empty: 'Здесь пока тихо', emptySub: 'Напишите первое сообщение этой машине.',
  newFor: p => 'Новое сообщение для ' + p, subOn: 'Вы следите за номером. Новые сообщения придут уведомлением.',
  nickTitle: 'Ваш ник', nickHint: 'Необязательно. Показывается на ваших сообщениях вместо «Аноним». Менять можно раз в сутки.', nickPh: 'Например, Белая Камри', nickSave: 'Сохранить', nickClear: 'Писать анонимно', nickSet: 'Задать ник', nickAs: 'как', nickBad: 'Ник: от 2 до 24 символов', nickTaken: 'Этот ник уже занят, выберите другой', nickSaved: 'Ник сохранён',
  carAdd: 'Добавить марку, модель, год, цвет', carTitle: 'Описание машины', make: 'Марка', model: 'Модель', year: 'Год', color: 'Цвет', none_: 'Не указано', other: 'Другая', carSave: 'Сохранить', carClear: 'Очистить', carSaved: 'Описание сохранено', carNote: 'Все поля необязательные. Описание видно всем, кто открывает номер.',
  newChat: p => 'Открыть новый чат ' + p, noMatch: 'Такого номера ещё нет — начните чат первым',
  profMsgs: (n, p) => n + ' ' + plural(n, 'сообщение', 'сообщения', 'сообщений') + ' · ' + p + ' ' + plural(p, 'номер', 'номера', 'номеров'), profNone: 'Профиль не найден', myMsgs: 'Мои сообщения', profNote: 'Здесь видны все сообщения под этим ником. Анонимные сообщения ни с кем не связаны.',
  nickWait: t => 'Сменить ник можно ' + t, nickNow: 'Сменить ник можно раз в сутки.',
  thanks: 'Спасибо', noThanks: 'Не спасибо', legal: 'Условия и конфиденциальность', mcpLink: 'MCP для ИИ-агентов', install: 'Установить', later: 'Не сейчас', installPitch: 'Иконка на экране телефона и уведомления о сообщениях по вашим номерам.', installTitle: 'Установить Traffic.Chat', installed: 'Приложение установлено', close: 'Понятно',
  iosSteps: ['Нажмите кнопку «Поделиться» внизу Safari (квадрат со стрелкой вверх).', 'Пролистайте и выберите «На экран Домой».', 'Нажмите «Добавить». Иконка Traffic.Chat появится на экране телефона.'],
  iosNotSafari: 'Откройте traffic.chat в Safari: на iPhone установить приложение можно только из Safari.',
  otherSteps: ['Откройте меню браузера (⋮ или ⋯).', 'Выберите «Установить приложение» или «Добавить на главный экран».', 'Подтвердите. Иконка Traffic.Chat появится рядом с другими приложениями.'],
  pushDenied: 'Уведомления запрещены в настройках браузера. Пока приложение открыто, сообщения придут со звуком.', pushIOS: 'На iPhone уведомления работают, если добавить приложение на экран «Домой»: Поделиться → На экран Домой.',
  note: 'Без регистрации. Все сообщения анонимные и видны всем, кто откроет номер. Сообщения с тремя жалобами скрываются.',
} : {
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
  thanks: 'Thanks', noThanks: 'No thanks', legal: 'Terms & privacy', mcpLink: 'MCP for AI agents', install: 'Install', later: 'Not now', installPitch: 'An icon on your home screen and notifications for the plates you follow.', installTitle: 'Install Traffic.Chat', installed: 'App installed', close: 'Got it',
  iosSteps: ['Tap the Share button at the bottom of Safari (square with an up arrow).', 'Scroll and choose “Add to Home Screen”.', 'Tap “Add”. The Traffic.Chat icon appears on your home screen.'],
  iosNotSafari: 'Open traffic.chat in Safari: on iPhone, apps can only be installed from Safari.',
  otherSteps: ['Open the browser menu (⋮ or ⋯).', 'Choose “Install app” or “Add to Home screen”.', 'Confirm. The Traffic.Chat icon appears with your other apps.'],
  pushDenied: 'Notifications are blocked in browser settings. While the app is open, messages arrive with a sound.', pushIOS: 'On iPhone, notifications work once you add the app to the Home Screen: Share → Add to Home Screen.',
  note: 'No sign-up. All messages are anonymous and visible to anyone who opens the plate. Messages with three reports are hidden.',
};

export const norm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const OKP = /^[A-Z0-9]{2,10}$/;
export const MAXLEN = 160;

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
  const d = new Date(t), n = new Date(), loc = ru ? 'ru-RU' : 'en-GB';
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
  return [[car.make, car.model].filter(Boolean).join(' '), car.year, c ? c[ru ? 2 : 3] : null].filter(Boolean).join(' · ');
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
export const myVotes = ls.get('pc_votes', {});
export async function sendVote(plate, v) {
  const cur = myVotes[plate] || 0, next = cur === v ? 0 : v;
  const r = await fetch('/api/vote', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ plate, device, v: next }) }).then(r => r.json()).catch(() => null);
  if (!r || !r.votes) return null;
  if (next) myVotes[plate] = next; else delete myVotes[plate];
  ls.set('pc_votes', myVotes);
  return r.votes;
}
