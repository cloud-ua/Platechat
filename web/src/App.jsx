import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MAKES, OTHER, COLORS, YEARS } from './cars.js';
import { T, norm, OKP, MAXLEN, EMO, emoSrc, emoNat, ls, device, admin, mine, addMine, fmtTime, api, postJson, chime, myVotes, sendVote, pidOf, splitPid, pathOfPid, migrateKeys, pref, chooseCountry, COUNTRIES, flagOf, countryName, enablePush, pushState, testPush, carText, colorOf, isIOS, isSafari, standalone, onInstallChange, promptInstall } from './lib.js';

const fromUid = () => { const m = location.pathname.match(/^\/u\/([a-f0-9]{6,16})$/); return m ? m[1] : null; };
const fromPath = () => { const m = location.pathname.match(/^\/([A-Za-z]{2})\/([A-Za-z0-9]{2,10})\/?$/); return m ? pidOf(m[1].toUpperCase(), m[2].toUpperCase()) : null; };

const Ico = {
  cam: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>,
  go: <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>,
  back: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>,
  mic: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>,
  send: <svg viewBox="0 0 24 24" fill="currentColor"><path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12 2-12 2z" /></svg>,
  dl: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>,
  share: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" /></svg>,
  smile: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M8.5 14.5c1 1.4 2.2 2 3.5 2s2.5-.6 3.5-2" /><circle cx="9" cy="10" r=".6" fill="currentColor" /><circle cx="15" cy="10" r=".6" fill="currentColor" /></svg>,
};

function Emoji({ k, cls }) {
  const [bad, setBad] = useState(false);
  return bad ? <span className={cls ? 'nat' : ''}>{emoNat(k)}</span> : <img src={emoSrc(k)} alt={emoNat(k)} loading="lazy" onError={() => setBad(true)} />;
}

export default function App() {
  const [plate, setPlate] = useState(fromPath);
  const [uid, setUid] = useState(fromUid);
  const [subs, setSubs] = useState(() => migrateKeys(ls.get('pc_subs', {})));   // pid -> last seen message id
  const [home, setHome] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [country, setCountry] = useState(pref.country);
  const [countryOpen, setCountryOpen] = useState(false);
  const [me, setMe] = useState({ nick: ls.get('pc_nick', null), uid: null, next: 0 });
  const [nickOpen, setNickOpen] = useState(false);
  useEffect(() => { api('/api/me?device=' + device).then(({ ok, d }) => { if (ok) { setMe({ nick: d.nick, uid: d.uid, next: d.next_change - d.now + Date.now() }); ls.set('pc_nick', d.nick); } }).catch(() => {}); }, []);
  const nickProps = { nick: me.nick, openNick: () => setNickOpen(true) };
  const [, tick] = useState(0);
  const skew = useRef(0);
  const notified = useRef({});
  const plateRef = useRef(plate); plateRef.current = plate;
  const subsRef = useRef(subs); subsRef.current = subs;

  const toast = useCallback((text, opts = {}) => {
    const id = Math.random();
    setToasts(t => [...t.slice(-2), { id, text, ...opts }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), opts.ms || 3000);
  }, []);
  const saveSubs = useCallback(fn => setSubs(s => { const n = fn({ ...s }); ls.set('pc_subs', n); return n; }), []);

  const go = useCallback(pid => { history.pushState(null, '', pid ? pathOfPid(pid) : '/'); setUid(null); setPlate(pid || null); }, []);
  const goUser = useCallback(id => { history.pushState(null, '', '/u/' + id); setPlate(null); setUid(id); }, []);
  useEffect(() => { const f = () => { setPlate(fromPath()); setUid(fromUid()); }; addEventListener('popstate', f); return () => removeEventListener('popstate', f); }, []);

  // One poll for the home list and for subscription alerts.
  const loadHome = useCallback(async () => {
    const { ok, d } = await api('/api/recent?follow=' + encodeURIComponent(Object.keys(subsRef.current).join(',')) + (pref.chosen ? '&country=' + pref.country : '')).catch(() => ({}));
    if (!ok) return;
    if (d.now) skew.current = d.now - Date.now();
    if (!pref.chosen && d.country) { pref.country = d.country; setCountry(d.country); }
    if (pref.chosen && d.country !== pref.country) return; // answer for a country the person has since switched away from
    setHome(d);
    for (const p of d.followed || []) {
      const seen = subsRef.current[p.pid] ?? 0, shown = notified.current[p.pid] ?? seen;
      if (p.last > shown && p.pid !== plateRef.current && !mine.has(p.last)) {
        notified.current[p.pid] = p.last;
        chime(); toast(T.newFor(p.plate), { alert: true, plate: p.pid, ms: 6000 });
      }
    }
  }, [toast]);
  useEffect(() => {
    loadHome();
    const iv = setInterval(() => { if (!document.hidden) loadHome(); }, 8000);
    const iv2 = setInterval(() => { if (!document.hidden && !plateRef.current) tick(x => x + 1); }, 1000);
    const vis = () => { if (!document.hidden) loadHome(); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(iv); clearInterval(iv2); document.removeEventListener('visibilitychange', vis); };
  }, [loadHome]);
  useEffect(() => { if (!plate && !uid) loadHome(); }, [plate, uid, loadHome]);
  useEffect(() => { document.title = plate ? '#' + splitPid(plate).plate + ' — messages for this car plate | Traffic.Chat' : uid ? 'Driver profile | Traffic.Chat' : 'Traffic.Chat — message any driver by licence plate'; }, [plate, uid]);
  useEffect(() => { try { (window.dataLayer = window.dataLayer || []).push({ event: 'page_view', page_path: location.pathname, page_location: location.href, page_title: document.title }); } catch (e) {} }, [plate, uid]);
  useEffect(() => { enablePush(false); }, []);

  const ago = t => T.ago(Math.max(0, Math.round((Date.now() + skew.current - t) / 1000)));

  return <>
    {uid ? <Profile key={uid} uid={uid} go={go} toast={toast} myUid={me.uid} />
      : plate
      ? <Chat key={plate} plate={plate} country={country} go={go} goUser={goUser} toast={toast} subs={subs} saveSubs={saveSubs} {...nickProps} />
      : <Home go={go} toast={toast} home={home} subs={subs} ago={ago} country={country} openCountry={() => setCountryOpen(true)} {...nickProps} />}
    {countryOpen && <CountrySheet current={country} close={() => setCountryOpen(false)} pick={c => { chooseCountry(c); setCountry(c); setHome(null); setCountryOpen(false); loadHome(); }} />}
    {nickOpen && <NickSheet me={me} setMe={setMe} close={() => setNickOpen(false)} toast={toast} goUser={id => { setNickOpen(false); goUser(id); }} />}
    <div className="toasts">{toasts.map(t =>
      <button key={t.id} className={'toast' + (t.alert ? ' alert' : '')} onClick={() => t.plate && go(t.plate)}>{t.text}</button>)}</div>
  </>;
}




function Profile({ uid, go, toast, myUid }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState(false);
  useEffect(() => { api('/api/user?id=' + uid).then(({ ok, d }) => ok ? setD(d) : setErr(true)).catch(() => setErr(true)); }, [uid]);
  return <>
    <header className="gut"><div className="in">
      <div className="bar"><button className="back" onClick={() => history.length > 1 ? history.back() : go(null)}>{Ico.back}{T.back}</button></div>
      <h1 className="pname">👤 {d ? d.nick : err ? T.profNone : '…'}{d && myUid === d.uid ? ' (' + T.you + ')' : ''}</h1>
      {d && <p className="lead">{T.profMsgs(d.total, d.plates)}</p>}
    </div></header>
    <main><div className="in gut list">
      {d && d.messages.map(m => <div key={m.id} className="pmsg">
        <button className="chip" onClick={() => go(m.pid)}><i className="fl">{flagOf(m.country)}</i>{m.plate}</button>
        <div className={'msg' + (m.kind === 'emoji' ? ' emo' : '')}>
          {m.kind === 'emoji' ? <Emoji k={m.text} cls /> : m.kind === 'audio' ? <audio controls preload="none" src={m.media} /> : <p>{m.text}</p>}
          <div className="meta"><span>{fmtTime(m.t)}</span></div>
        </div>
      </div>)}
      {d && <p className="note">{T.profNote}</p>}
    </div></main>
  </>;
}


function CarDot({ car }) {
  const c = colorOf(car && car.color);
  return c ? <i className="cdot" style={{ background: c[1] }} /> : null;
}

function CarSheet({ pid, plate, car, setCar, close, toast }) {
  const [make, setMake] = useState(car?.make || '');
  const [model, setModel] = useState(car?.model || '');
  const [year, setYear] = useState(car?.year ? String(car.year) : '');
  const [color, setColor] = useState(car?.color || '');
  const [busy, setBusy] = useState(false);
  const models = make && MAKES[make] ? [...MAKES[make], OTHER] : make ? [OTHER] : [];
  const save = async clear => {
    setBusy(true);
    const body = clear ? { plate: pid, device } : { plate: pid, device, make, model, year, color };
    const { ok, status, d } = await postJson('/api/car', body).catch(() => ({}));
    setBusy(false);
    if (status === 429) return toast(T.slow);
    if (!ok) return toast(T.err);
    setCar(d.car); toast(T.carSaved); close();
  };
  return <div className="sheet" onClick={close}>
    <form className="card carf" onClick={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); save(false); }}>
      <h2>{T.carTitle} · {plate}</h2>
      <p className="hint">{T.carNote}</p>
      <label>{T.make}<select value={make} onChange={e => { setMake(e.target.value); setModel(''); }}>
        <option value="">{T.none_}</option>{Object.keys(MAKES).sort((a, b) => a.localeCompare(b)).map(m => <option key={m}>{m}</option>)}<option value={OTHER}>{T.other}</option></select></label>
      <label>{T.model}<select value={model} onChange={e => setModel(e.target.value)} disabled={!make}>
        <option value="">{T.none_}</option>{models.map(m => <option key={m} value={m}>{m === OTHER ? T.other : m}</option>)}</select></label>
      <div className="two">
        <label>{T.year}<select value={year} onChange={e => setYear(e.target.value)}>
          <option value="">{T.none_}</option>{YEARS.map(y => <option key={y}>{y}</option>)}</select></label>
        <label>{T.color}<select value={color} onChange={e => setColor(e.target.value)}>
          <option value="">{T.none_}</option>{COLORS.map(c => <option key={c[0]} value={c[0]}>{c[3]}</option>)}</select></label>
      </div>
      <div className="swatches">{COLORS.map(c => <button type="button" key={c[0]} aria-label={c[3]} className={color === c[0] ? 'on' : ''} style={{ background: c[1] }} onClick={() => setColor(color === c[0] ? '' : c[0])} />)}</div>
      <button className="ok" disabled={busy}>{T.carSave}</button>
      {car && <button type="button" className="ghost" onClick={() => save(true)} disabled={busy}>{T.carClear}</button>}
      <button type="button" className="ghost" onClick={close}>{T.cancel}</button>
    </form>
  </div>;
}


function CountrySheet({ current, pick, close }) {
  const [q, setQ] = useState('');
  const f = q.trim().toLowerCase();
  const list = f ? COUNTRIES.filter(c => c.name.toLowerCase().includes(f) || c.code.toLowerCase() === f) : COUNTRIES;
  return <div className="sheet" onClick={close}>
    <div className="card csheet" onClick={e => e.stopPropagation()}>
      <h2>{T.countryTitle}</h2>
      <p className="hint">{T.countryHint}</p>
      <input className="nicki" value={q} onChange={e => setQ(e.target.value)} placeholder={T.countrySearch} />
      <div className="clist">{list.map(c => <button key={c.code} className={'crow' + (c.code === current ? ' on' : '')} onClick={() => pick(c.code)}><span className="cf">{c.flag}</span><span className="cn">{c.name}</span><small>{c.code}</small></button>)}</div>
      <button type="button" className="ghost" onClick={close}>{T.cancel}</button>
    </div>
  </div>;
}

function NickSheet({ me, setMe, close, toast, goUser }) {
  const [val, setVal] = useState(me.nick || '');
  const [busy, setBusy] = useState(false);
  const locked = me.next > Date.now();
  const when = new Date(me.next).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const save = async v => {
    const n = v.trim();
    if (n && ([...n].length < 2 || [...n].length > 24)) return toast(T.nickBad);
    setBusy(true);
    const { ok, status, d } = await postJson('/api/nick', { device, nick: n }).catch(() => ({}));
    setBusy(false);
    if (status === 429) { setMe(m => ({ ...m, next: d.next_change - d.now + Date.now() })); return toast(T.nickWait(new Date(d.next_change - d.now + Date.now()).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))); }
    if (!ok) return toast(d?.error === 'bad_nick' ? T.nickBad : d?.error === 'nick_taken' ? T.nickTaken : T.err);
    setMe({ nick: d.nick, uid: d.uid, next: d.next_change - d.now + Date.now() }); ls.set('pc_nick', d.nick); toast(T.nickSaved); close();
  };
  return <div className="sheet" onClick={close}>
    <form className="card" onClick={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); save(val); }}>
      <h2>{T.nickTitle}</h2>
      <p className="hint">{T.nickHint}</p>
      <input className="nicki" value={val} maxLength={24} placeholder={T.nickPh} disabled={locked || busy} onChange={e => setVal(e.target.value)} autoFocus={!locked} />
      {locked && <p className="hint">{T.nickWait(when)}</p>}
      <button className="ok" disabled={locked || busy}>{T.nickSave}</button>
      {me.nick && !locked && <button type="button" className="ghost" onClick={() => save('')} disabled={busy}>{T.nickClear}</button>}
      {me.uid && me.nick && <button type="button" className="ghost" onClick={() => goUser(me.uid)}>{T.myMsgs} →</button>}
      <button type="button" className="ghost" onClick={close}>{T.cancel}</button>
    </form>
  </div>;
}


function PushHint({ subbed, toast, onFollow }) {
  const [, re] = useState(0);
  const [busy, setBusy] = useState(false);
  if (!subbed) return <span className="hintf">🔔 <button className="hlink plain" onClick={onFollow}>{T.subHint}</button></span>;
  const st = pushState();
  const test = async () => {
    setBusy(true); const r = await testPush(); setBusy(false); re(x => x + 1);
    toast(r === 'sent' ? T.pushSent : r === 'ios_install' ? T.hintIOS : r === 'denied' ? T.hintDenied : T.pushFail, { ms: 7000 });
  };
  if (st === 'ios_install') return <span className="hintf warn">⚠️ {T.hintIOS}</span>;
  if (st === 'unsupported') return <span className="hintf warn">⚠️ {T.hintNoPush}</span>;
  if (st === 'denied') return <span className="hintf warn">⚠️ {T.hintDenied}</span>;
  if (st === 'default') return <span className="hintf warn">🔔 <button className="hlink" onClick={test} disabled={busy}>{T.hintAsk}</button></span>;
  return <span className="hintf on">🔔 {T.subHintOn}</span>;
}

function InstallSheet({ close }) {
  const steps = isIOS ? (isSafari ? T.iosSteps : null) : T.otherSteps;
  return <div className="sheet" onClick={close}>
    <div className="card" onClick={e => e.stopPropagation()}>
      <img src="/icon-192.png" alt="" width="64" height="64" />
      <h2>{T.installTitle}</h2>
      {steps ? <ol>{steps.map((x, i) => <li key={i}>{x}</li>)}</ol> : <p>{T.iosNotSafari}</p>}
      <button className="ok" onClick={close}>{T.close}</button>
    </div>
  </div>;
}

function Install({ compact, toast }) {
  const [, re] = useState(0);
  const [open, setOpen] = useState(false);
  useEffect(() => onInstallChange(() => re(x => x + 1)), []);
  if (standalone) return null;
  const click = async () => {
    if (await promptInstall()) return toast(T.installed);
    setOpen(true);
  };
  return <>
    <button className={'inst' + (compact ? ' sm' : '')} onClick={click} aria-label={T.install}>{Ico.dl}{!compact && <span>{T.install}</span>}</button>
    {open && <InstallSheet close={() => setOpen(false)} />}
  </>;
}

// Shown once on entry (after a short delay) until the person installs or taps "Not now" (then hidden for 3 days).
function InstallBanner({ toast }) {
  const [show, setShow] = useState(false);
  const [sheet, setSheet] = useState(false);
  useEffect(() => {
    if (standalone) return;
    const until = ls.get('pc_inst_hide', 0);
    if (until > Date.now()) return;
    const t = setTimeout(() => setShow(true), 1500);
    return () => clearTimeout(t);
  }, []);
  const later = () => { setShow(false); ls.set('pc_inst_hide', Date.now() + 3 * 86400000); };
  const install = async () => {
    if (await promptInstall()) { setShow(false); return toast(T.installed); }
    setShow(false); setSheet(true);
  };
  return <>
    {show && <div className="ibanner" role="dialog" aria-label={T.installTitle}>
      <img src="/icon-192.png" alt="" width="48" height="48" />
      <div className="it"><b>{T.installTitle}</b><span>{T.installPitch}</span></div>
      <div className="ib2"><button className="ok" onClick={install}>{T.install}</button><button className="later" onClick={later}>{T.later}</button></div>
    </div>}
    {sheet && <InstallSheet close={() => setSheet(false)} />}
  </>;
}

function Votes({ plate, votes, big, onChange }) {
  const [v, setV] = useState(votes || { up: 0, down: 0 });
  const [, re] = useState(0);
  useEffect(() => { if (votes) setV(votes); }, [votes && votes.up, votes && votes.down]);
  const mine = myVotes[plate] || 0;
  const click = async (e, val) => {
    e.stopPropagation();
    const r = await sendVote(plate, val);
    if (r) { setV(r); re(x => x + 1); onChange && onChange(r); }
  };
  return <span className={'votes' + (big ? ' big' : '')} onClick={e => e.stopPropagation()}>
    <button className={'vb up' + (mine === 1 ? ' on' : '')} onClick={e => click(e, 1)} aria-label={T.thanks} title={T.thanks}>👍{big && <em>{T.thanks}</em>}<b>{v.up || 0}</b></button>
    <button className={'vb dn' + (mine === -1 ? ' on' : '')} onClick={e => click(e, -1)} aria-label={T.noThanks} title={T.noThanks}>👎{big && <em>{T.noThanks}</em>}<b>{v.down || 0}</b></button>
  </span>;
}

function PlateRow({ p, ago, unread, go }) {
  return <div className={'row' + (unread ? ' new' : '')} role="button" tabIndex={0} onClick={() => go(p.pid)} onKeyDown={e => e.key === 'Enter' && go(p.pid)}>
    <span className="chip"><i className="fl">{flagOf(p.country)}</i>{p.plate}</span>
    <span className="n">{p.car && <span className="car1"><CarDot car={p.car} />{carText(p.car)}</span>}<span className="ago2">{T.msgs(p.n || 0)}{p.t ? ' · ' + ago(p.t) : ''}{unread && <span className="dot" />}</span></span>
    <Votes plate={p.pid} votes={p.votes} />
  </div>;
}

const hl = (plate, q) => { const i = q ? plate.indexOf(q) : -1; return i < 0 ? plate : <>{plate.slice(0, i)}<mark>{plate.slice(i, i + q.length)}</mark>{plate.slice(i + q.length)}</>; };

function Home({ go, toast, home, subs, ago, nick, openNick, country, openCountry }) {
  const [val, setVal] = useState('');
  const [busy, setBusy] = useState(false);
  const file = useRef(null);
  const [sug, setSug] = useState([]);
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  useEffect(() => {
    if (!val) { setSug([]); return; }
    let dead = false;
    const t = setTimeout(async () => { const { ok, d } = await api('/api/search?q=' + val + (country ? '&country=' + country : '')).catch(() => ({})); if (!dead && ok) { setSug(d.plates); setHi(0); } }, 150);
    return () => { dead = true; clearTimeout(t); };
  }, [val]);
  const cur = country || 'AE';
  const exact = sug.some(p => p.pid === pidOf(cur, val));
  const items = [...sug.map(p => ({ ...p, kind: 'have' })), ...(!exact && OKP.test(val) ? [{ plate: val, country: cur, pid: pidOf(cur, val), kind: 'new' }] : [])];
  const pick = p => { setOpen(false); go(p); };
  const onKey = e => {
    if (!open || !items.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi(h => (h + 1) % items.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(h => (h - 1 + items.length) % items.length); }
    else if (e.key === 'Escape') setOpen(false);
  };
  const submit = e => {
    e.preventDefault();
    if (open && items[hi] && (items[hi].kind === 'have' || items.length)) return pick(items[hi].pid);
    const p = norm(val); if (!OKP.test(p)) return toast(T.bad); go(pidOf(cur, p));
  };

  const shot = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    setBusy(true); toast(T.recog);
    try {
      const b = await shrink(f); const fd = new FormData(); fd.append('file', b, 'car.jpg');
      const { d } = await api('/api/recognize', { method: 'POST', body: fd });
      if (d.plate) { setVal(d.plate); toast(T.recogOk); } else toast(T.recogNo);
    } catch (err) { toast(T.recogNo); }
    setBusy(false);
  };

  const byPlate = {}; (home?.followed || []).forEach(p => byPlate[p.pid] = p);
  const subList = Object.keys(subs).map(k => byPlate[k] || { pid: k, ...splitPid(k), n: 0, t: 0, last: 0 }).sort((a, b) => b.t - a.t);

  return <>
    <header className="gut"><div className="in">
      <div className="bar"><span className="brand"><span className="tl" aria-hidden="true"><i className="r" /><i className="y" /><i className="g" /></span>Traffic.Chat</span><Install toast={toast} /></div>
      <p className="lead">{T.lead}</p>
      <button className="nickb" onClick={openNick}>👤 {nick || T.anon} <span>✎ {nick ? T.nickTitle : T.nickSet}</span></button>
      <form className="find" onSubmit={submit} autoComplete="off">
        <div className="plate"><button type="button" className="cbtn" onClick={openCountry} aria-label={T.countryPick} title={country ? countryName(country) : T.countryPick}><span>{flagOf(country) || '🌐'}</span><small>{country || ''} ▾</small></button>
          <input value={val} onChange={e => { setVal(norm(e.target.value)); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} onKeyDown={onKey}
            inputMode="text" autoCapitalize="characters" spellCheck="false" maxLength={10} placeholder="A12345" aria-label={T.hint} role="combobox" aria-expanded={open && items.length > 0} aria-autocomplete="list" /></div>
        {open && val && <div className="ac" role="listbox">
          {items.map((p, i) => <button type="button" key={p.kind + p.pid} role="option" aria-selected={i === hi} className={'acrow' + (i === hi ? ' hi' : '') + (p.kind === 'new' ? ' new' : '')}
              onMouseDown={e => e.preventDefault()} onClick={() => pick(p.pid)} onMouseEnter={() => setHi(i)}>
            <span className="chip"><i className="fl">{flagOf(p.country)}</i>{p.kind === 'have' ? hl(p.plate, val) : p.plate}</span>
            {p.kind === 'have' ? <><span className="n">{p.car && <CarDot car={p.car} />}{p.car ? carText(p.car) + ' · ' : ''}{T.msgs(p.n)}</span><span className="ago">{ago(p.t)}</span></> : <span className="n">{T.newChat('')}<b>→</b></span>}
          </button>)}
          {!items.length && <p className="acnone">{T.noMatch}</p>}
        </div>}
        <button type="button" className="ib" onClick={() => file.current.click()} disabled={busy} aria-label="Photo">{Ico.cam}</button>
      </form>
      <input ref={file} type="file" accept="image/*" capture="environment" hidden onChange={shot} />
    </div></header>
    <main><div className="in gut list">
      {subList.length > 0 && <><h2>{T.subs}</h2><div className="rows">
        {subList.map(p => <PlateRow key={p.pid} p={p} ago={ago} go={go} unread={p.last > (subs[p.pid] ?? 0)} />)}</div></>}
      <h2>{T.recent}{country && <button className="h2c" onClick={openCountry}>{flagOf(country)} {countryName(country)} ▾</button>}</h2>
      {home && (home.plates.length
        ? <div className="rows">{home.plates.map(p => <PlateRow key={p.pid} p={p} ago={ago} go={go} unread={false} />)}</div>
        : <p className="hint">{T.none}</p>)}
      <p className="note">{T.note}</p>
      <p className="foot"><a href="/legal">{T.legal}</a> · <a href="/llms.txt">{T.mcpLink}</a></p>
    </div></main>
  </>;
}

function Chat({ plate: pid, country, go, goUser, toast, subs, saveSubs, nick, openNick }) {
  const [msgs, setMsgs] = useState([]);
  const [followers, setFollowers] = useState(null);
  const [car, setCar] = useState(undefined);
  const { plate, country: pc } = splitPid(pid);
  const [votes, setVotes] = useState(null);
  const [carOpen, setCarOpen] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const [armed, setArmed] = useState(null);
  const [fresh, setFresh] = useState(new Set());
  const main = useRef(null);
  const last = useRef(0), first = useRef(0), stick = useRef(true), keepTop = useRef(null);
  const subbed = subs[pid] !== undefined;
  const carOpenRef = useRef(false); carOpenRef.current = carOpen;

  const markSeen = useCallback(id => { if (id) saveSubs(s => { if (s[pid] !== undefined && id > s[pid]) s[pid] = id; return s; }); }, [pid, saveSubs]);

  useEffect(() => {
    let dead = false;
    (async () => {
      const { ok, d } = await api('/api/feed?plate=' + encodeURIComponent(pid)).catch(() => ({}));
      if (dead) return; if (!ok) return toast(T.err);
      const m = d.messages || []; setMsgs(m); setFollowers(d.followers); setCar(d.car); setVotes(d.votes);
      last.current = m.length ? m[m.length - 1].id : 0; first.current = m.length ? m[0].id : 0; setHasOlder(m.length >= 50);
      markSeen(last.current);
    })();
    const poll = async () => {
      if (document.hidden) return;
      const { ok, d } = await api('/api/feed?plate=' + encodeURIComponent(pid) + '&after=' + last.current).catch(() => ({}));
      if (dead || !ok) return;
      setFollowers(d.followers); setCar(c => carOpenRef.current ? c : d.car); setVotes(d.votes);
      const add = d.messages || []; if (!add.length) return;
      setMsgs(m => { const ids = new Set(m.map(x => x.id)); return m.concat(add.filter(x => !ids.has(x.id))); });
      last.current = Math.max(last.current, add[add.length - 1].id); markSeen(last.current);
      const theirs = add.filter(x => !mine.has(x.id));
      if (theirs.length) { chime(); setFresh(new Set(theirs.map(x => x.id))); if (!stick.current) toast(T.newFor(plate), { alert: true }); }
    };
    const iv = setInterval(poll, 5000);
    const vis = () => !document.hidden && poll();
    document.addEventListener('visibilitychange', vis);
    return () => { dead = true; clearInterval(iv); document.removeEventListener('visibilitychange', vis); };
  }, [pid, toast, markSeen]);

  useEffect(() => {
    const el = main.current; if (!el) return;
    if (keepTop.current != null) { el.scrollTop = el.scrollHeight - keepTop.current; keepTop.current = null; }
    else if (stick.current) el.scrollTop = el.scrollHeight;
  }, [msgs]);
  const onScroll = () => { const el = main.current; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; };

  const older = async () => {
    const { ok, d } = await api('/api/feed?plate=' + encodeURIComponent(pid) + '&before=' + first.current).catch(() => ({}));
    if (!ok) return toast(T.err);
    const add = d.messages || []; setHasOlder(add.length >= 50);
    if (add.length) { first.current = add[0].id; keepTop.current = main.current.scrollHeight; setMsgs(m => add.concat(m)); }
  };

  const share = async () => {
    const url = location.origin + pathOfPid(pid);
    const text = T.shareText(plate);
    try {
      if (navigator.share) { await navigator.share({ title: '#' + plate + ' | Traffic.Chat', text, url }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text + ' ' + url); toast(T.copied); } catch (e) { toast(url, { ms: 8000 }); }
  };
  const toggleSub = async () => {
    const on = !subbed;
    saveSubs(s => { if (on) s[pid] = last.current; else delete s[pid]; return s; });
    if (on) {
      const r = await enablePush(true);
      toast(r === 'ok' ? T.subOn : r === 'ios_install' ? T.pushIOS : r === 'denied' ? T.pushDenied : T.subOn, { ms: 6000 });
    }
    const { ok, d } = await postJson('/api/sub', { plate: pid, device, on }).catch(() => ({}));
    if (ok) setFollowers(d.followers);
  };

  const send = async (kind, text, blob) => {
    const fd = new FormData(); fd.append('plate', pid); fd.append('device', device); fd.append('kind', kind);
    if (text) fd.append('text', text); if (blob) fd.append('file', blob, 'voice');
    const { ok, status, d } = await api('/api/post', { method: 'POST', body: fd }).catch(() => ({}));
    if (status === 429) { toast(T.slow); return false; }
    if (d?.error === 'too_long') { toast(T.long); return false; }
    if (!ok || !d.message) { toast(T.err); return false; }
    addMine(d.message.id); stick.current = true;
    setMsgs(m => m.some(x => x.id === d.message.id) ? m : m.concat(d.message));
    last.current = Math.max(last.current, d.message.id); markSeen(last.current);
    return true;
  };

  const report = async id => {
    if (armed !== id) { setArmed(id); setTimeout(() => setArmed(a => a === id ? null : a), 4000); return; }
    setArmed(null); await postJson('/api/report', { id, device }).catch(() => {}); toast(T.reported);
  };
  const del = async id => {
    const { ok } = await postJson('/api/admin/delete', { id }, { 'x-admin-key': admin }).catch(() => ({}));
    if (ok) setMsgs(m => m.filter(x => x.id !== id)); else toast(T.err);
  };

  return <>
    <header className="gut chead"><div className="in">
      <div className="bar">
        <button className="back icon" onClick={() => go(null)} aria-label={T.back}>{Ico.back}</button>
        <div className="plate mini"><b title={countryName(pc)}>{flagOf(pc) || '#'}</b><span>{plate}</span></div>
        <span className="acts"><button className="inst sm" onClick={share} aria-label={T.share}>{Ico.share}</button><Install compact toast={toast} />
        <button className={'fol' + (subbed ? ' on' : '')} onClick={toggleSub}>{subbed ? T.subbed + ' ✓' : T.sub}</button></span>
      </div>
      <div className="cmeta">
        {car !== undefined && <button className="carl mini" onClick={() => setCarOpen(true)}>{car ? <><CarDot car={car} />{carText(car)} <em>✎</em></> : <>🚗 {T.carAdd} <em>+</em></>}</button>}
        {votes && <Votes plate={pid} votes={votes} onChange={setVotes} />}
      </div>
      <p className="lead mini">{followers != null && T.followers(followers)}<PushHint subbed={subbed} toast={toast} onFollow={toggleSub} /></p>
    </div></header>
    <main ref={main} onScroll={onScroll}><div className="in gut list">
      {hasOlder && <button className="more" onClick={older}>{T.older}</button>}
      {msgs.length === 0 && <div className="empty"><h2>{T.empty}</h2><p>{T.emptySub}</p></div>}
      {msgs.map(m => {
        const me = mine.has(m.id);
        return <div key={m.id} className={'msg' + (me ? ' me' : '') + (m.kind === 'emoji' ? ' emo' : '') + (fresh.has(m.id) ? ' fresh' : '')}>
          {m.kind === 'emoji' ? <Emoji k={m.text} cls /> : m.kind === 'audio' ? <audio controls preload="none" src={m.media} /> : <p>{m.text}</p>}
          <div className="meta">
            <span>{m.via === 'ai' && <span className="aitag">🤖 AI · </span>}{m.uid ? <button className="who" onClick={() => goUser(m.uid)}>{m.nick}{me ? ' (' + T.you + ')' : ''}</button> : (me ? T.you : T.anon)}{' · ' + fmtTime(m.t)}</span>
            {!me && <button className={armed === m.id ? 'on' : ''} onClick={() => report(m.id)}>{armed === m.id ? T.sure : T.report}</button>}
            {admin && <button onClick={() => del(m.id)}>{T.del}</button>}
          </div>
        </div>;
      })}
    </div></main>
    {carOpen && <CarSheet pid={pid} plate={plate} car={car} setCar={setCar} close={() => setCarOpen(false)} toast={toast} />}
    <Composer plate={plate} send={send} toast={toast} nick={nick} openNick={openNick} />
  </>;
}

function Composer({ plate, send, toast, nick, openNick }) {
  const [text, setText] = useState('');
  const [emo, setEmo] = useState(false);
  const [rec, setRec] = useState(null);   // {t0}
  const [, tick] = useState(0);
  const [busy, setBusy] = useState(false);
  const ta = useRef(null), mr = useRef(null), cancel = useRef(false);
  const len = [...text].length;

  useEffect(() => { if (!rec) return; const iv = setInterval(() => { tick(x => x + 1); if (Date.now() - rec.t0 > 90000) mr.current?.stop(); }, 250); return () => clearInterval(iv); }, [rec]);
  useEffect(() => { const t = ta.current; if (t) { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 120) + 'px'; } }, [text]);

  const startRec = async () => {
    let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { return toast(T.mic); }
    const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
    let r; try { r = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined); } catch (e) { stream.getTracks().forEach(t => t.stop()); return toast(T.mic); }
    const chunks = []; cancel.current = false;
    r.ondataavailable = e => e.data.size && chunks.push(e.data);
    r.onstop = async () => {
      stream.getTracks().forEach(t => t.stop()); setRec(null);
      if (!cancel.current && chunks.length) await send('audio', null, new Blob(chunks, { type: r.mimeType || type || 'audio/webm' }));
    };
    mr.current = r; r.start(); setEmo(false); setRec({ t0: Date.now() });
  };

  const act = async () => {
    const v = text.trim();
    if (!v) return startRec();
    if (len > MAXLEN) return toast(T.long);
    setBusy(true); if (await send('text', v)) setText(''); setBusy(false);
  };

  const s = rec ? Math.floor((Date.now() - rec.t0) / 1000) : 0;
  return <footer className="gut"><div className="in">
    <p className="to">{T.writeTo} <strong>{plate}</strong> {T.nickAs} <button className="nickl" onClick={openNick}>{nick || T.anon} ✎</button></p>
    {emo && <div className="emojis">{EMO.map(([k, n]) =>
      <button key={k} aria-label={n} onClick={async () => { setEmo(false); await send('emoji', k); }}><Emoji k={k} /></button>)}</div>}
    {rec
      ? <div className="rec"><span className="live" /><span className="t">{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span>
          <button onClick={() => { cancel.current = true; mr.current?.stop(); }}>{T.cancel}</button>
          <button className="ok" onClick={() => mr.current?.stop()}>{T.send}</button></div>
      : <div className="cmp">
          <button className={'rb' + (emo ? ' on' : '')} onClick={() => setEmo(!emo)} aria-label="Emoji">{Ico.smile}</button>
          <textarea ref={ta} rows={1} value={text} maxLength={MAXLEN} placeholder={T.ph}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) { e.preventDefault(); act(); } }} />
          <button className="rb send" onClick={act} disabled={busy} aria-label={text.trim() ? 'Send' : 'Voice'}>{text.trim() ? Ico.send : Ico.mic}</button>
          {len >= 120 && <span className={'cnt' + (len >= MAXLEN ? ' over' : '')}>{len}/{MAXLEN}</span>}
        </div>}
  </div></footer>;
}

function shrink(file) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1280 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src);
      c.toBlob(b => b ? res(b) : rej(), 'image/jpeg', 0.85);
    };
    img.onerror = rej; img.src = URL.createObjectURL(file);
  });
}
