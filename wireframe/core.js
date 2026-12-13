/* Prototype core: shared demo store, session, shell, dialogs, toasts, data tables, notifications, Q&A threads.
   Data lives in localStorage so actions in one role are visible in the others (also across open tabs). */
(function () {
  'use strict';
  const KEY = 'cms-proto-db', UKEY = 'cms-proto-user';
  const NOW = Date.parse('2026-12-09T10:30:00+05:30'), DAY = 864e5;
  const db = {};
  // Short code a team lead shares so teammates can join (self-registration)
  const teamCode = t => { let h = 0; for (const ch of t.id + t.name) h = (h * 31 + ch.charCodeAt(0)) >>> 0; const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let out = ''; for (let i = 0; i < 6; i++) { out += c[h % c.length]; h = Math.floor(h / c.length) + (i + 7) * 2654435761 % 1000003; } return out.slice(0, 3) + '-' + out.slice(3); };
  // Default rubric. Each event has its own rubric, created by the organiser and shown to participants: [key, criterion, what judges look for]
  const CRITERIA = [['problem', 'Problem and market', 'How clear and real the problem is, and how big the market is'], ['model', 'Business model', 'How the idea makes money and reaches customers'], ['fin', 'Financials', 'Costs, revenue and assumptions that hold together'], ['pres', 'Presentation', 'How clearly the team explains and defends the idea']];
  function setDb(o) {
    Object.keys(db).forEach(k => delete db[k]); Object.assign(db, o);
    // AI features (on demand): stored summaries, LinkedIn drafts, provider settings
    db.summaries = db.summaries || {}; db.posts = db.posts || []; db.payouts = db.payouts || {};
    (db.events || []).forEach(e => { e.venues = e.venues || []; e.prizes = e.prizes || { enabled: false, amounts: { Winner: 0, 'Runner-up': 0, Finalist: 0 } }; });
    ['forum', 'threads', 'broadcasts', 'windows', 'slots', 'surveys', 'responses'].forEach(k => { db[k] = db[k] || []; }); db.avail = db.avail || {}; db.booking = db.booking || {}; db.colleges = db.colleges || []; db.assign = db.assign || {}; db.finals = db.finals || {}; db.colleges.forEach(c => { if (!c.guides) c.guides = c.guide && c.guide.name ? [c.guide] : []; delete c.guide; });
    db.orgSettings = db.orgSettings || { 'u-kavita': { certificates: false, exports: false, consent: false } };
    db.google = db.google || { connected: false, account: '', edition: '' };
    (db.events || []).forEach(e => { if (e.judgesNeeded == null) e.judgesNeeded = 1; if (e.selfReg == null) e.selfReg = false; if (e.maxVersions == null) e.maxVersions = 3; if (!e.rubric) e.rubric = CRITERIA.map(c => c.slice()); if (!e.rules) e.rules = []; if (!e.contact) e.contact = { name: '', email: '', phone: '', hours: '' }; });
    (db.teams || []).forEach(t => { if (!t.topicStatus) t.topicStatus = 'approved'; if (!t.code) t.code = teamCode(t); });
    (db.milestones || []).forEach(m => { m.presentation = m.presentation || 'none'; m.slotMin = m.slotMin || 20; });
    db.integrations = Object.assign({ aiSum: true, aiPost: true, aiProvider: 'NVIDIA NIM' }, db.integrations || {});
  }
  function load() {
    let o = null; try { o = JSON.parse(localStorage.getItem(KEY)); } catch (e) { o = null; }
    if (!o || o.v !== window.SEED_VERSION) { o = window.makeSeed(); localStorage.setItem(KEY, JSON.stringify(o)); }
    setDb(o);
  }
  const save = () => localStorage.setItem(KEY, JSON.stringify(db));
  function resetDb() { localStorage.removeItem(KEY); load(); }
  load();

  /* ---------- helpers ---------- */
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const F1 = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const F2 = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' });
  const fmt = iso => { const t = iso ? new Date(iso) : null; return t && !isNaN(t) ? F1.format(t) : 'Not set'; };
  const fmtD = iso => iso ? F2.format(new Date(iso.length === 10 ? iso + 'T12:00:00+05:30' : iso)) : 'Not set';
  function toInput(iso) { if (!iso) return ''; const d = new Date(Date.parse(iso) + 330 * 60000); return d.toISOString().slice(0, 16); }
  const fromInput = v => v ? v + ':00+05:30' : '';
  // Same IST format as the seed data, so timestamps sort correctly as text.
  const ist = ms => new Date(ms + 330 * 60000).toISOString().slice(0, 19) + '+05:30';
  function stamp() { db.tick = (db.tick || 0) + 1; return ist(NOW + db.tick * 60000); }
  function left(iso) {
    const d = Date.parse(iso) - NOW; if (d <= 0) return 'deadline passed';
    const days = Math.floor(d / DAY), h = Math.floor(d % DAY / 36e5), m = Math.floor(d % 36e5 / 6e4);
    const pl = (x, w) => x + ' ' + w + (x === 1 ? '' : 's');
    return days ? pl(days, 'day') + ' ' + pl(h, 'hour') + ' left' : h ? pl(h, 'hour') + ' ' + m + ' min left' : m + ' min left';
  }
  const size = b => b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
  const ext = nm => (nm.includes('.') ? nm.split('.').pop() : 'file').slice(0, 4).toUpperCase();
  const nid = p => p + (++db.seq.n);
  const plural = (n, w, ws) => n + ' ' + (n === 1 ? w : (ws || w + 's'));
  const ICONS = {
    dashboard: '<rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>', search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5M12 3v12"/>', plus: '<path d="M5 12h14M12 5v14"/>',
    eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>', lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    alert: '<path d="m21.7 18-8-14a2 2 0 0 0-3.4 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3"/><path d="M12 9v4M12 17h.01"/>', info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
    trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
    message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    megaphone: '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
    gavel: '<path d="m14.5 12.5-8 8a2.12 2.12 0 1 1-3-3l8-8"/><path d="m16 16 6-6"/><path d="m8 8 6-6"/><path d="m9 7 8 8"/><path d="m21 11-8-8"/>',
    activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
    cog: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
    house: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .71-1.53l7-6a2 2 0 0 1 2.58 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    clipboard: '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4M12 16h4M8 11h.01M8 16h.01"/>',
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
    calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    briefcase: '<rect width="20" height="14" x="2" y="7" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
    filetext: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    book: '<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/>',
    external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    panelLeft: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/>',
    layers: '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
    flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22v-7"/>',
    award: '<circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/>',
    presentation: '<path d="M2 3h20"/><path d="M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3"/><path d="m7 21 5-5 5 5"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.59 13.51 6.83 3.98"/><path d="m15.41 6.51-6.82 3.98"/>',
    helpq: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
    checksq: '<path d="m9 11 3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>', clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>', link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>'
  };
  const ic = n => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ''}</svg>`;

  /* ---------- lookups ---------- */
  const user = id => id === 'system' ? { id, name: 'System', role: 'system' } : (db.users.find(u => u.id === id) || { id, name: 'Unknown user', role: '' });
  const evt = id => db.events.find(e => e.id === id);
  const msOf = ev => db.milestones.filter(m => m.ev === ev).sort((a, b) => a.seq - b.seq);
  const msById = id => db.milestones.find(m => m.id === id);
  const team = id => db.teams.find(t => t.id === id);
  const teamsOf = ev => db.teams.filter(t => t.ev === ev);
  const myTeam = (ev, uid) => db.teams.find(t => t.ev === ev && t.members.includes(uid));
  const isFirst = m => msOf(m.ev)[0] === m;
  const isLast = m => { const a = msOf(m.ev); return a[a.length - 1] === m; };
  function msState(m) {
    const o = Date.parse(m.opens), d = Date.parse(m.deadline);
    if (NOW < o) return 'upcoming';
    if (NOW <= d) return 'open';
    if (m.teamSubmits && NOW <= d + DAY) return 'grace';
    return 'completed';
  }
  const subs = (t, m) => db.submissions.filter(x => x.team === t.id && x.ms === m.id && x.status === 'submitted').sort((a, b) => b.version - a.version);
  const latest = (t, m) => subs(t, m)[0];
  const draftOf = (t, m) => db.submissions.find(x => x.team === t.id && x.ms === m.id && x.status === 'draft');
  const dKey = (m, t) => m.ev + '|' + m.id + '|' + t.id;
  const decision = (m, t) => db.decisions[dKey(m, t)] || '';
  const isPub = m => !!db.published[m.ev + '|' + m.id];
  const qaMs = ev => msOf(ev).filter(m => m.qa);
  const ticketsOf = ev => db.tickets.filter(k => k.ev === ev);
  const evalsFor = (m, t) => db.evals.filter(v => v.ms === m.id && v.team === t.id);
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  // Judges take part only in the last stage; earlier stages are reviewed by the organiser without a rubric
  const judgedStage = m => !!m && (isLast(m) || m.presentation === 'live');
  const rubricOf = ev => { const e = ev && evt(ev); return e && e.rubric && e.rubric.length ? e.rubric : CRITERIA; };
  const evalScore = v => { const m = msById(v.ms); return avg(rubricOf(m && m.ev).map(c => v.scores[c[0]]).filter(x => x !== '' && x != null).map(Number)); };
  const RESULTS = ['Winner', 'Runner-up', 'Finalist', 'Participant'];
  const reqAttrs = ev => db.attrs.filter(a => ev.attrReq[a.key]);
  // A profile value counts as filled when text is non-empty, a repeating section has an entry, or education has the graduation institution
  const filled = (prof, key) => { const v = (prof || {})[key]; if (typeof v === 'boolean') return true; if (Array.isArray(v)) return v.length > 0; if (v && typeof v === 'object') return !!String((v.graduation || {}).institution || '').trim(); return !!String(v == null ? '' : v).trim(); };
  const missing = (u, ev) => reqAttrs(ev).filter(a => !filled(u.profile, a.key)).map(a => a.label);
  const gaps = t => { const ev = evt(t.ev); return t.members.map(id => ({ u: user(id), miss: missing(user(id), ev) })).filter(x => x.miss.length); };
  const judgesOf = ev => db.users.filter(u => ((u.role === 'judge' && (u.events || []).includes(ev)) || (u.role === 'faculty' && (u.judging || []).includes(ev))) && u.status !== 'disabled');
  // Events a user judges: judges use u.events; faculty given a judge role by the organiser use u.judging
  // Finals: one judge per team. Meet finals take the judge from the team's session slot; other finals use the organiser's mapping.
  const isMeetFinal = m => m.presentation === 'live';
  const finalJudge = (m, t) => isMeetFinal(m) ? ((db.slots.find(s => s.ms === m.id && s.team === t.id && s.judge) || {}).judge || '') : ((db.assign[m.id] || {})[t.id] || '');
  const finalsStarted = m => !!db.finals[m.id];
  const judgeEvs = u => u.role === 'faculty' ? (u.judging || []) : (u.events || []);
  const collegeByName = n => db.colleges.find(c => c.name === n);
  const participantsOf = ev => [...new Set(teamsOf(ev).flatMap(t => t.members))];
  const roleIn = (u, t) => u.role === 'organiser' ? 'Organiser' : u.role === 'participant' ? (t && t.spoc === u.id ? 'SPOC' : 'Member') : u.role[0].toUpperCase() + u.role.slice(1);
  function nextMs(ev) { return msOf(ev).find(m => m.teamSubmits && (msState(m) === 'open' || msState(m) === 'grace')); }

  function blockers(t, m, uid) {
    const ev = evt(t.ev), b = [];
    if (ev.status !== 'live') b.push('Submissions are closed for this event.');
    if (!m.teamSubmits) b.push('Teams do not submit for ' + m.name + '.');
    if (uid && t.spoc !== uid) b.push('Only the Team Leader (' + user(t.spoc).name + ') can submit.');
    if (t.status === 'overdue') b.push('Your team is overdue. The organiser will decide whether you can continue.');
    if (t.status === 'closed') b.push('Your team\'s participation was closed by the organiser.');
    if (t.status === 'eliminated') b.push('Your team did not progress past an elimination round.');
    const st = msState(m);
    if (st === 'upcoming') b.push(m.name + ' opens ' + fmt(m.opens) + '.');
    if (st === 'completed' && m.teamSubmits && !(t.lateOk || []).includes(m.id)) b.push('The deadline and the 1 day grace period have passed.');
    const prev = msOf(m.ev).filter(x => x.seq < m.seq && x.teamSubmits).pop();
    if (prev && !latest(t, prev) && t.status === 'active') b.push('Complete ' + prev.seq + ' · ' + prev.name + ' first.');
    else if (prev && prev.gonogo && !isPub(prev) && t.status === 'active') b.push('Waiting for the organiser to publish the ' + prev.name + ' results. Qualified teams move on together.');
    // Up to 3 submitted versions per stage; the latest one is judged
    if (subs(t, m).length >= (ev.maxVersions || 3)) b.push('Your team has used all ' + (ev.maxVersions || 3) + ' versions for ' + m.name + '. The latest version is the one judged.');
    gaps(t).forEach(g => b.push(g.u.name + ' is missing ' + g.miss.join(', ') + '.'));
    return b;
  }

  /* ---------- badges ---------- */
  const B = (c, t) => `<span class="badge ${c}">${esc(t)}</span>`;
  const LIFE = ['draft', 'live', 'participation_closed', 'evaluation_closed', 'disclosed'];
  const EVS = { draft: ['s-pend', 'Draft'], live: ['s-ok', 'Live'], participation_closed: ['s-warn', 'Closed for participants'], evaluation_closed: ['s-pend', 'Closed for judges & organiser'], disclosed: ['s-pend', 'Results disclosed'] };
  const TSB = { active: ['s-ok', 'Active'], overdue: ['s-red', 'Overdue'], closed: ['s-fail', 'Closed (delay)'], eliminated: ['s-fail', 'Eliminated (No-Go)'] };
  const TKB = { 'Open': 's-pend', 'Awaiting team': 's-warn', 'Awaiting organiser': 's-warn', 'Resolved': 's-ok', 'Reopened': 's-fail' };
  const evBadge = s => B(EVS[s][0], EVS[s][1]);
  const teamBadge = s => B(TSB[s][0], TSB[s][1]);
  const tkBadge = s => B(TKB[s] || 's-pend', s);
  function msBadge(m) {
    const s = msState(m);
    if (!m.teamSubmits && (s === 'open' || s === 'grace')) return B('s-warn', 'Judges and organiser only');
    return { upcoming: B('s-pend', 'Upcoming'), open: B('s-ok', 'Open'), grace: B('s-red', 'Grace period'), completed: B('s-pend', 'Completed') }[s];
  }
  function subBadge(t, m) { const l = latest(t, m), d = draftOf(t, m); return l ? B('s-ok', 'Submitted v' + l.version) : d ? B('s-pend', 'Draft') : B('s-pend', 'Not started'); }
  const decBadge = o => !o ? '' : o === 'No-Go' ? B('s-fail', 'No-Go') : o === 'Participant' ? B('s-pend', o) : B('s-ok', o);

  /* ---------- session, events, audit ---------- */
  const me = () => { const id = sessionStorage.getItem(UKEY); return id ? db.users.find(u => u.id === id) : null; };
  const signIn = id => sessionStorage.setItem(UKEY, id);
  const signOut = () => sessionStorage.removeItem(UKEY);
  function notify(uids, o) { [...new Set(uids)].filter(Boolean).forEach(u => db.notifs.unshift(Object.assign({ id: nid('n'), user: u, at: stamp(), read: false }, o))); }
  function log(action, obj, note, ev) { db.audit.unshift({ id: nid('a'), at: stamp(), who: (me() || { id: 'system' }).id, action, obj, note: note || '', ev: ev || '' }); }
  const unread = () => { const u = me(); return u ? db.notifs.filter(x => x.user === u.id && !x.read).length : 0; };
  function commit(msg, undo) { save(); render(); if (msg) toast(msg, undo); }
  function withUndo(fn, msg) { const snap = JSON.stringify(db); fn(); commit(msg, () => { setDb(JSON.parse(snap)); save(); render(); toast('Undone'); }); }

  /* ---------- toast ---------- */
  function toast(msg, undo) {
    let box = $('#toasts');
    if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.className = 'toasts'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
    const t = document.createElement('div'); t.className = 'toast';
    t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button type="button" data-u>Undo</button>' : ''}<button type="button" class="x" aria-label="Dismiss">×</button>`;
    box.appendChild(t);
    const kill = () => t.remove(); let tm = setTimeout(kill, 5000);
    t.onmouseenter = () => clearTimeout(tm); t.onmouseleave = () => { tm = setTimeout(kill, 2500); };
    t.querySelector('.x').onclick = kill;
    if (undo) t.querySelector('[data-u]').onclick = () => { kill(); undo(); };
  }

  /* ---------- dialogs and sheets ---------- */
  function formValues(f) {
    const v = {};
    $$('[name]', f).forEach(el => {
      if (el.type === 'checkbox') {
        if ($$(`[name="${el.name}"]`, f).length > 1) { v[el.name] = v[el.name] || []; if (el.checked) v[el.name].push(el.value); }
        else v[el.name] = el.checked;
      } else if (el.type === 'radio') { if (el.checked) v[el.name] = el.value; else if (!(el.name in v)) v[el.name] = ''; }
      else if (el.type !== 'file') v[el.name] = el.value.trim();
    });
    return v;
  }
  function fieldError(form, name, msg) {
    const el = $(`[name="${name}"]`, form); if (!el) return;
    el.classList.add('err'); el.setAttribute('aria-invalid', 'true');
    const e = document.createElement('div'); e.className = 'errt'; e.textContent = msg; e.dataset.err = '1';
    (el.closest('.fld') || el.parentNode).appendChild(e);
  }
  function modal(o) {
    const prev = document.activeElement;
    const ov = document.createElement('div'); ov.className = 'overlay' + (o.sheet ? ' right' : '');
    const foot = `<div class="foot"><button type="button" class="btn o" data-close>${esc(o.cancel || 'Cancel')}</button>${o.ok === false ? '' : `<button type="submit" class="btn ${o.danger ? 'd' : 'p'}" data-ok>${esc(o.ok || 'Save')}</button>`}</div>`;
    ov.innerHTML = o.sheet
      ? `<form class="sheet" role="dialog" aria-modal="true" aria-labelledby="mdl-t" novalidate><div class="sh"><div><h2 id="mdl-t" class="h3">${esc(o.title)}</h2>${o.sub ? `<div class="xs muted">${o.sub}</div>` : ''}</div><button type="button" class="btn ic" data-close aria-label="Close">${ic('x')}</button></div><div class="sbd">${o.body || ''}</div>${foot}</form>`
      : `<form class="dialog${o.wide ? ' wide' : ''}" role="${o.danger ? 'alertdialog' : 'dialog'}" aria-modal="true" aria-labelledby="mdl-t" novalidate><h2 id="mdl-t" class="h3" style="margin-bottom:4px">${esc(o.title)}</h2>${o.sub ? `<p class="xs muted">${o.sub}</p>` : ''}<div class="mt3">${o.body || ''}</div>${foot}</form>`;
    document.body.appendChild(ov);
    const form = $('form', ov), okb = $('[data-ok]', form);
    let done = false; const close = () => { ov.remove(); if (!done && o.onCancel) o.onCancel(); if (prev && prev.focus && document.body.contains(prev)) prev.focus(); };
    $$('[data-close]', ov).forEach(b => b.onclick = close);
    ov.addEventListener('mousedown', e => { if (e.target === ov) close(); });
    ov.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
      if (e.key === 'Tab') { const f = $$('button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled])', form).filter(x => x.offsetParent !== null); if (!f.length) return; const a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } }
    });
    if (o.confirmText && okb) {
      const sync = () => { const ok = ($('[name=confirm]', form) || {}).value === o.confirmText; okb.disabled = !ok; };
      form.addEventListener('input', sync); sync();
    }
    form.addEventListener('submit', e => {
      e.preventDefault(); if (okb && okb.disabled) return;
      $$('[data-err]', form).forEach(x => x.remove()); $$('.err', form).forEach(x => { x.classList.remove('err'); x.removeAttribute('aria-invalid'); });
      const r = o.onOk ? o.onOk(formValues(form), form) : true;
      if (r !== false) { done = true; close(); } else { const bad = $('.err', form); if (bad) bad.focus(); }
    });
    if (o.onMount) o.onMount(form, close);
    setTimeout(() => { const f = (o.danger ? $('[name=confirm]', form) || $('[data-close]', form) : $('input:not([type=hidden]):not([readonly]),select,textarea', form)) || okb; if (f) f.focus(); }, 20);
    return { close, form };
  }
  function F(label, name, o) {
    o = o || {}; const fid = 'f-' + name + '-' + Math.floor(Math.random() * 1e6);
    const attrs = `id="${fid}" name="${name}"${o.req ? ' aria-required="true"' : ''}${o.ro ? ' readonly' : ''}${o.dis ? ' disabled' : ''}${o.ph ? ` placeholder="${esc(o.ph)}"` : ''}${o.attrs ? ' ' + o.attrs : ''}`;
    let c;
    if (o.type === 'select') c = `<select class="in" ${attrs}>${(o.options || []).map(x => { const [v, l, d] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(v)}"${String(v) === String(o.value) ? ' selected' : ''}${d ? ' disabled' : ''}>${esc(l)}</option>`; }).join('')}</select>`;
    else if (o.type === 'textarea') c = `<textarea class="in" ${attrs} rows="${o.rows || 3}">${esc(o.value)}</textarea>`;
    else c = `<input class="in" type="${o.type || 'text'}" ${attrs} value="${esc(o.value)}">`;
    return `<div class="fld"><label class="lbl" for="${fid}">${esc(label)}${o.req ? ' <span class="req" aria-hidden="true">*</span>' : ''}${o.opt ? ' <span class="xs muted">(optional)</span>' : ''}</label>${c}${o.help ? `<div class="help">${o.help}</div>` : ''}</div>`;
  }
  const confirmBox = o => modal(Object.assign({ ok: o.ok || 'Confirm' }, o));
  const alertBox = (title, body) => modal({ title, body: `<p class="xs">${body}</p>`, ok: false, cancel: 'Close' });

  /* ---------- data tables ---------- */
  const TST = {}, TCF = {};
  function table(id, cfg) { TCF[id] = cfg; if (!TST[id]) TST[id] = { q: '', f: {}, sort: cfg.sort || null, dir: cfg.dir || 'asc', sel: new Set() }; return `<div class="dt" data-t="${id}"></div>`; }
  const tstate = id => TST[id];
  function tRows(id) {
    const c = TCF[id], s = TST[id]; let r = c.rows.slice();
    if (s.q) { const q = s.q.toLowerCase(); r = r.filter(x => c.search(x).toLowerCase().includes(q)); }
    (c.filters || []).forEach(f => { const v = s.f[f.key]; if (v) r = r.filter(x => f.match ? f.match(x, v) : String(f.get(x)) === v); });
    if (s.sort) { const col = c.cols.find(k => k.key === s.sort); if (col && col.sort) r.sort((a, b) => { const A = col.sort(a), Bv = col.sort(b); return (A > Bv ? 1 : A < Bv ? -1 : 0) * (s.dir === 'asc' ? 1 : -1); }); }
    return r;
  }
  function mountTables() {
    $$('[data-t]').forEach(el => {
      const id = el.dataset.t, c = TCF[id], s = TST[id];
      const filt = (c.filters || []).map(f => `<label class="sr-only" for="tf-${id}-${f.key}">${esc(f.label)}</label><select class="in sm" id="tf-${id}-${f.key}" data-tf="${f.key}"><option value="">${esc(f.label)}: All</option>${f.options.map(o => `<option${s.f[f.key] === o ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`).join('');
      el.innerHTML = (c.search || c.filters || c.tools ? `<div class="toolbar">${c.search ? `<div class="rel" style="width:260px;max-width:100%"><label class="sr-only" for="ts-${id}">Search ${esc(c.noun)}</label><input class="in" type="search" id="ts-${id}" data-ts placeholder="${esc(c.ph || 'Search ' + c.noun)}" value="${esc(s.q)}" autocomplete="off"></div>` : ''}${filt}<span class="grow"></span>${c.tools || ''}</div>` : '') +
        `<div class="tbl"><div data-bulk></div><div class="tscroll"><table class="t"></table></div></div><div class="tfoot"><span data-count></span><span data-hint></span></div>`;
      const inp = $('[data-ts]', el);
      if (inp) inp.addEventListener('input', () => { s.q = inp.value; s.sel.clear(); draw(id); });
      el.addEventListener('change', e => {
        if (e.target.dataset.tf) { s.f[e.target.dataset.tf] = e.target.value; s.sel.clear(); draw(id); }
        if (e.target.dataset.all) { tRows(id).forEach(r => e.target.checked ? s.sel.add(c.key(r)) : s.sel.delete(c.key(r))); draw(id); }
        if (e.target.dataset.row) { e.target.checked ? s.sel.add(e.target.dataset.row) : s.sel.delete(e.target.dataset.row); draw(id); }
      });
      el.addEventListener('click', e => {
        const sb = e.target.closest('[data-sort]'); if (sb) { const k = sb.dataset.sort; if (s.sort === k) s.dir = s.dir === 'asc' ? 'desc' : 'asc'; else { s.sort = k; s.dir = 'asc'; } draw(id); }
        if (e.target.closest('[data-clear]')) { s.q = ''; s.f = {}; if (inp) inp.value = ''; $$('[data-tf]', el).forEach(x => x.value = ''); draw(id); }
        if (e.target.closest('[data-selnone]')) { s.sel.clear(); draw(id); }
        const bb = e.target.closest('[data-bulk-i]'); if (bb) { const b = c.bulk[+bb.dataset.bulkI]; const ids = [...s.sel]; b.run(ids, () => { s.sel.clear(); }); }
      });
      draw(id);
    });
  }
  function draw(id) {
    const el = $(`[data-t="${id}"]`); if (!el) return;
    const c = TCF[id], s = TST[id], tbl = $('table', el), all = tRows(id);
    [...s.sel].forEach(k => { if (!c.rows.some(r => c.key(r) === k)) s.sel.delete(k); });
    const nc = c.cols.length + (c.bulk ? 1 : 0);
    const head = '<thead><tr>' + (c.bulk ? `<th style="width:34px"><input type="checkbox" data-all="1" aria-label="Select all rows"></th>` : '') +
      c.cols.map(k => k.sort ? `<th scope="col" aria-sort="${s.sort === k.key ? (s.dir === 'asc' ? 'ascending' : 'descending') : 'none'}"${k.right ? ' class="right"' : ''}><button type="button" class="sh" data-sort="${k.key}">${esc(k.label)}<span class="si" aria-hidden="true">${s.sort === k.key ? (s.dir === 'asc' ? '▲' : '▼') : '↕'}</span></button></th>` : `<th scope="col"${k.right ? ' class="right"' : ''}>${k.label ? esc(k.label) : '<span class="sr-only">Actions</span>'}</th>`).join('') + '</tr></thead>';
    const box = h => `<tbody><tr><td colspan="${nc}">${h}</td></tr></tbody>`;
    if (!c.rows.length) { tbl.innerHTML = head + box(empty(c.empty || { title: 'No ' + c.noun + ' yet' })); $('[data-count]', el).textContent = ''; $('[data-bulk]', el).innerHTML = ''; return; }
    if (!all.length) { tbl.innerHTML = head + box(empty({ icon: 'search', title: 'No results found', desc: 'Try adjusting your search or filters.', cta: '<button type="button" class="btn o sm" data-clear>Clear filters</button>' })); $('[data-count]', el).textContent = 'Showing 0 of ' + c.rows.length + ' ' + c.noun; $('[data-bulk]', el).innerHTML = ''; return; }
    tbl.innerHTML = head + '<tbody>' + all.map(r => { const k = c.key(r); return `<tr${s.sel.has(k) ? ' class="sel"' : ''}>` + (c.bulk ? `<td><input type="checkbox" data-row="${esc(k)}" aria-label="Select ${esc(c.name ? c.name(r) : k)}"${s.sel.has(k) ? ' checked' : ''}></td>` : '') + c.cols.map(col => `<td${col.right ? ' class="right"' : ''}>${col.render ? col.render(r) : esc(r[col.key])}</td>`).join('') + '</tr>'; }).join('') + '</tbody>';
    const ha = $('[data-all]', el); if (ha) { const n = all.filter(r => s.sel.has(c.key(r))).length; ha.checked = n > 0 && n === all.length; ha.indeterminate = n > 0 && n < all.length; }
    const bb = $('[data-bulk]', el);
    if (c.bulk) bb.innerHTML = s.sel.size ? `<div class="bulk" role="region" aria-label="Bulk actions"><b>${s.sel.size} selected</b><span class="grow"></span>${c.bulk.map((b, i) => `<button type="button" class="btn sm ${b.danger ? 'dg' : 'o'}" data-bulk-i="${i}">${esc(b.label)}</button>`).join('')}<button type="button" class="btn g sm" data-selnone>Clear selection</button></div>` : `<div class="bulk" style="background:transparent;color:hsl(var(--muted-foreground))"><span class="xs">Select rows to: ${c.bulk.map(b => esc(b.label)).join(', ')}</span></div>`;
    $('[data-count]', el).textContent = all.length === c.rows.length ? 'Showing ' + plural(all.length, c.noun1 || c.noun.replace(/s$/, ''), c.noun) : `Showing ${all.length} of ${c.rows.length} ${c.noun}`;
    $('[data-hint]', el).textContent = c.hint || '';
  }
  function empty(o) { return `<div class="empty"><div class="ei" aria-hidden="true">${ic(o.icon || 'info')}</div><div class="h3">${esc(o.title)}</div>${o.desc ? `<p>${esc(o.desc)}</p>` : ''}${o.cta || ''}</div>`; }

  /* ---------- shell and router ---------- */
  const UI = { pop: null, open: {}, tab: {} };
  let APP = null;
  const ROLE_TITLE = { organiser: 'Event organiser', participant: 'Participant', judge: 'Judge', faculty: 'Faculty', sponsor: 'Sponsor', admin: 'Platform admin' };
  // Sidebar icons per nav key (flat Lucide icons, as in the shadcn sidebar). Second-level items show no icon.
  const NAV_ICON = { overview: 'activity', ev: 'activity', milestones: 'layers', teams: 'users', team: 'users', qa: 'helpq', present: 'presentation', evaluation: 'checksq', closure: 'flag', posts: 'share', ws: 'briefcase', results: 'award', forum: 'message', colleges: 'house', help: 'book', dashboard: 'dashboard', events: 'trophy', messages: 'message', announce: 'megaphone', judges: 'gavel', notifications: 'bell', acct: 'cog', settings: 'cog', home: 'house', profile: 'user',
    survey: 'clipboard', queue: 'inbox', avail: 'calendar', open: 'briefcase', audit: 'filetext' };
  function navItem(href, label, key, cur, count, icon) {
    const on = key === cur, ico = icon || NAV_ICON[key] || (APP && APP.role === 'admin' && key === 'events' ? 'list' : '');
    return `<a class="it${on ? ' on' : ''}" href="${href}"${on ? ' aria-current="page"' : ''} data-tip="${esc(label)}${count ? ' (' + esc(String(count)) + ')' : ''}">${ico ? ic(ico) : `<span class="ico ini" aria-hidden="true">${esc(label.replace(/[^A-Za-z0-9]/g, '').slice(0, 1).toUpperCase())}</span>`}<span class="nl">${esc(label)}</span>${count ? `<span class="cnt">${count}</span>` : ''}</a>`;
  }
  // Wrap everything after the first group label as a second-level sub-menu (indented, left border, no icons)
  function navLevels(html) {
    const i = html.indexOf('<div class="lbl">'); if (i < 0) return `<div class="navg">${html}</div>`;
    const j = html.indexOf('</div>', i) + 6, label = html.slice(i, j).replace(/<[^>]+>/g, '');
    return `<div class="navg">${html.slice(0, i)}</div>${html.slice(i, j)}<div class="navsub" role="group" aria-label="${esc(label)}">${html.slice(j)}</div>`;
  }
  function render(focusMain) {
    const u = me(); if (!APP) return;
    if (!u || (u.role !== APP.role && !(APP.role === 'judge' && u.role === 'faculty' && (u.judging || []).length))) { location.href = 'index.html'; return; }
    const ae = document.activeElement, fid = ae && ae.id, pos = ae && ae.selectionStart;
    const path = location.hash.replace(/^#/, '') || '/';
    let out = null, params = {};
    for (const [re, fn] of APP.routes) { const m = path.match(re); if (m) { params = m.groups || {}; out = fn(params); break; } }
    if (!out) { location.hash = '#/'; return; }
    const crumbs = (out.crumbs || []).map((c, i, a) => i < a.length - 1 && c[1] ? `<a href="${c[1]}">${esc(c[0])}</a> › ` : `<b>${esc(c[0])}</b>`).join('');
    const nu = unread();
    const mine = db.notifs.filter(n => n.user === u.id).slice(0, 8);
    const bellPop = UI.pop === 'bell' ? `<div class="popover" role="dialog" aria-label="Notifications"><div class="row between" style="padding:10px 14px;border-bottom:1px solid hsl(var(--border))"><b>Notifications</b>${nu ? '<button type="button" class="ulink xs" data-a="readAll">Mark all as read</button>' : ''}</div><div class="pop-list">${mine.length ? mine.map(notifItem).join('') : empty({ icon: 'bell', title: 'No notifications', desc: 'You are all caught up.' })}</div><div style="padding:8px 14px"><a class="ulink xs" href="#/notifications">View all notifications</a></div></div>` : '';
    const userPop = UI.pop === 'user' ? `<div class="popover pop-menu" role="menu"><div style="padding:8px 10px"><div class="m">${esc(u.name)}</div><div class="xs muted">${esc(u.email)}</div><div class="xs muted">${esc(ROLE_TITLE[u.role])}</div></div><div class="hr" style="margin:4px 0"></div>${APP.menu ? APP.menu() : ''}<button type="button" class="mi" role="menuitem" data-a="changePw">Change password</button><button type="button" class="mi" role="menuitem" data-a="switchRole">Switch role</button><button type="button" class="mi" role="menuitem" data-a="resetDemo">Reset demo data</button><div class="hr" style="margin:4px 0"></div><button type="button" class="mi" role="menuitem" data-a="signOut">Sign out</button></div>` : '';
    document.getElementById('app').innerHTML = `<a class="skip" href="#view" data-a="skip">Skip to content</a><div class="app">
      <aside class="sb" id="sidebar" aria-label="Main navigation"><div class="brand"><span class="logo">CM</span><span class="bt">Competitions<small>${esc(ROLE_TITLE[u.role])} · works with PlacementHub</small></span></div>
        <div class="ws" title="Workspace"><span>Westbridge Institute of Tech.</span></div><nav aria-label="Pages">${navLevels(APP.nav(params, out.nav))}</nav>
        <div class="foot"><a class="it" href="#" data-a="openPH" data-tip="Open PlacementHub">${ic('external')}<span class="nl">Open PlacementHub</span></a></div></aside>
      <div class="mn"><header class="hd"><button type="button" class="btn ic menubtn" data-a="navToggle" aria-label="Open navigation">${ic('menu')}</button><button type="button" class="btn ic sbtoggle" data-a="sbCollapse" aria-controls="sidebar" aria-expanded="${!document.body.classList.contains('sb-collapsed')}" aria-label="${document.body.classList.contains('sb-collapsed') ? 'Expand' : 'Collapse'} sidebar" title="${document.body.classList.contains('sb-collapsed') ? 'Expand' : 'Collapse'} sidebar (Ctrl+B)">${ic('panelLeft')}</button><nav class="crumb" aria-label="Breadcrumb">${crumbs}</nav><span class="sp"></span>
        <span class="democlock" title="The prototype runs on a fixed date">Demo date: Wed 9 Dec 2026, 10:30 IST</span>
        <div class="rel"><button type="button" class="bell" data-a="bell" aria-label="Notifications, ${nu} unread" aria-expanded="${UI.pop === 'bell'}">${ic('bell')}${nu ? '<span class="d"></span>' : ''}</button>${bellPop}</div>
        <div class="rel"><button type="button" class="av" data-a="userMenu" aria-label="Account menu for ${esc(u.name)}" aria-expanded="${UI.pop === 'user'}">${esc(initials(u.name))}</button>${userPop}</div></header>
        ${out.banner || ''}<main class="ct" id="view" tabindex="-1">${out.html}</main></div></div>`;
    mountTables();
    if (out.after) out.after();
    if (focusMain) { const h = $('#view h1'); window.scrollTo(0, 0); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); } }
    else if (fid) { const el = document.getElementById(fid); if (el) { el.focus({ preventScroll: true }); try { if (pos != null) el.setSelectionRange(pos, pos); } catch (e) { /* not a text input */ } } }
  }
  const initials = nm => nm.replace(/^(Dr|Prof)\.\s*/, '').split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  function notifItem(n) { return `<button type="button" class="feed-i${n.read ? '' : ' un'}" data-a="openNotif" data-x="${n.id}"><span class="ty" aria-hidden="true">${ic({ deadline: 'clock', delay: 'alert', profile: 'alert', qa: 'info', topic: 'info', closure: 'lock', result: 'check' }[n.type] || 'bell')}</span><span class="grow"><span class="m" style="display:block">${esc(n.title)}${n.read ? '' : '<span class="sr-only"> (unread)</span>'}</span><span class="xs muted" style="display:block">${esc(n.body)}</span><span class="xxs muted">${fmt(n.at)}</span></span>${n.read ? '' : '<span class="dot" aria-hidden="true"></span>'}</button>`; }
  function notifPage() {
    const u = me(), f = UI.tab.notif || 'all';
    const list = db.notifs.filter(n => n.user === u.id && (f === 'all' || !n.read));
    return { nav: 'notifications', crumbs: [['Notifications']], html: `<div class="ph"><div><h1>Notifications</h1><p>System events for you, such as upcoming deadlines, Q&amp;A replies and closure. The same events are sent by email.</p></div>${unread() ? '<button type="button" class="btn o" data-a="readAll">Mark all as read</button>' : ''}</div>
      <div class="tabs" role="tablist"><button type="button" role="tab" class="tab${f === 'all' ? ' on' : ''}" aria-selected="${f === 'all'}" data-a="setTab" data-x="notif|all">All</button><button type="button" role="tab" class="tab${f === 'unread' ? ' on' : ''}" aria-selected="${f === 'unread'}" data-a="setTab" data-x="notif|unread">Unread ${unread()}</button></div>
      <div class="card flush">${list.length ? list.map(notifItem).join('') : empty({ icon: 'bell', title: f === 'unread' ? 'No unread notifications' : 'No notifications yet', desc: 'New system events appear here.' })}</div>` };
  }

  /* ---------- Q&A threads (shared) ---------- */
  function ticketList(list, o) {
    o = o || {};
    if (!list.length) return empty({ icon: 'info', title: o.emptyTitle || 'No tickets', desc: o.emptyDesc || '' , cta: o.emptyCta || '' });
    return list.map(k => {
      const t = team(k.team), m = msById(k.ms), open = !!UI.open[k.id];
      const canReply = o.canReply ? o.canReply(k) : false;
      const body = open ? `<div class="tkt-b"><div class="thread">${k.msgs.map(x => { const u = user(x.by); return `<div class="msg ${u.role === 'participant' ? 'r' : 'l'}"><div class="w">${esc(u.name)} · ${roleIn(u, t)} · ${fmt(x.at)}</div>${esc(x.text)}</div>`; }).join('')}</div>
        ${canReply ? `<div class="fld mt3"><label class="lbl" for="rp-${k.id}">Reply</label><textarea class="in" id="rp-${k.id}" rows="3" placeholder="Write a reply. Your name is shown on the message."></textarea></div><div class="row between wrap">${o.manage ? `<span class="row">${k.status === 'Resolved' ? `<button type="button" class="btn o sm" data-a="tkReopen" data-x="${k.id}">Reopen</button>` : `<button type="button" class="btn o sm" data-a="tkResolve" data-x="${k.id}">Mark resolved</button>`}</span>` : '<span></span>'}<button type="button" class="btn p sm" data-a="tkReply" data-x="${k.id}">Send reply</button></div>`
        : `<div class="note mt3">${esc(o.readOnlyNote ? o.readOnlyNote(k) : 'Read only.')}</div>${o.manage && k.status === 'Resolved' && evt(k.ev).status === 'live' ? `<button type="button" class="btn o sm mt2" data-a="tkReopen" data-x="${k.id}">Reopen</button>` : ''}`}</div>` : '';
      return `<div class="tkt"><button type="button" class="tkt-h" data-a="tk" data-x="${k.id}" aria-expanded="${open}"><span class="b" aria-hidden="true">${open ? '−' : '+'}</span><span class="mono xs">${k.id}</span><span class="grow m">${esc(k.subject)}</span><span class="xs muted">${o.showTeam ? esc(t.name) + ' · ' : ''}${m.seq} · ${esc(m.name)} · ${plural(k.msgs.length, 'message')}</span>${tkBadge(k.status)}</button>${body}</div>`;
    }).join('');
  }

  /* ---------- venues (address + Google Maps link, added by faculty) ---------- */
  const MAPS_RE = /^https:\/\/(www\.google\.[a-z.]+\/maps|maps\.google\.[a-z.]+|maps\.app\.goo\.gl|goo\.gl\/maps)(\/|\?|$)\S*/i;
  function venueCard(e, o) {
    o = o || {};
    if (!e.venues.length && !o.edit) return '';
    return `<div class="card"><div class="row between wrap"><h2 class="h3">Venue</h2>${o.edit ? `<button type="button" class="btn o sm" data-a="addVenue" data-x="${e.id}"${o.why ? ` aria-disabled="true" data-why="${esc(o.why)}"` : ''}>Add venue</button>` : ''}</div>
      ${e.venues.length ? e.venues.map(v => `<div class="mt2"><div class="m xs">${esc(v.label)}</div><div class="xs">${esc(v.address)}</div><div class="row wrap g2 mt1"><a class="ulink xs" href="${esc(v.maps)}" target="_blank" rel="noopener noreferrer">Open in Google Maps ↗</a><span class="xxs muted">Added by ${esc(user(v.by).name)} · ${fmt(v.at)}</span>${o.edit && !o.why ? `<button type="button" class="ulink xs" data-a="editVenue" data-x="${e.id}|${v.id}">Edit</button><button type="button" class="ulink xs" data-a="delVenue" data-x="${e.id}|${v.id}">Remove</button>` : ''}</div></div>`).join('')
        : '<p class="xs muted mt2">No venue yet. Add the address and a Google Maps link so participants and judges can find it.</p>'}</div>`;
  }

  /* ---------- prizes (Google Pay number only from winners, after results) ---------- */
  const inr = n => '\u20b9' + Number(n || 0).toLocaleString('en-IN');
  const payout = (e, t) => db.payouts[e.id + '|' + t.id];
  const maskNo = n => n ? '\u2022\u2022\u2022\u2022\u2022\u2022' + String(n).slice(-4) : '';

  /* ---------- actions ---------- */
  const A = {
    navToggle: () => document.body.classList.toggle('nav-open'),
    sbCollapse: () => setCollapsed(!document.body.classList.contains('sb-collapsed')),
    skip: () => { const v = $('#view'); if (v) v.focus(); },
    bell: () => { UI.pop = UI.pop === 'bell' ? null : 'bell'; render(); const p = $('.popover'); if (p) { const f = $('button', p); if (f) f.focus(); } },
    userMenu: () => { UI.pop = UI.pop === 'user' ? null : 'user'; render(); const p = $('.pop-menu .mi'); if (p) p.focus(); },
    readAll: () => { db.notifs.forEach(n => { if (n.user === me().id) n.read = true; }); commit('All notifications marked as read'); },
    openNotif: x => { const n = db.notifs.find(y => y.id === x); if (!n) return; n.read = true; UI.pop = null; save(); if (location.hash === n.hash) render(true); else location.hash = n.hash; },
    setTab: x => { const [k, v] = x.split('|'); UI.tab[k] = v; render(); },
    tk: x => { UI.open[x] = !UI.open[x]; render(); },
    switchRole: () => { signOut(); location.href = 'index.html'; },
    changePw: () => { UI.pop = null; render(); const u = me();
      modal({ title: 'Change password', sub: u.role === 'participant' ? 'Students who sign in with PlacementHub change their password in PlacementHub.' : 'Use at least 8 characters with a letter and a number.', ok: 'Change password',
        body: F('Current password', 'cur', { type: 'password', req: true, attrs: 'autocomplete="current-password"' }) + F('New password', 'n1', { type: 'password', req: true, attrs: 'autocomplete="new-password"', help: 'At least 8 characters, with a letter and a number.' }) + F('Type the new password again', 'n2', { type: 'password', req: true, attrs: 'autocomplete="new-password"' }),
        onOk: (v, f) => { let ok = true; const bad = (k, m) => { fieldError(f, k, m); ok = false; };
          if (!v.cur) bad('cur', 'Enter your current password.');
          if (v.n1.length < 8 || !/[A-Za-z]/.test(v.n1) || !/\d/.test(v.n1)) bad('n1', 'Use at least 8 characters with a letter and a number.'); else if (v.n1 === v.cur) bad('n1', 'Choose a password different from the current one.');
          if (v.n2 !== v.n1) bad('n2', 'The two passwords do not match.'); if (!ok) return false;
          u.pwSet = stamp(); notify([u.id], { type: 'system', title: 'Your password was changed', body: 'If this was not you, use Forgot password on the sign-in page.', hash: '#/notifications' }); log('Changed password', u.name, ''); commit('Password changed. We emailed you a confirmation.'); } }); },
    signOut: () => { signOut(); location.href = 'index.html'; },
    openPH: () => toast('Opens PlacementHub (production) in a new tab. Not available in the prototype.'),
    resetDemo: () => { UI.pop = null; render(); confirmBox({ title: 'Reset demo data?', sub: 'All changes made in the prototype, in every role, are discarded and the original sample data is restored.', ok: 'Reset demo data', danger: true, onOk: () => { const uid = me().id; resetDb(); signIn(uid); render(true); toast('Demo data reset'); } }); },
    tkReply: x => {
      const k = db.tickets.find(y => y.id === x), el = $('#rp-' + x), text = el ? el.value.trim() : '';
      if (!text) { toast('Write a reply before sending.'); if (el) el.focus(); return; }
      const u = me(), t = team(k.team);
      k.msgs.push({ by: u.id, at: stamp(), text });
      if (u.role === 'participant') { k.status = 'Awaiting organiser'; notify([evt(k.ev).organiser], { ev: k.ev, type: 'qa', title: 'New reply on ' + k.id, body: u.name + ' replied for ' + t.name + '. The ticket is awaiting you.', hash: '#/e/' + k.ev + '/qa' }); }
      else { k.status = 'Awaiting team'; notify(t.members, { ev: k.ev, type: 'qa', title: 'New reply on ' + k.id, body: k.subject + '. Any team member can reply.', hash: '#/e/' + k.ev + '/qa' }); }
      log('Replied on ticket', k.id + ' · ' + t.name, '', k.ev);
      commit('Reply sent on ' + k.id);
    },
    tkResolve: x => { const k = db.tickets.find(y => y.id === x); k.status = 'Resolved'; notify(team(k.team).members, { ev: k.ev, type: 'qa', title: k.id + ' resolved', body: k.subject, hash: '#/e/' + k.ev + '/qa' }); log('Resolved ticket', k.id, '', k.ev); commit(k.id + ' marked as resolved'); },
    tkReopen: x => { const k = db.tickets.find(y => y.id === x); k.status = 'Reopened'; notify(team(k.team).members, { ev: k.ev, type: 'qa', title: k.id + ' reopened', body: k.subject + '. Please reply.', hash: '#/e/' + k.ev + '/qa' }); log('Reopened ticket', k.id, '', k.ev); commit(k.id + ' reopened'); }
  };
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-a]');
    if (a) {
      if (a.getAttribute('aria-disabled') === 'true') { e.preventDefault(); if (a.dataset.why) toast(a.dataset.why); return; }
      const fn = A[a.dataset.a]; if (fn) { e.preventDefault(); fn(a.dataset.x, a, e); return; }
    }
    if (UI.pop && !e.target.closest('.popover') && !e.target.closest('[data-a="bell"],[data-a="userMenu"]')) { UI.pop = null; render(); }
    if (document.body.classList.contains('nav-open') && e.target.closest('.sb a')) document.body.classList.remove('nav-open');
  });
  document.addEventListener('change', e => { const a = e.target.closest('[data-ch]'); if (a && A[a.dataset.ch]) A[a.dataset.ch](a.dataset.x, a); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && UI.pop) { UI.pop = null; render(); } if (e.key === 'Escape') document.body.classList.remove('nav-open'); });
  window.addEventListener('hashchange', () => { UI.pop = null; hideTip(); render(true); });
  /* ---------- collapsible sidebar (desktop): icons only, remembered in this browser, Ctrl/Cmd+B ---------- */
  const SB_KEY = 'cms-sidebar-collapsed';
  function setCollapsed(on) {
    document.body.classList.toggle('sb-collapsed', on); try { localStorage.setItem(SB_KEY, on ? '1' : '0'); } catch (e) { }
    hideTip(); const b = $('.sbtoggle');
    if (b) { b.setAttribute('aria-expanded', String(!on)); b.setAttribute('aria-label', (on ? 'Expand' : 'Collapse') + ' sidebar'); b.title = (on ? 'Expand' : 'Collapse') + ' sidebar (Ctrl+B)'; }
  }
  try { if (localStorage.getItem(SB_KEY) === '1') document.body.classList.add('sb-collapsed'); } catch (e) { }
  document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'b' || e.key === 'B') && !e.target.closest('input,textarea,select,[contenteditable]') && window.innerWidth > 960) { e.preventDefault(); setCollapsed(!document.body.classList.contains('sb-collapsed')); } });
  // tooltip for icon-only items (the sidebar scrolls, so a CSS tooltip would be clipped)
  let tipEl = null;
  function hideTip() { if (tipEl) tipEl.hidden = true; }
  function showTip(a) {
    if (!document.body.classList.contains('sb-collapsed') || window.innerWidth <= 960 || !a.dataset.tip) return;
    if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'sbtip'; tipEl.setAttribute('role', 'tooltip'); tipEl.id = 'sbtip'; document.body.appendChild(tipEl); }
    const r = a.getBoundingClientRect(); tipEl.textContent = a.dataset.tip; tipEl.hidden = false;
    tipEl.style.left = (r.right + 10) + 'px'; tipEl.style.top = (r.top + r.height / 2) + 'px';
  }
  document.addEventListener('mouseover', e => { const a = e.target.closest && e.target.closest('.sb a.it'); if (a) showTip(a); });
  document.addEventListener('mouseout', e => { const a = e.target.closest && e.target.closest('.sb a.it'); if (a && !a.contains(e.relatedTarget)) hideTip(); });
  document.addEventListener('focusin', e => { const a = e.target.closest && e.target.closest('.sb a.it'); if (a) showTip(a); else hideTip(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') hideTip(); });
  window.addEventListener('storage', e => { if (e.key === KEY && APP) { load(); render(); toast('Updated with changes made in another tab'); } });

  function defineApp(app) { APP = app; Object.assign(A, app.actions || {}); render(true); }

  Object.assign(window, { db, save, load, resetDb, commit, withUndo, NOW, DAY, ist, esc, $, $$, fmt, fmtD, toInput, fromInput, stamp, left, size, ext, nid, plural, ic,
    user, evt, msOf, msById, team, teamsOf, myTeam, isFirst, isLast, msState, subs, latest, draftOf, dKey, decision, isPub, qaMs, ticketsOf, evalsFor, avg, CRITERIA, rubricOf, judgedStage, isMeetFinal, finalJudge, finalsStarted, judgeEvs, collegeByName, teamCode, evalScore, RESULTS,
    reqAttrs, filled, missing, gaps, judgesOf, participantsOf, roleIn, nextMs, blockers, B, LIFE, EVS, evBadge, teamBadge, tkBadge, msBadge, subBadge, decBadge,
    MAPS_RE, venueCard, inr, payout, maskNo,
    me, signIn, signOut, notify, log, unread, toast, modal, F, fieldError, confirmBox, alertBox, table, tstate, empty, UI, navItem, render, notifPage, ticketList, A, defineApp, initials, ROLE_TITLE });
})();
