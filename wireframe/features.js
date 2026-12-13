/* Shared features used by several roles:
   - Messages: private threads between any user and the organiser (team events: team lead only, copies emailed to members via ZeptoMail)
   - Announcements: organiser broadcasts via ZeptoMail by role and/or college
   - Sessions: judges book their time in slots (Cal.id style); the organiser gives each booked slot to a team; Google Meet links and recordings
   - Venues (faculty adds address + Google Maps link), prizes (Google Pay number from winners only, after results)
   - Post-event feedback survey (triggered by the organiser), certificates and organiser feature switches */
(function () {
  const ORG = 'u-kavita', MAIL = 'ZeptoMail';
  const FEAT = k => !!((db.orgSettings || {})[ORG] || {})[k];
  const dis = why => why ? ` aria-disabled="true" data-why="${esc(why)}" title="${esc(why)}"` : '';
  const stageLabel = m => `${m.seq} · ${m.name}`;
  const timeOnly = iso => fmt(iso).replace(/^.*?, (\d\d:\d\d)$/, '$1');

  /* ================= Messages ================= */
  // Who may write to the organiser about an event
  function canMessage(u, e) {
    if (!u || !e || e.status === 'draft') return false;
    if (u.role === 'organiser') return true;
    if (u.role === 'participant') { const t = myTeam(e.id, u.id); return !!t && t.spoc === u.id; }
    if (u.role === 'faculty') return e.faculty.includes(u.id);
    if (u.role === 'judge' || u.role === 'sponsor') return (u.events || []).includes(e.id);
    return false;
  }
  const msgEvents = u => db.events.filter(e => canMessage(u, e));
  const threadsFor = u => (u.role === 'organiser' ? db.threads : db.threads.filter(t => t.user === u.id)).slice().sort((a, b) => b.msgs[b.msgs.length - 1].at.localeCompare(a.msgs[a.msgs.length - 1].at));
  const isUnread = (t, u) => { const l = t.msgs[t.msgs.length - 1]; return l.by !== u.id && (t.read[u.id] || '') < l.at; };
  const unreadMsgs = () => { const u = me(); return u ? threadsFor(u).filter(t => isUnread(t, u)).length : 0; };
  // Members who get an email copy (team events: everyone except the lead)
  function copyTo(th) {
    const u = user(th.user), e = evt(th.ev);
    if (u.role !== 'participant' || !e || e.mode !== 'Team') return [];
    const t = myTeam(e.id, u.id); return t ? t.members.filter(id => id !== u.id) : [];
  }
  const showMessages = u => u.role === 'organiser' || msgEvents(u).length > 0 || db.threads.some(t => t.user === u.id);
  const messagesNav = cur => { const u = me(); return showMessages(u) ? navItem('#/messages', 'Messages', 'messages', cur, unreadMsgs()) : ''; };

  function inboxPage() {
    const u = me(), org = u.role === 'organiser', f = UI.tab.inbox || '';
    let list = threadsFor(u);
    if (org && f) list = list.filter(t => user(t.user).role === f);
    const head = org ? 'Private conversations with participants, judges, faculty and sponsors. Each conversation is visible only to you and that person.'
      : u.role === 'participant' ? 'Private conversations with the organiser. In team events only the team lead can write; every message is copied to the other team members by email.'
        : 'Private conversations with the organiser.';
    const can = org || msgEvents(u).length;
    const tabs = org ? `<div class="tabs" role="group" aria-label="Filter by role">${[['', 'All'], ['participant', 'Participants'], ['judge', 'Judges'], ['faculty', 'Faculty'], ['sponsor', 'Sponsors']].map(([k, l]) => `<button type="button" class="tab${f === k ? ' on' : ''}" aria-pressed="${f === k}" data-a="setTab" data-x="inbox|${k}">${l} ${(k ? db.threads.filter(t => user(t.user).role === k) : db.threads).length}</button>`).join('')}</div>` : '';
    return {
      nav: 'messages', crumbs: [['Messages']],
      html: `<div class="ph"><div><h1>Messages</h1><p>${head}</p></div><button type="button" class="btn p" data-a="newThread"${dis(can ? '' : 'You can write to the organiser about events where you are the team lead, a judge, faculty or the sponsor.')}>${ic('plus')} New message</button></div>${tabs}
        ${list.length ? `<div class="tbl"><table class="t"><thead><tr>${org ? '<th>With</th>' : ''}<th>Subject</th><th>Event</th><th>Last message</th><th><span class="sr-only">Open</span></th></tr></thead><tbody>${list.map(t => { const l = t.msgs[t.msgs.length - 1], w = user(t.user), un = isUnread(t, u);
          return `<tr${un ? ' class="sel"' : ''}>${org ? `<td><b>${esc(w.name)}</b><div class="sub">${esc(ROLE_TITLE[w.role])}${w.org ? ' · ' + esc(w.org) : ''}</div></td>` : ''}<td>${un ? '<b>' : ''}${esc(t.subject)}${un ? '</b> ' + B('s-warn', 'Unread') : ''}</td><td class="xs">${t.ev ? esc(evt(t.ev).name) : 'General'}</td><td class="xs">${esc(user(l.by).name)} · ${fmt(l.at)}<div class="sub" style="max-width:340px">${esc(l.text.slice(0, 90))}${l.text.length > 90 ? '…' : ''}</div></td><td class="right"><a class="btn o sm" href="#/messages/${t.id}">Open</a></td></tr>`; }).join('')}</tbody></table></div>`
          : `<div class="tbl">${empty({ icon: 'info', title: 'No conversations yet', desc: org ? 'Messages from participants, judges, faculty and sponsors appear here.' : 'Start a conversation with the organiser about any of your events.', cta: can ? '<button type="button" class="btn p sm" data-a="newThread">New message</button>' : '' })}</div>`}`
    };
  }
  function threadPage(p) {
    const u = me(), th = db.threads.find(t => t.id === p.id);
    if (!th || (u.role !== 'organiser' && th.user !== u.id)) return null;
    if (isUnread(th, u)) { th.read[u.id] = th.msgs[th.msgs.length - 1].at; save(); }
    const w = user(th.user), e = th.ev && evt(th.ev), cc = copyTo(th);
    const canReply = u.role === 'organiser' || (e ? canMessage(u, e) : true);
    return {
      nav: 'messages', crumbs: [['Messages', '#/messages'], [th.subject]],
      html: `<div class="ph"><div><h1>${esc(th.subject)}</h1><p>${u.role === 'organiser' ? 'With ' + esc(w.name) + ' (' + esc(ROLE_TITLE[w.role]) + ')' : 'With the organiser, ' + esc(user(ORG).name)}${e ? ' · ' + esc(e.name) : ''} · Private</p></div></div>
        ${cc.length ? `<div class="alert info xs" style="margin-bottom:12px"><span class="ico">i</span><div>Team event: every message in this conversation is also emailed via ${MAIL} to ${esc(cc.map(id => user(id).name).join(' and '))}.</div></div>` : ''}
        <div class="card"><div class="thread">${th.msgs.map(m => { const a = user(m.by), mine = m.by === u.id; return `<div class="msg ${mine ? 'r' : 'l'}"><div class="w">${esc(a.name)} · ${esc(ROLE_TITLE[a.role] || '')} · ${fmt(m.at)}</div>${esc(m.text)}${m.copied && m.copied.length ? `<div class="xxs muted mt1">Copy emailed via ${MAIL} to ${plural(m.copied.length, 'team member')}</div>` : ''}</div>`; }).join('')}</div>
        ${canReply ? `<div class="fld mt3"><label class="lbl" for="thr">Reply</label><textarea class="in" id="thr" rows="3" placeholder="Write a reply"></textarea></div><div class="row" style="justify-content:flex-end"><button type="button" class="btn p" data-a="thReply" data-x="${th.id}">Send reply</button></div>` : `<p class="note mt3">You can no longer reply in this conversation.</p>`}</div>`
    };
  }
  function addMsg(th, text) {
    const u = me(), cc = copyTo(th), at = stamp();
    th.msgs.push({ by: u.id, at, text, copied: cc }); th.read[u.id] = at;
    const other = u.role === 'organiser' ? th.user : ORG;
    notify([other], { ev: th.ev, type: 'system', title: 'New message: ' + th.subject, body: u.name + ' wrote to you in Messages.', hash: '#/messages/' + th.id });
    log('Sent message', th.subject, cc.length ? 'Copied by email to ' + plural(cc.length, 'team member') : '', th.ev || '');
    return cc;
  }
  // lock: message only the given person (for example from a judge's row on the Judges page)
  function newThreadDialog(pre, lock) {
    const u = me(), org = u.role === 'organiser', only = lock && pre && user(pre);
    const people = only ? [only] : org ? db.users.filter(x => x.id !== u.id && ['participant', 'judge', 'faculty', 'sponsor'].includes(x.role) && x.status !== 'disabled')
      .filter(x => x.role !== 'participant' || db.teams.some(t => t.spoc === x.id)).sort((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name)) : [];
    const pastOf = x => db.events.filter(e => (x.events || []).includes(e.id) && ['evaluation_closed', 'disclosed'].includes(e.status)).map(e => e.name);
    modal({ title: only ? `Message ${only.name}` : org ? 'New message' : 'Message the organiser', sub: only ? 'Private conversation. Only this person sees it.' : org ? 'Private conversation with one person. Participants can only be reached through their team lead.' : 'Private conversation with ' + esc(user(ORG).name) + '.', ok: 'Send message', wide: true,
      body: (only ? `<input type="hidden" name="to" value="${esc(only.id)}"><p class="xs" style="margin-bottom:12px">To: <b>${esc(ROLE_TITLE[only.role])} · ${esc(only.name)}</b>${only.org ? ' (' + esc(only.org) + ')' : ''}</p>` : '') + (org && !only ? F('To', 'to', { type: 'select', req: true, value: pre || '', options: [['', 'Choose a person']].concat(people.map(x => [x.id, `${ROLE_TITLE[x.role]} · ${x.name}${x.org ? ' (' + x.org + ')' : ''}${x.role === 'judge' && pastOf(x).length ? ' · past: ' + pastOf(x).join(', ') : ''}`])), help: 'Judges from past events stay in the list, so you can contact them again.' }) : '') +
        F('Event', 'ev', { type: 'select', req: !org, options: (org ? [['', 'General (no event)']] : [['', 'Choose']]).concat((only ? db.events.filter(e => e.status !== 'draft' && judgeEvs(only).includes(e.id)).concat(db.events.filter(e => e.status === 'live' && !judgeEvs(only).includes(e.id))) : org ? db.events.filter(e => e.status !== 'draft') : msgEvents(u)).map(e => [e.id, e.name + (only && !judgeEvs(only).includes(e.id) ? ' (not judging yet)' : '')])) }) +
        F('Subject', 'subject', { req: true }) + F('Message', 'text', { type: 'textarea', req: true, rows: 4 }) +
        (u.role === 'participant' ? `<p class="note">In team events your message is also emailed via ${MAIL} to the other team members.</p>` : ''),
      onOk: (v, f) => {
        let ok = true; const bad = (n, m) => { fieldError(f, n, m); ok = false; };
        if (org && !v.to) bad('to', 'Choose who the message is for.');
        if (!org && !v.ev) bad('ev', 'Choose the event.');
        if (!v.subject) bad('subject', 'Enter a subject.'); if (!v.text) bad('text', 'Write a message.');
        if (!ok) return false;
        const th = { id: nid('th'), user: org ? v.to : u.id, ev: v.ev || '', subject: v.subject, msgs: [], read: {} };
        db.threads.push(th); const cc = addMsg(th, v.text);
        save(); location.hash = '#/messages/' + th.id; toast(cc.length ? `Message sent. A copy was emailed via ${MAIL} to ${plural(cc.length, 'team member')}.` : 'Message sent');
      } });
  }

  /* ================= Announcements (organiser, via ZeptoMail) ================= */
  const AUD = [['leads', 'Team leads'], ['participants', 'All participants'], ['judges', 'Judges'], ['faculty', 'Faculty'], ['sponsors', 'Sponsors']];
  const collegeOf = u => (u.profile && u.profile.college) || u.college || '';
  const allColleges = () => [...new Set(db.colleges.map(c => c.name).concat(db.users.filter(u => u.role === 'participant').map(collegeOf)).filter(Boolean))].sort();
  function recipients(evId, roles, colleges) {
    const evs = evId ? [evt(evId)] : db.events.filter(e => e.status !== 'draft'), ids = new Set();
    evs.forEach(e => {
      if (roles.includes('participants')) participantsOf(e.id).forEach(x => ids.add(x));
      if (roles.includes('leads')) teamsOf(e.id).forEach(t => ids.add(t.spoc));
      if (roles.includes('judges')) judgesOf(e.id).forEach(x => ids.add(x.id));
      if (roles.includes('faculty')) e.faculty.forEach(x => ids.add(x));
      if (roles.includes('sponsors')) db.users.filter(x => x.role === 'sponsor' && (x.events || []).includes(e.id)).forEach(x => ids.add(x.id));
    });
    let list = [...ids].map(user);
    if (colleges.length) list = list.filter(x => !['participant', 'faculty'].includes(x.role) || colleges.includes(collegeOf(x)));
    return list;
  }
  const audText = b => b.roles.map(r => AUD.find(a => a[0] === r)[1]).join(', ') + (b.colleges.length ? ' · ' + b.colleges.join(', ') : ' · all colleges');
  function announcePage() {
    const list = db.broadcasts.slice().sort((a, b) => b.at.localeCompare(a.at));
    return {
      nav: 'announce', crumbs: [['Announcements']],
      html: `<div class="ph"><div><h1>Announcements</h1><p>Broadcast an email via ${MAIL} to everyone in an event, or only to some roles or colleges. A copy also appears in each recipient's notifications. Only the organiser can send announcements.</p></div><button type="button" class="btn p" data-a="newBroadcast">${ic('plus')} New announcement</button></div>` +
        (list.length ? `<div class="tbl"><table class="t"><thead><tr><th>Sent</th><th>Subject</th><th>Event</th><th>Audience</th><th class="right">Recipients</th><th><span class="sr-only">View</span></th></tr></thead><tbody>${list.map(b => `<tr><td class="xs" style="white-space:nowrap">${fmt(b.at)}</td><td><b>${esc(b.subject)}</b><div class="sub">via ${MAIL} · sent by ${esc(user(b.by).name)}</div></td><td class="xs">${b.ev ? esc(evt(b.ev).name) : 'All events'}</td><td class="xs">${esc(audText(b))}</td><td class="right tnum">${b.count}</td><td class="right"><button type="button" class="btn g sm" data-a="viewBroadcast" data-x="${b.id}">View</button></td></tr>`).join('')}</tbody></table></div>`
          : `<div class="tbl">${empty({ icon: 'bell', title: 'No announcements yet', desc: 'Send a schedule change, a reminder or a rule clarification to everyone at once.', cta: '<button type="button" class="btn p sm" data-a="newBroadcast">New announcement</button>' })}</div>`)
    };
  }
  function broadcastDialog() {
    const cols = allColleges();
    modal({ title: 'New announcement', sub: `Sent by email via ${MAIL}. Choose roles, colleges, or both.`, ok: 'Send announcement', wide: true,
      body: F('Event', 'ev', { type: 'select', options: [['', 'All my live and closed events']].concat(db.events.filter(e => e.status !== 'draft').map(e => [e.id, e.name])) }) +
        `<fieldset style="border:0;padding:0;margin:0 0 14px"><legend class="lbl">Send to <span class="req">*</span></legend><div class="row wrap g4">${AUD.map(([k, l]) => `<label class="chk"><input type="checkbox" name="roles" value="${k}"${k === 'participants' ? ' checked' : ''}>${l}</label>`).join('')}</div></fieldset>
        <fieldset style="border:0;padding:0;margin:0 0 14px"><legend class="lbl">Colleges</legend><div class="row wrap g4">${cols.map(c => `<label class="chk"><input type="checkbox" name="colleges" value="${esc(c)}">${esc(c)}</label>`).join('')}</div><div class="help">Leave all unticked to include every college. The college filter applies to participants and faculty.</div></fieldset>` +
        F('Subject', 'subject', { req: true }) + F('Message', 'body', { type: 'textarea', req: true, rows: 5 }) + `<div class="alert info xs" id="bcCount"><span class="ico">i</span><div></div></div>`,
      onMount: f => { const upd = () => { const v = {}; v.ev = $('[name=ev]', f).value; v.roles = $$('[name=roles]:checked', f).map(x => x.value); v.cols = $$('[name=colleges]:checked', f).map(x => x.value); const n = v.roles.length ? recipients(v.ev, v.roles, v.cols).length : 0; $('#bcCount div', f).textContent = v.roles.length ? `${plural(n, 'person', 'people')} will receive this email.` : 'Choose at least one role.'; }; f.addEventListener('change', upd); upd(); },
      onOk: (v, f) => {
        let ok = true; if (!v.roles.length) { fieldError(f, 'roles', 'Choose at least one role.'); ok = false; }
        if (!v.subject) { fieldError(f, 'subject', 'Enter a subject.'); ok = false; } if (!v.body) { fieldError(f, 'body', 'Write the announcement.'); ok = false; }
        if (!ok) return false;
        const list = recipients(v.ev, v.roles, v.colleges); if (!list.length) { fieldError(f, 'roles', 'Nobody matches these roles and colleges.'); return false; }
        const b = { id: nid('bc'), ev: v.ev, roles: v.roles, colleges: v.colleges, subject: v.subject, body: v.body, count: list.length, at: stamp(), by: me().id };
        db.broadcasts.push(b);
        notify(list.map(x => x.id), { ev: v.ev || null, type: 'system', title: 'Announcement: ' + v.subject, body: v.body.slice(0, 160), hash: '#/notifications' });
        log('Sent announcement', v.subject, plural(list.length, 'recipient') + ' via ' + MAIL, v.ev);
        commit(`Announcement sent via ${MAIL} to ${plural(list.length, 'person', 'people')}`);
      } });
  }

  /* ================= Sessions: judge time booking (Cal.id style) and Google Meet =================
     A session is a judge's time given to a team: a presentation, a discussion or anything the event needs.
     The purpose is written per stage, so judges know what they are booking their time for.
     Organiser defines the slots (date range, hours, length; default 11:00-16:00, 1-hour slots) and opens booking
     whenever ready (announced dates do not open it). Opening booking emails every judge in the system via ZeptoMail.
     Each slot takes one judge; a judge can book several slots. The organiser then assigns a team to each booked slot. */
  const liveStages = evId => msOf(evId).filter(m => m.presentation === 'live'); // usually the final milestone, but any milestone can have sessions
  const BDEF = { from: '', to: '', start: '11:00', end: '16:00', len: 60, open: false, openedAt: '', skipWeekends: false };
  const bookingOf = mid => (db.booking[mid] = db.booking[mid] || Object.assign({}, BDEF));
  const slotsOf = mid => db.slots.filter(s => s.ms === mid).sort((a, b) => a.start.localeCompare(b.start));
  const purposeOf = m => (m.sessionFor || '').trim() || 'Time with a judge on Google Meet. The event description says what the session is for.';
  const meetCode = () => { const c = 'abcdefghijkmnopqrstuvwxyz', r = k => Array.from({ length: k }, () => c[Math.floor(Math.random() * c.length)]).join(''); return `https://meet.google.com/${r(3)}-${r(4)}-${r(3)}`; };
  const poolJudges = () => db.users.filter(u => u.role === 'judge' && u.status !== 'disabled');
  // Build the slot list from the definition, keeping every slot that is already booked
  function buildSlots(m) {
    const b = bookingOf(m.id), keep = slotsOf(m.id).filter(s => s.judge || s.team), made = new Set(keep.map(s => s.start));
    const want = [];
    if (b.from && b.to && b.from <= b.to) {
      for (let day = Date.parse(b.from + 'T00:00:00+05:30'); day <= Date.parse(b.to + 'T00:00:00+05:30'); day += DAY) {
        const ds = ist(day).slice(0, 10), dow = new Date(day + 330 * 60000).getUTCDay();
        if (b.skipWeekends && (dow === 0 || dow === 6)) continue;
        for (let t0 = Date.parse(ds + 'T' + b.start + ':00+05:30'); t0 + b.len * 60000 <= Date.parse(ds + 'T' + b.end + ':00+05:30'); t0 += b.len * 60000) want.push([ist(t0), ist(t0 + b.len * 60000)]);
      }
    }
    db.slots = db.slots.filter(s => s.ms !== m.id || s.judge || s.team);
    want.forEach(([st, en]) => { if (!made.has(st)) db.slots.push({ id: nid('sl'), ms: m.id, start: st, end: en, judge: '', team: '', meet: '', recording: '' }); });
    return { total: slotsOf(m.id).length, kept: keep.length };
  }
  function slotLine(s, o) {
    o = o || {}; const t = s.team && team(s.team), m = msById(s.ms), past = Date.parse(s.end) < NOW;
    return `<div class="file"><span class="ft">MEET</span><span class="grow"><b>${o.showTeam && t ? esc(t.name) + ' · ' : ''}${esc(fmt(s.start))}–${timeOnly(s.end)} IST</b><div class="xxs muted">${esc(stageLabel(m))}${o.judge && s.judge ? ' · judge: ' + esc(user(s.judge).name) : ''}${o.showTeam && !t ? ' · no team assigned yet' : ''}</div></span>
      ${s.meet ? (past ? '' : `<a class="btn p sm" href="${esc(s.meet)}" target="_blank" rel="noopener noreferrer" data-a="joinMeet" data-x="${esc(s.meet)}">Join Google Meet</a>`) : `<span class="xs muted">${t ? 'Meet link not generated yet' : ''}</span>`}
      ${past && s.recording ? `<a class="btn o sm" href="${esc(s.recording)}" target="_blank" rel="noopener noreferrer" data-a="openRec" data-x="${esc(s.recording)}">Recording ↗</a>` : past && s.meet ? '<span class="xs muted">Recording not available yet</span>' : ''}</div>`;
  }
  function teamSlots(t) {
    const list = db.slots.filter(s => s.team === t.id);
    if (!list.length) { const ls = liveStages(t.ev).filter(m => msState(m) !== 'completed'); return ls.length ? `<div class="card"><h2 class="h3">Session with a judge</h2><p class="xs mt1">${esc(purposeOf(ls[0]))}</p><p class="xs muted mt1">${esc(stageLabel(ls[0]))}. Your time slot and Meet link will appear here once the organiser gives your team a slot.</p></div>` : ''; }
    return `<div class="card"><h2 class="h3">Session with a judge</h2><p class="xs mt1">${esc(purposeOf(msById(list[0].ms)))}</p><div class="col g2 mt2">${list.map(s => slotLine(s, { judge: true })).join('')}</div><p class="xxs muted mt2">The Meet link is created by the system in the organiser's Google Workspace account. Recordings appear here after the session.</p></div>`;
  }
  function orgPresentations(p) {
    const e = evt(p.ev); if (!e) return null;
    const crumbs = [['Events', '#/'], [e.name, '#/e/' + e.id], ['Sessions']], st = liveStages(e.id);
    if (!st.length) return { nav: 'present', crumbs, html: `<div class="ph"><div><h1>Sessions</h1></div></div><div class="tbl">${empty({ icon: 'info', title: 'No stage has judge sessions', desc: 'Set "Sessions with judges" to "Live on Google Meet" on a milestone to let judges book their time.', cta: `<a class="btn o sm" href="#/e/${e.id}/milestones">Go to milestones</a>` })}</div>` };
    let cur = UI.tab['pr' + e.id]; if (!st.some(m => m.id === cur)) cur = st[0].id;
    const m = msById(cur), b = bookingOf(m.id), sl = slotsOf(m.id), g = db.google, booked = sl.filter(s => s.judge), withTeam = sl.filter(s => s.team);
    const assigned = new Set(withTeam.map(s => s.team)), free = teamsOf(e.id).filter(t => t.status === 'active' && !assigned.has(t.id)).sort((a, c) => a.name.localeCompare(c.name));
    const days = [...new Set(sl.map(s => s.start.slice(0, 10)))], waiting = sl.filter(s => s.judge && !s.team && Date.parse(s.start) > NOW);
    return {
      nav: 'present', crumbs,
      html: `<div class="ph"><div><h1>Sessions</h1><p>Judges book their time in slots (one judge per slot; a judge can book several). You give each booked slot to a team, then the system creates the Google Meet links and calendar invites. A session can be a presentation, a discussion or anything the event needs.</p></div></div>
      ${g.connected ? `<div class="alert ok xs" style="margin-bottom:12px"><span class="ico">${ic('check')}</span><div>Meet links are created in <b>${esc(g.account)}</b> (${esc(g.edition)}). Each meeting is set to <b>Trusted</b> access and the judge and team members get a Google Calendar invite, so they join without waiting to be let in.</div></div>` : `<div class="alert warn xs" style="margin-bottom:12px"><span class="ico">!</span><div>No Google account is connected. Connect one in Account settings so the system can create Meet links, or paste a link yourself for each slot.</div></div>`}
      ${st.length > 1 ? `<div class="tabs" role="tablist">${st.map(x => `<button type="button" role="tab" class="tab${x.id === cur ? ' on' : ''}" aria-selected="${x.id === cur}" data-a="setTab" data-x="pr${e.id}|${x.id}">Milestone ${x.seq} · ${esc(x.name)}</button>`).join('')}</div>` : `<p class="xs muted" style="margin-bottom:12px">Milestone ${m.seq} · ${esc(m.name)}</p>`}
      <div class="split"><div>
        <div class="card"><div class="row between wrap"><h2 class="h3">1. Slots</h2>${b.from ? `<span class="xs muted">${fmtD(b.from)} to ${fmtD(b.to)} · ${b.start}–${b.end} · ${b.len}-minute slots${b.skipWeekends ? ' · weekdays only' : ''}</span>` : ''}</div>
          <form id="bkf" class="mt3" novalidate>${F('What the session is for', 'sessionFor', { type: 'textarea', rows: 2, value: m.sessionFor || '', ph: 'e.g. A 1-hour discussion of the final business plan: financials, pilot plan and a short pitch', help: 'Judges see this when they book, and teams see it with their slot.' })}<div class="grid3">${F('From date', 'from', { type: 'date', req: true, value: b.from })}${F('To date', 'to', { type: 'date', req: true, value: b.to })}${F('Slot length', 'len', { type: 'select', value: String(b.len), options: [['30', '30 minutes'], ['45', '45 minutes'], ['60', '1 hour'], ['90', '90 minutes']] })}${F('Daily start (IST)', 'start', { type: 'time', value: b.start })}${F('Daily end (IST)', 'end', { type: 'time', value: b.end })}<div class="fld"><span class="lbl">&nbsp;</span><label class="chk"><input type="checkbox" name="skipWeekends"${b.skipWeekends ? ' checked' : ''}> Skip Saturdays and Sundays</label></div></div></form>
          <div class="row between wrap"><span class="xs muted">Default 11:00 to 16:00 in 1-hour slots. Booked slots are kept when you change this.</span><button type="button" class="btn o sm" data-a="saveBooking" data-x="${m.id}">${sl.length ? 'Update slots' : 'Create slots'}</button></div></div>
        <div class="card mt3"><div class="row between wrap"><h2 class="h3">2. Judge booking</h2>${b.open ? B('s-ok', 'Open') : B('s-pend', 'Closed')}</div>
          <p class="xs mt1">${b.open ? `Opened ${fmt(b.openedAt)}. ${booked.length} of ${plural(sl.length, 'slot')} booked by ${plural(new Set(booked.map(s => s.judge)).size, 'judge')}.` : 'Booking stays closed until you open it, even if session dates were announced earlier. Opening it emails every judge in the system via ' + MAIL + ' to ask if they want to book a slot.'}</p>
          <div class="row mt2">${b.open ? `<button type="button" class="btn o sm" data-a="closeBooking" data-x="${m.id}">Close booking</button><button type="button" class="btn g sm" data-a="remindBooking" data-x="${m.id}">Email judges again</button>` : `<button type="button" class="btn p sm" data-a="openBooking" data-x="${m.id}"${dis(!sl.length ? 'Create the slots first.' : '')}>Open booking for judges</button>`}</div></div>
        <div class="card mt3"><div class="row between wrap"><h2 class="h3">3. Give booked slots to teams</h2>${waiting.length && free.length ? `<button type="button" class="btn o sm" data-a="fillSlots" data-x="${m.id}">Give in order (${Math.min(waiting.length, free.length)})</button>` : ''}</div>
          <p class="xs mt1">When a judge books a slot, choose a team for it in the table below. The team lead, the members and the judge are notified. You can change the team until the session starts.</p>
          <div class="grid2 mt3"><div class="kpi"><div class="v">${waiting.length}</div><div class="l">Booked slots waiting for a team</div></div><div class="kpi"><div class="v">${free.length}</div><div class="l">Active teams without a slot</div></div></div>
          ${free.length ? `<div class="xs mt3"><b>Teams without a slot:</b> ${free.slice(0, 30).map(t => esc(t.name)).join(', ')}${free.length > 30 ? ' and ' + (free.length - 30) + ' more' : ''}</div>` : '<p class="xs mt3">Every active team has a slot.</p>'}
          ${free.length > booked.filter(s => Date.parse(s.end) > NOW).length ? `<p class="xs mt2 muted">There are more teams than booked slots. Ask more judges to book: use "Email judges again" above.</p>` : ''}</div>
        <div class="row between wrap mt6"><h2 class="h3">4. Slots, teams and Meet links</h2><button type="button" class="btn p sm" data-a="genMeets" data-x="${m.id}"${dis(!g.connected ? 'Connect a Google account in Account settings first.' : !sl.some(s => s.team && !s.meet && Date.parse(s.end) > NOW) ? 'Give a booked slot to a team first.' : '')}>Create Meet links${sl.filter(s => s.team && !s.meet && Date.parse(s.end) > NOW).length ? ' (' + sl.filter(s => s.team && !s.meet && Date.parse(s.end) > NOW).length + ')' : ''}</button></div>
        ${sl.length ? days.map(day => `<h3 class="xs b muted mt3" style="text-transform:uppercase;letter-spacing:.04em">${esc(fmtD(day))}</h3><div class="tbl mt1"><table class="t"><thead><tr><th>Time (IST)</th><th>Judge</th><th>Team</th><th>Google Meet</th><th>Recording</th></tr></thead><tbody>${sl.filter(s => s.start.startsWith(day)).map(s => { const past = Date.parse(s.end) < NOW, t = s.team && team(s.team);
            const teamCell = past ? (t ? `<b>${esc(t.name)}</b>` : '<span class="muted">None</span>') : !s.judge ? '<span class="xs muted">Waiting for a judge to book</span>' : `<label class="sr-only" for="as-${s.id}">Team for ${esc(fmt(s.start))}</label><select class="in sm${t ? '' : ' err'}" id="as-${s.id}" data-ch="assignSlot" data-x="${s.id}" style="max-width:200px"><option value="">${t ? 'No team' : 'Choose a team'}</option>${(t ? [t] : []).concat(free).map(x => `<option value="${x.id}"${t && x.id === t.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select>`;
            return `<tr><td class="xs" style="white-space:nowrap"><b>${timeOnly(s.start)}–${timeOnly(s.end)}</b></td><td class="xs">${s.judge ? esc(user(s.judge).name) : B('s-pend', 'Open')}</td><td>${teamCell}</td><td class="xs">${s.meet ? `<a class="ulink xs" href="${esc(s.meet)}" target="_blank" rel="noopener noreferrer">${esc(s.meet.replace('https://', ''))}</a><div class="sub">${s.manual ? 'Pasted by you' : 'Trusted · calendar invite sent'}</div>` : s.team && !past ? `<span class="muted">Not created yet</span> <button type="button" class="ulink xs" data-a="setMeet" data-x="${s.id}">Paste a link instead</button>` : '<span class="muted">None</span>'}</td><td class="xs">${s.recording ? `<a class="ulink xs" href="${esc(s.recording)}" target="_blank" rel="noopener noreferrer">Open recording</a>` : past && s.team ? `<button type="button" class="btn o sm" data-a="setRec" data-x="${s.id}">Add recording link</button>` : '<span class="muted">After the session</span>'}</td></tr>`; }).join('')}</tbody></table></div>`).join('') + `<div class="tfoot"><span>${plural(sl.length, 'slot')} · ${booked.length} booked · ${withTeam.length} with a team · ${plural(free.length, 'active team')} not assigned</span></div>`
          : `<div class="tbl mt2">${empty({ icon: 'clock', title: 'No slots yet', desc: 'Set the date range and hours above, then create the slots.' })}</div>`}
      </div><div class="col">${venueCard(e, { edit: true })}<div class="card"><h2 class="h3">How Meet links are made</h2><ol class="xs" style="margin:6px 0 0 18px;padding:0"><li>The system creates a Google Meet meeting in the connected account, with access set to Trusted.</li><li>It creates a Google Calendar event for the slot with the meeting attached, and invites the judge and every team member by email.</li><li>Invited people join without waiting to be let in. Someone without a Google account can still join, but asks to join and the judge lets them in.</li><li>The link appears on the team's workspace and the judge's Sessions page.</li></ol>
        <p class="xs mt2">If a link cannot be created, paste one yourself for that slot.</p>${/free/i.test(g.edition || '') ? '<p class="xs mt2"><b>Free Google account:</b> calls with 3 or more people end after 60 minutes, and Meet recording is not available. Keep sessions to 1 hour, or paste a recording made another way.</p>' : ''}<p class="note mt2">Simulated in the prototype: links, invites and recordings are not real.</p></div></div></div>`
    };
  }
  function judgeAvailability() {
    const u = me(), stages = db.milestones.filter(m => m.presentation === 'live' && (db.booking[m.id] || {}).open && evt(m.ev).status !== 'draft');
    const mine = db.slots.filter(s => s.judge === u.id).sort((a, b) => a.start.localeCompare(b.start));
    const venues = [...new Set(mine.map(s => msById(s.ms).ev))].map(evt).filter(e => e.venues.length);
    return {
      nav: 'avail', crumbs: [['Sessions']],
      html: `<div class="ph"><div><h1>Sessions</h1><p>Book your time in slots. Each slot has one judge, and you can book as many as you like. Each event says what its sessions are for. The organiser gives your slot to a team and the Google Meet link appears here.</p></div></div>
      <h2 class="h3" style="margin-bottom:8px">My booked slots</h2>
      ${mine.length ? `<div class="col g2">${mine.map(s => slotLine(s, { showTeam: true }) + (s.team || Date.parse(s.start) < NOW ? '' : `<div class="row" style="justify-content:flex-end;margin:-4px 0 6px"><button type="button" class="ulink xs" data-a="cancelBook" data-x="${s.id}">Cancel this booking</button></div>`)).join('')}</div>` : '<p class="xs muted">You have not booked any slot yet.</p>'}
      <h2 class="h3 mt6" style="margin-bottom:8px">Open for booking</h2>
      ${stages.length ? stages.map(m => { const e = evt(m.ev), sl = slotsOf(m.id).filter(s => Date.parse(s.start) > NOW), days = [...new Set(sl.map(s => s.start.slice(0, 10)))];
        return `<div class="card mb2" style="margin-bottom:12px"><div class="row between wrap"><b>${esc(e.name)}</b><span class="xs muted">${esc(stageLabel(m))} · ${sl.filter(s => !s.judge).length} of ${plural(sl.length, 'slot')} free</span></div><p class="xs mt1"><b>What you are booking for:</b> ${esc(purposeOf(m))}</p>
          ${days.map(day => `<div class="xs b muted mt3">${esc(fmtD(day))}</div><div class="row wrap g2 mt1">${sl.filter(s => s.start.startsWith(day)).map(s => s.judge === u.id ? `<button type="button" class="btn p sm" data-a="cancelBook" data-x="${s.id}" aria-pressed="true"${dis(s.team ? 'This slot has already been given to a team. Message the organiser to change it.' : '')}>${timeOnly(s.start)} · booked by you</button>` : s.judge ? `<button type="button" class="btn o sm" disabled title="Booked by another judge">${timeOnly(s.start)} · taken</button>` : `<button type="button" class="btn o sm" data-a="bookSlot" data-x="${s.id}">${timeOnly(s.start)}–${timeOnly(s.end)}</button>`).join('')}</div>`).join('')}</div>`; }).join('')
        : `<div class="tbl">${empty({ icon: 'clock', title: 'No booking open right now', desc: 'When an organiser opens session booking, you get an email and the slots appear here.' })}</div>`}
      ${venues.length ? `<div class="col mt4">${venues.map(e => venueCard(e)).join('')}</div>` : ''}`
    };
  }

  /* ================= Topic approval (team names never change; the organiser approves or flags the topic) ================= */
  const topicBadge = t => t.topicStatus === 'pending' ? B('s-warn', 'Topic awaiting approval') : t.topicStatus === 'change' ? B('s-red', 'Topic needs a change') : B('s-ok', 'Topic approved');
  const topicHist = h => h.state === 'initial' ? 'Initial topic' : h.state === 'approved' ? 'Approved by ' + user(h.appliedBy).name : h.state === 'flagged' ? 'Change needed: ' + (h.note || '') : h.state === 'corrected' ? 'Corrected topic entered by ' + user(h.appliedBy).name : h.state === 'applied' ? 'Changed by ' + user(h.appliedBy).name : (h.note || h.state);

  /* ================= Colleges (address + Google Maps link) ================= */
  // mode: 'admin' (SuperAdmin), 'org' (organiser enters details received by email), 'faculty' (faculty correct their own college)
  const mapsLink = c => c.maps ? `<a class="ulink xs" href="${esc(c.maps)}" target="_blank" rel="noopener noreferrer">Open in Google Maps ↗</a>` : '<span class="xs muted">No Google Maps link</span>';
  const guideLine = c => (c.guides || []).length ? `<div class="col g1">${c.guides.map(g => `<span class="xs"><b>${esc(g.name)}</b>${g.email ? ' · <a class="ulink xs" href="mailto:' + esc(g.email) + '">' + esc(g.email) + '</a>' : ''}${g.phone ? ' · ' + esc(g.phone) : ''}</span>`).join('')}</div>` : '<span class="xs muted">No faculty guide yet</span>';
  const MAX_GUIDES = 5;
  const guideRow = (i, g) => `<div class="card" data-guide="${i}" style="padding:10px 12px;margin-bottom:8px"><div class="row between"><b class="xs">Guide ${i + 1}</b><button type="button" class="ulink xs" data-rmguide="${i}" aria-label="Remove guide ${i + 1}">Remove</button></div>
        ${F('Name', 'gname' + i, { opt: true, value: g.name, ph: 'e.g. Prof. Meera Nair' })}<div class="grid2">${F('Email', 'gemail' + i, { type: 'email', opt: true, value: g.email })}${F('Mobile', 'gphone' + i, { type: 'tel', opt: true, value: g.phone, attrs: 'inputmode="numeric" maxlength="10"' })}</div></div>`;
  function collegeDialog(c, mode) {
    mode = mode === true ? 'faculty' : mode || 'admin'; const fac = mode === 'faculty', org = mode === 'org', gs = c && c.guides && c.guides.length ? c.guides : [{}];
    modal({ title: c ? (fac ? 'Correct the college details' : 'Edit college') : 'Add college', wide: true,
      sub: fac ? 'Saving marks the details as confirmed by you.' : org ? 'Enter the details the college sent you by email. Saving marks them as confirmed by you.' : 'The college\'s faculty are asked to confirm the address.',
      ok: fac ? 'Save and confirm' : c ? 'Save college' : 'Add college',
      body: F('College name', 'name', { req: true, value: c && c.name, ro: fac }) + `<div class="grid2">${F('Short name', 'short', { opt: true, value: c && c.short, attrs: 'maxlength="10"' })}${F('City', 'city', { req: true, value: c && c.city })}</div>` +
        F('Address', 'address', { type: 'textarea', req: true, rows: 2, value: c && c.address, ph: 'Street, area and landmark' }) + `<div class="grid2">${F('State', 'state', { req: true, value: c && c.state })}${F('PIN code', 'pin', { req: true, value: c && c.pin, attrs: 'inputmode="numeric" maxlength="6"' })}</div>` +
        F('Google Maps link', 'maps', { type: 'url', req: true, value: c && c.maps, ph: 'https://maps.app.goo.gl/…', help: 'In Google Maps, find the main gate, choose Share, then Copy link.' }) +
        `<fieldset style="border:0;padding:0;margin:6px 0 0"><legend class="h3">Faculty guides</legend><p class="xs muted" style="margin:2px 0 10px">The college's contact people for the event, usually faculty members. A college can have more than one (up to ${MAX_GUIDES}).</p>
        <div data-guides>${gs.map((g, i) => guideRow(i, g)).join('')}</div><button type="button" class="btn o sm" data-addguide>${ic('plus')} Add another guide</button></fieldset>`,
      onMount: f => { const box = $('[data-guides]', f), add = $('[data-addguide]', f); let n = gs.length;
        const sync = () => { const k = $$('[data-guide]', box).length; add.disabled = k >= MAX_GUIDES; $$('[data-guide]', box).forEach((r, j) => { $('b', r).textContent = 'Guide ' + (j + 1); }); };
        add.addEventListener('click', () => { if ($$('[data-guide]', box).length >= MAX_GUIDES) return; box.insertAdjacentHTML('beforeend', guideRow(n, {})); $(`[name=gname${n}]`, box).focus(); n++; sync(); });
        box.addEventListener('click', ev => { const b = ev.target.closest('[data-rmguide]'); if (!b) return; const r = b.closest('[data-guide]'); if ($$('[data-guide]', box).length === 1) { $$('input', r).forEach(x => x.value = ''); } else r.remove(); sync(); });
        sync(); },
      onOk: (v, f) => { let ok = true; const bad = (k, m) => { fieldError(f, k, m); ok = false; };
        if (!fac) { if (!v.name) bad('name', 'Enter the college name.'); else if (db.colleges.some(x => x !== c && x.name.toLowerCase() === v.name.toLowerCase())) bad('name', 'This college is already in the list.'); }
        if (!v.city) bad('city', 'Enter the city.'); if (v.address.length < 8) bad('address', 'Enter the full address.'); if (!v.state) bad('state', 'Enter the state.');
        if (!/^[1-9]\d{5}$/.test(v.pin)) bad('pin', 'Enter the 6-digit PIN code.'); if (!MAPS_RE.test(v.maps)) bad('maps', 'Paste a Google Maps link, for example https://maps.app.goo.gl/…');
        const guides = $$('[data-guide]', f).map(r => { const i = r.dataset.guide, val = k => ($(`[name=${k}${i}]`, r).value || '').trim(); return { i, name: val('gname'), email: val('gemail'), phone: val('gphone').replace(/[\s-]/g, '') }; }).filter(g => g.name || g.email || g.phone);
        guides.forEach(g => { if (g.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(g.email)) bad('gemail' + g.i, 'Enter a valid email address.');
          if (g.phone && !/^[6-9]\d{9}$/.test(g.phone)) bad('gphone' + g.i, 'Enter a 10-digit mobile number.'); if (!g.name) bad('gname' + g.i, 'Enter the guide\'s name.');
          if (g.email && guides.some(h => h !== g && h.email && h.email.toLowerCase() === g.email.toLowerCase())) bad('gemail' + g.i, 'This email is already used for another guide.'); });
        if (!ok) return false;
        const x = c || { id: nid('c') }; const changed = !c || ['address', 'city', 'state', 'pin', 'maps'].some(k => x[k] !== v[k]);
        Object.assign(x, { short: v.short, city: v.city, address: v.address, state: v.state, pin: v.pin, maps: v.maps, guides: guides.map(g => ({ name: g.name, email: g.email, phone: g.phone })) }); if (!fac) x.name = v.name;
        if (fac || org) Object.assign(x, { verifiedBy: me().id, verifiedAt: stamp() });
        else if (changed) { Object.assign(x, { verifiedBy: '', verifiedAt: '' }); notify(db.users.filter(u => u.role === 'faculty' && u.college === x.name).map(u => u.id), { type: 'system', title: 'Please confirm your college address', body: x.name, hash: '#/' }); }
        if (!c) db.colleges.push(x);
        log(fac ? 'Confirmed college details' : c ? 'Edited college' : 'Added college', x.name, (org ? 'Entered by organiser from email · ' : '') + `${x.city} ${x.pin}`); commit(fac || org ? 'College details saved and confirmed' : c ? 'College saved' : 'College added'); } });
  }
  function collegesPage(mode) {
    const org = mode === 'org';
    return {
      nav: 'colleges', crumbs: [['Colleges']],
      html: `<div class="ph"><div><h1>Colleges</h1><p>${org ? 'Address, Google Maps link and faculty guides for each college (a college can have several). When a college sends its details by email, enter them here; you do not need to wait for a faculty guide to update them.' : 'Participating colleges with their address, Google Maps link and faculty guides. Faculty or the organiser confirm the details. Students choose their college from this list when they register.'}</p></div><button type="button" class="btn p" data-a="colAdd">${ic('plus')} Add college</button></div>` +
        table('cols-' + mode, {
          noun: 'colleges', key: r => r.id, name: r => r.name, rows: db.colleges, search: r => r.name + ' ' + r.city + ' ' + (r.guides || []).map(g => g.name).join(' '), ph: 'Search college, city or guide', sort: 'name',
          filters: [{ key: 'v', label: 'Details', options: ['Confirmed', 'Not confirmed'], get: r => r.verifiedBy ? 'Confirmed' : 'Not confirmed' }, { key: 'g', label: 'Faculty guides', options: ['Added', 'Missing'], get: r => (r.guides || []).length ? 'Added' : 'Missing' }],
          cols: [
            { key: 'name', label: 'College', sort: r => r.name, render: r => `<b>${esc(r.name)}</b><div class="sub">${esc(r.short || '')}</div>` },
            { key: 'addr', label: 'Address', render: r => `<span class="xs">${esc(r.address)}, ${esc(r.city)}, ${esc(r.state)} ${esc(r.pin)}</span><div>${mapsLink(r)}</div>` },
            { key: 'g', label: 'Faculty guides', sort: r => (r.guides || []).length, render: r => guideLine(r) },
            { key: 'v', label: 'Confirmed', sort: r => r.verifiedAt || '', render: r => r.verifiedBy ? `${B('s-ok', 'Confirmed')}<div class="sub">${esc(user(r.verifiedBy).name)} · ${fmt(r.verifiedAt)}</div>` : B('s-warn', 'Not confirmed') },
            { key: 'act', label: '', render: r => `<div class="acts"><button type="button" class="btn g sm" data-a="colEdit" data-x="${r.id}">Edit</button></div>` }]
        }) + `<p class="note mt3">${org ? 'Your changes are recorded as confirmed by you, with the date.' : 'Editing the address clears the confirmation and asks the college\'s faculty to confirm it again.'}</p>`
    };
  }
  function collegeCard(u) {
    const c = collegeByName(u.college || ''); if (!c) return '';
    return `<div class="card"><div class="row between wrap"><h2 class="h3">Your college</h2>${c.verifiedBy ? B('s-ok', 'Confirmed') : B('s-warn', 'Please confirm')}</div>
      <div class="m mt2">${esc(c.name)}</div><p class="xs mt1">${esc(c.address)}, ${esc(c.city)}, ${esc(c.state)} ${esc(c.pin)}</p><a class="ulink xs" href="${esc(c.maps)}" target="_blank" rel="noopener noreferrer">Open in Google Maps ↗</a>
      <div class="mt2"><div class="xxs muted">Faculty guides</div>${guideLine(c)}</div>
      <div class="xs muted mt2">${c.verifiedBy ? `Confirmed by ${esc(user(c.verifiedBy).name)} on ${fmt(c.verifiedAt)}.` : 'Check that the address and the map pin are correct. Judges and students use it to reach the college.'} You can also email corrections to the organiser, who updates them.</div>
      <div class="row wrap mt3">${c.verifiedBy ? '' : `<button type="button" class="btn p sm" data-a="colVerify" data-x="${c.id}">The details are correct</button>`}<button type="button" class="btn o sm" data-a="colFix" data-x="${c.id}">Correct the details</button></div></div>`;
  }

  /* ================= Venues ================= */
  function venueDialog(e, v) {
    modal({ onMount: f => { const s = $('[name=fromCol]', f); if (s) s.addEventListener('change', () => { const c = db.colleges.find(x => x.id === s.value); if (!c) return; $('[name=address]', f).value = `${c.name}, ${c.address}, ${c.city}, ${c.state} ${c.pin}`; $('[name=maps]', f).value = c.maps; }); },
      title: v ? 'Edit venue' : 'Add venue', sub: 'Shown to participants, judges and faculty of ' + esc(e.name) + '.', ok: v ? 'Save venue' : 'Add venue',
      body: F('What is it for?', 'label', { req: true, value: v ? v.label : '', ph: 'e.g. Final sessions with judges' }) + (db.colleges.length ? F('Start from a college address', 'fromCol', { type: 'select', opt: true, options: [['', 'Choose a college (optional)']].concat(db.colleges.map(c => [c.id, c.name + (c.verifiedBy ? '' : ' (address not verified yet)')])), help: 'Fills the address and Maps link. Add the hall or room.' }) : '') + F('Address', 'address', { type: 'textarea', req: true, rows: 3, value: v ? v.address : '' }) +
        F('Google Maps link', 'maps', { type: 'url', req: true, value: v ? v.maps : '', ph: 'https://maps.app.goo.gl/…', help: 'In Google Maps, choose Share, then Copy link.' }),
      onOk: (x, f) => {
        let ok = true; if (!x.label) { fieldError(f, 'label', 'Say what the venue is for.'); ok = false; }
        if (x.address.length < 10) { fieldError(f, 'address', 'Enter the full address.'); ok = false; }
        if (!MAPS_RE.test(x.maps)) { fieldError(f, 'maps', 'Paste a Google Maps link, for example https://maps.app.goo.gl/…'); ok = false; }
        if (!ok) return false;
        if (v) Object.assign(v, { label: x.label, address: x.address, maps: x.maps, by: me().id, at: stamp() });
        else e.venues.push({ id: nid('vn'), label: x.label, address: x.address, maps: x.maps, by: me().id, at: stamp() });
        notify(participantsOf(e.id).concat(judgesOf(e.id).map(j => j.id), e.faculty, [e.organiser]).filter(id => id !== me().id), { ev: e.id, type: 'system', title: (v ? 'Venue updated: ' : 'Venue added: ') + x.label, body: e.name + ' · ' + x.address, hash: '#/' });
        log(v ? 'Updated venue' : 'Added venue', x.label, x.address, e.id); commit(v ? 'Venue updated. Everyone in the event was notified.' : 'Venue added. Everyone in the event was notified.');
      } });
  }

  /* ================= Prizes (Google Pay, winners only) ================= */
  function requestPayouts(e) {
    if (!e.prizes.enabled) return 0;
    const last = msOf(e.id).slice(-1)[0]; let n = 0;
    teamsOf(e.id).forEach(t => {
      const award = last && decision(last, t), amt = award && e.prizes.amounts[award];
      if (!amt || db.payouts[e.id + '|' + t.id]) return;
      db.payouts[e.id + '|' + t.id] = { award, amount: amt, status: 'Requested', requested: stamp() };
      notify([t.spoc], { ev: e.id, type: 'result', title: 'Provide your Google Pay number to receive your prize', body: `${t.name} won ${award} (${inr(amt)}) in ${e.name}. As team lead, add the Google Pay number the prize should be paid to.`, hash: '#/e/' + e.id + '/results' });
      n++;
    });
    return n;
  }
  function prizeCard(e, t) {
    const po = payout(e, t); if (!po) return '';
    const lead = t.spoc === me().id;
    const head = `<div class="row between wrap"><h2 class="h3">Prize: ${esc(po.award)} · ${inr(po.amount)}</h2>${po.status === 'Paid' ? B('s-ok', 'Paid') : po.status === 'Provided' ? B('s-pend', 'Number received') : B('s-warn', 'Action needed')}</div>`;
    if (po.status === 'Paid') return `<div class="card">${head}<p class="xs mt2">Paid to Google Pay ${esc(maskNo(po.gpay))} on ${fmt(po.paidAt)}. UPI reference ${esc(po.ref)}.</p></div>`;
    if (!lead) return `<div class="card">${head}<p class="xs mt2">${po.status === 'Provided' ? 'Your team lead has provided the Google Pay number. The organiser will pay the prize.' : `Your team lead, ${esc(user(t.spoc).name)}, needs to provide the Google Pay number for the prize.`}</p></div>`;
    if (po.status === 'Provided' && !UI.open['gp' + t.id]) return `<div class="card">${head}<p class="xs mt2">Google Pay number ${esc(maskNo(po.gpay))} (${esc(po.holder)})${po.pan ? ' · PAN ' + esc(po.pan.slice(0, 2) + '•••••' + po.pan.slice(-2)) : ''} received ${fmt(po.at)}. The organiser will pay the prize to this number.</p><button type="button" class="btn g sm mt2" data-a="tk" data-x="gp${t.id}">Change number</button></div>`;
    return `<div class="card">${head}<p class="xs mt2">Congratulations. Add the Google Pay number the prize should be paid to. We only ask winners for this, after results are announced.</p>
      <form id="gpf" class="grid2 mt3" novalidate>${FEAT('pan') ? F('PAN', 'pan', { req: true, value: po.pan || '', ph: 'ABCDE1234F', attrs: 'maxlength="10" autocapitalize="characters"', help: 'Needed for prize payouts above the tax threshold.' }) : ''}${F('Google Pay mobile number', 'gpay', { type: 'tel', req: true, value: po.gpay || '', ph: '10-digit mobile number', attrs: 'inputmode="numeric" autocomplete="tel-national"' })}${F('Name on the Google Pay account', 'holder', { req: true, value: po.holder || user(t.spoc).name })}</form>
      <label class="chk xs"><input type="checkbox" id="gpok"> I confirm this number belongs to a member of ${esc(t.name)}.</label>
      <div class="row mt3"><button type="button" class="btn p" data-a="saveGpay" data-x="${e.id}|${t.id}">Save Google Pay number</button></div></div>`;
  }
  function orgPrizes(e) {
    const rows = teamsOf(e.id).map(t => ({ t, po: payout(e, t) })).filter(x => x.po);
    if (!e.prizes.enabled) return '';
    return `<div class="card mt4"><h2 class="h3">Prizes</h2><p class="xs muted mt1">Google Pay numbers are requested only from winning teams, after results are disclosed.</p>
      ${rows.length ? `<div class="tbl mt2"><table class="t"><thead><tr><th>Team</th><th>Award</th><th class="right">Amount</th><th>Google Pay</th><th>Status</th><th><span class="sr-only">Action</span></th></tr></thead><tbody>${rows.map(({ t, po }) => `<tr><td><b>${esc(t.name)}</b><div class="sub">Lead: ${esc(user(t.spoc).name)}</div></td><td class="xs">${esc(po.award)}</td><td class="right tnum">${inr(po.amount)}</td><td class="xs">${po.gpay ? `<span class="mono">${esc(po.gpay)}</span><div class="sub">${esc(po.holder)}</div>` : '<span class="muted">Not provided yet</span>'}</td><td>${po.status === 'Paid' ? B('s-ok', 'Paid') : po.status === 'Provided' ? B('s-pend', 'Ready to pay') : B('s-warn', 'Waiting for winner')}</td><td class="right">${po.status === 'Provided' ? `<button type="button" class="btn o sm" data-a="markPaid" data-x="${e.id}|${t.id}">Mark as paid</button>` : po.status === 'Requested' ? `<button type="button" class="btn g sm" data-a="remindGpay" data-x="${e.id}|${t.id}">Remind</button>` : `<span class="xs muted">Ref ${esc(po.ref)}</span>`}</td></tr>`).join('')}</tbody></table></div>`
        : `<p class="xs mt2">${e.status === 'disclosed' ? 'No team has a prize-winning result.' : 'Winners are asked for their Google Pay number when you disclose results.'}</p>`}</div>`;
  }

  /* ================= Feedback survey ================= */
  const Q = [['overall', 'Overall, how was the event?'], ['organisation', 'How well was it organised?'], ['fairness', 'How fair was the judging?']];
  const SROLE = { participants: 'participant', judges: 'judge', faculty: 'faculty', sponsors: 'sponsor' };
  function surveyFor(u) {
    return db.surveys.filter(s => s.status === 'open' && s.roles.some(r => {
      const e = evt(s.ev); if (SROLE[r] !== u.role) return false;
      return r === 'participants' ? participantsOf(e.id).includes(u.id) : r === 'faculty' ? e.faculty.includes(u.id) : (u.events || []).includes(e.id);
    }) && !db.responses.some(x => x.survey === s.id && x.user === u.id));
  }
  const surveyNav = cur => { const u = me(), s = u && surveyFor(u)[0]; return s ? navItem('#/survey/' + s.id, 'Feedback survey', 'survey', cur, '1') : ''; };
  function surveyPage(p) {
    const u = me(), s = db.surveys.find(x => x.id === p.id); if (!s) return null;
    const e = evt(s.ev), done = db.responses.find(x => x.survey === s.id && x.user === u.id), open = surveyFor(u).includes(s);
    if (!open && !done) return { nav: 'survey', crumbs: [['Feedback survey']], html: `<div class="tbl">${empty({ icon: 'info', title: s.status === 'closed' ? 'This survey is closed' : 'This survey is not for you', desc: 'Thank you for your interest.' })}</div>` };
    if (done) return { nav: 'survey', crumbs: [['Feedback survey']], html: `<div class="ph"><div><h1>Feedback: ${esc(e.name)}</h1></div></div><div class="alert ok"><span class="ico">${ic('check')}</span><div>Thank you. Your feedback was sent on ${fmt(done.at)}.</div></div>` };
    return {
      nav: 'survey', crumbs: [['Feedback survey']],
      html: `<div class="ph"><div><h1>Feedback: ${esc(e.name)}</h1><p>The organiser asks for your feedback. It takes about two minutes. Your answers are seen by the organiser only.</p></div></div>
      <form id="svf" class="card" novalidate style="max-width:720px">${Q.map(([k, l]) => `<fieldset class="fld" style="border:0;padding:0;margin:0 0 16px"><legend class="lbl">${l} <span class="req">*</span></legend><div class="row wrap g4">${[1, 2, 3, 4, 5].map(n => `<label class="chk"><input type="radio" name="${k}" value="${n}">${n}${n === 1 ? ' (poor)' : n === 5 ? ' (excellent)' : ''}</label>`).join('')}</div></fieldset>`).join('')}
        ${F('What worked well?', 'good', { type: 'textarea', opt: true, rows: 3 })}${F('What should we improve?', 'improve', { type: 'textarea', opt: true, rows: 3 })}
        <div class="row" style="justify-content:flex-end"><button type="submit" class="btn p">Send feedback</button></div></form>`,
      after: () => $('#svf').addEventListener('submit', ev => { ev.preventDefault(); A.sendSurvey(s.id); })
    };
  }
  function surveyResults(e) {
    const s = db.surveys.filter(x => x.ev === e.id).slice(-1)[0];
    if (!s) return `<div class="card mt4"><h2 class="h3">Feedback survey</h2><p class="xs mt1">Ask participants, judges and faculty how the event went. Nothing is sent until you start it.</p><button type="button" class="btn o sm mt2" data-a="startSurvey" data-x="${e.id}"${dis(LIFE.indexOf(e.status) < 2 ? 'Available once the event is closed for participants.' : '')}>Send feedback survey</button></div>`;
    const rs = db.responses.filter(r => r.survey === s.id), invited = s.roles.reduce((n, r) => n + (r === 'participants' ? participantsOf(e.id).length : r === 'faculty' ? e.faculty.length : db.users.filter(u => u.role === SROLE[r] && (u.events || []).includes(e.id)).length), 0);
    const av = k => rs.length ? (rs.reduce((n, r) => n + r.r[k], 0) / rs.length).toFixed(1) : '–';
    return `<div class="card mt4"><div class="row between wrap"><h2 class="h3">Feedback survey</h2>${s.status === 'open' ? B('s-ok', 'Open') : B('s-pend', 'Closed')}</div><p class="xs muted mt1">Sent ${fmt(s.at)} to ${esc(s.roles.join(', '))} · ${rs.length} of ${invited} responded</p>
      <div class="grid3 mt2">${Q.map(([k, l]) => `<div class="kpi"><div class="v">${av(k)}</div><div class="l">${esc(l.replace('?', ''))} (out of 5)</div></div>`).join('')}</div>
      ${rs.length ? `<div class="mt3">${rs.map(r => `<div class="xs mt2"><b>${esc(ROLE_TITLE[user(r.user).role])}</b> · ${fmt(r.at)}${r.good ? `<div>Worked well: ${esc(r.good)}</div>` : ''}${r.improve ? `<div class="muted">Improve: ${esc(r.improve)}</div>` : ''}</div>`).join('')}</div>` : ''}
      ${s.status === 'open' ? `<div class="row mt3"><button type="button" class="btn g sm" data-a="closeSurvey" data-x="${s.id}">Close survey</button></div>` : ''}</div>`;
  }

  /* ================= Certificates ================= */
  function openCertificate(e, t, u) {
    const last = msOf(e.id).slice(-1)[0], award = last && decision(last, t);
    const title = ['Winner', 'Runner-up', 'Finalist'].includes(award) ? 'Certificate of Achievement' : 'Certificate of Participation';
    const code = ('CMS-' + e.id + '-' + t.id + '-' + u.id.slice(-4)).toUpperCase();
    const w = window.open('', '_blank'); if (!w) { toast('Allow pop-ups to open the certificate.'); return; }
    w.document.write(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font-family:Georgia,serif;margin:0;display:grid;place-items:center;min-height:100vh;background:#f1f5f9}.c{background:#fff;border:10px double #1b365d;width:min(900px,92vw);padding:56px;text-align:center}h1{color:#1b365d;margin:0 0 8px;font-size:34px}p{font-size:18px;color:#1f2933;margin:10px 0}.n{font-size:30px;font-weight:bold;margin:18px 0}.s{font-family:Arial,sans-serif;font-size:12px;color:#475569;margin-top:36px}@media print{body{background:#fff}button{display:none}}</style></head><body><div class="c"><h1>${esc(title)}</h1><p>This is to certify that</p><div class="n">${esc(u.name)}</div><p>of team ${esc(t.name)}${award && award !== 'Participant' ? ' was awarded <b>' + esc(award) + '</b> in' : ' took part in'}</p><p><b>${esc(e.name)}</b></p><p>${esc(fmtD(e.end))}</p><div class="s">Organised by Westbridge Institute of Technology with PlacementHub · Verification code ${esc(code)}</div><button onclick="print()" style="margin-top:24px;padding:8px 16px">Print or save as PDF</button></div></body></html>`);
    w.document.close(); log('Downloaded certificate', u.name, e.name, e.id); save();
  }

  /* ================= Discussion forum (moderated, public to students, faculty and organiser) =================
     Every question and every reply is held until the organiser approves it. Organiser posts are published straight away.
     Judges and sponsors have no access. Authors see their own held posts; everyone else sees only approved ones. */
  const FM_ROLE = { participant: 'Student', faculty: 'Faculty', organiser: 'Organiser' };
  const canForum = u => !!u && !!FM_ROLE[u.role];
  const fmSee = (x, u) => u.role === 'organiser' || x.status === 'approved' || x.by === u.id;
  const fmPendingList = () => { const out = []; (db.forum || []).forEach(q => { if (q.status === 'pending') out.push({ q, r: null, x: q }); (q.replies || []).forEach(r => { if (r.status === 'pending' && q.status === 'approved') out.push({ q, r, x: r }); }); }); return out.sort((a, b) => a.x.at.localeCompare(b.x.at)); };
  const fmPending = () => fmPendingList().length;
  const fmLast = q => (q.replies || []).filter(r => r.status === 'approved').reduce((m, r) => r.at > m ? r.at : m, q.at);
  const fmWho = id => { const a = user(id); return `<b>${esc(a.name)}</b> <span class="tag">${esc(FM_ROLE[a.role] || ROLE_TITLE[a.role] || '')}</span>`; };
  const fmState = x => x.status === 'pending' ? B('s-warn', 'Waiting for approval') : x.status === 'rejected' ? B('s-fail', 'Not published') : '';
  const forumNav = cur => { const u = me(); return canForum(u) ? navItem('#/forum', 'Discussion forum', 'forum', cur, u.role === 'organiser' ? fmPending() : 0, 'users') : ''; };
  const forumEvents = u => db.events.filter(e => e.status !== 'draft' && (u.role === 'organiser' || (u.role === 'faculty' ? e.faculty.includes(u.id) : !!myTeam(e.id, u.id))));

  function forumPage() {
    const u = me(); if (!canForum(u)) return null;
    const org = u.role === 'organiser', pend = fmPending();
    let f = UI.tab.forum || (org && pend ? 'review' : 'all');
    if (!org && (f === 'review' || f === 'rejected')) f = 'all';
    const mineAll = (db.forum || []).filter(q => fmSee(q, u));
    let list;
    if (f === 'review') list = null;
    else if (f === 'mine') list = mineAll.filter(q => q.by === u.id || (q.replies || []).some(r => r.by === u.id));
    else if (f === 'rejected') list = (db.forum || []).filter(q => q.status === 'rejected');
    else list = mineAll.filter(q => q.status === 'approved' || (!org && q.by === u.id));
    if (list) list = list.slice().sort((a, b) => fmLast(b).localeCompare(fmLast(a)));
    const tabs = (org ? [['review', 'Needs approval ' + pend], ['all', 'Published'], ['rejected', 'Not published']] : [['all', 'All discussions'], ['mine', 'My posts']])
      .map(([k, l]) => `<button type="button" class="tab${f === k ? ' on' : ''}" aria-pressed="${f === k}" data-a="setTab" data-x="forum|${k}">${l}</button>`).join('');
    const intro = org ? 'Review each question and reply before it goes public. Your own posts are published straight away.' : 'Ask the organisers a question that everyone can learn from. Questions and replies are checked by the organiser before they appear. Judges do not see this forum.';
    const row = q => { const n = (q.replies || []).filter(r => r.status === 'approved').length, last = fmLast(q);
      return `<tr><td><a href="#/forum/${q.id}"><b>${esc(q.title)}</b></a> ${fmState(q)}<div class="sub" style="max-width:420px">${esc(q.text.slice(0, 110))}${q.text.length > 110 ? '…' : ''}</div></td><td class="xs">${q.ev ? esc(evt(q.ev).name) : 'General'}</td><td class="xs">${fmWho(q.by)}<div class="sub">${fmt(q.at)}</div></td><td class="xs tnum">${n}${n && last !== q.at ? `<div class="sub">${fmt(last)}</div>` : ''}</td><td class="right"><a class="btn o sm" href="#/forum/${q.id}">Open</a></td></tr>`; };
    let body;
    if (f === 'review') {
      const items = fmPendingList();
      body = items.length ? `<div class="tbl"><table class="t"><thead><tr><th>Waiting</th><th>From</th><th>Event</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>${items.map(({ q, r, x }) => `<tr><td>${r ? B('s-pend', 'Reply') + ' to ' : B('s-warn', 'Question') + ' '}<b>${esc(q.title)}</b><div class="xs" style="white-space:pre-wrap;max-width:520px;margin-top:4px">${esc(x.text)}</div></td><td class="xs">${fmWho(x.by)}<div class="sub">${fmt(x.at)}</div></td><td class="xs">${q.ev ? esc(evt(q.ev).name) : 'General'}</td><td class="right" style="white-space:nowrap"><button type="button" class="btn p sm" data-a="fmApprove" data-x="${q.id}|${r ? r.id : ''}">Approve</button> <button type="button" class="btn o sm" data-a="fmReject" data-x="${q.id}|${r ? r.id : ''}">Reject</button></td></tr>`).join('')}</tbody></table></div>`
        : `<div class="tbl">${empty({ icon: 'check', title: 'Nothing waiting for approval', desc: 'New questions and replies from students and faculty appear here first.' })}</div>`;
    } else {
      body = list.length ? `<div class="tbl"><table class="t"><thead><tr><th>Discussion</th><th>Event</th><th>Asked by</th><th>Replies</th><th><span class="sr-only">Open</span></th></tr></thead><tbody>${list.map(row).join('')}</tbody></table></div>`
        : `<div class="tbl">${empty({ icon: 'message', title: f === 'mine' ? 'You have not posted yet' : 'No discussions yet', desc: f === 'rejected' ? 'Posts you decline appear here.' : 'Ask a question and the organiser will review it before it is published.', cta: f === 'rejected' ? '' : '<button type="button" class="btn p sm" data-a="fmNew">Ask a question</button>' })}</div>`;
    }
    return { nav: 'forum', crumbs: [['Discussion forum']],
      html: `<div class="ph"><div><h1>Discussion forum</h1><p>${intro}</p></div><button type="button" class="btn p" data-a="fmNew">${ic('plus')} ${org ? 'Post a topic' : 'Ask a question'}</button></div><div class="tabs" role="group" aria-label="Filter discussions">${tabs}</div>${body}` };
  }

  function forumThreadPage(p) {
    const u = me(), q = (db.forum || []).find(x => x.id === p.id);
    if (!canForum(u) || !q || !fmSee(q, u)) return null;
    const org = u.role === 'organiser', reps = (q.replies || []).filter(r => fmSee(r, u)).sort((a, b) => a.at.localeCompare(b.at));
    const mod = (x, rid) => org && x.status === 'pending' ? `<div class="row mt2"><button type="button" class="btn p sm" data-a="fmApprove" data-x="${q.id}|${rid}">Approve</button><button type="button" class="btn o sm" data-a="fmReject" data-x="${q.id}|${rid}">Reject</button></div>` : '';
    const why = x => x.status === 'rejected' && x.note && (org || x.by === u.id) ? `<div class="xs muted mt1">Reason: ${esc(x.note)}</div>` : '';
    const note = (x, mine) => x.status === 'pending' && !org && mine ? `<div class="xs muted mt1">Only you can see this until the organiser approves it.</div>` : '';
    const reply = r => `<div class="card" style="margin-top:10px${r.status !== 'approved' ? ';border-style:dashed' : ''}"><div class="row between wrap"><span>${fmWho(r.by)} <span class="xs muted">· ${fmt(r.at)}</span></span>${fmState(r)}</div><p class="xs mt2" style="white-space:pre-wrap">${esc(r.text)}</p>${note(r, r.by === u.id)}${why(r)}${mod(r, r.id)}</div>`;
    return { nav: 'forum', crumbs: [['Discussion forum', '#/forum'], [q.title]],
      html: `<div class="ph"><div><h1>${esc(q.title)}</h1><p>${q.ev ? esc(evt(q.ev).name) : 'General'} · Public to students, faculty and organisers</p></div></div>
        <div class="card"><div class="row between wrap"><span>${fmWho(q.by)} <span class="xs muted">· ${fmt(q.at)}</span></span>${fmState(q)}</div><p class="mt2" style="white-space:pre-wrap">${esc(q.text)}</p>${note(q, q.by === u.id)}${why(q)}${mod(q, '')}</div>
        <h2 class="h3 mt4">${plural(reps.filter(r => r.status === 'approved').length, 'reply', 'replies')}</h2>${reps.map(reply).join('')}
        ${q.status === 'approved' ? `<div class="card mt4"><div class="fld"><label class="lbl" for="fmr">Your reply</label><textarea class="in" id="fmr" rows="3" maxlength="1500" placeholder="Write a reply"></textarea>${org ? '' : '<div class="help">The organiser checks your reply before it is published.</div>'}</div><div class="row" style="justify-content:flex-end"><button type="button" class="btn p" data-a="fmReply" data-x="${q.id}">${org ? 'Post reply' : 'Send for approval'}</button></div></div>` : `<p class="note mt4">${q.status === 'pending' ? 'Replies open once the question is approved.' : 'This question was not published, so it cannot take replies.'}</p>`}` };
  }

  function forumDialog() {
    const u = me(), org = u.role === 'organiser';
    modal({ title: org ? 'Post a topic' : 'Ask a question', sub: org ? 'Published straight away to students and faculty.' : 'The organiser reviews it first. It appears in the forum once approved.', ok: org ? 'Publish' : 'Send for approval', wide: true,
      body: F('Event', 'ev', { type: 'select', options: [['', 'General (not about one event)']].concat(forumEvents(u).map(e => [e.id, e.name])) }) + F('Title', 'title', { req: true, ph: 'A short summary of your question', attrs: 'maxlength="120"' }) + F('Details', 'text', { type: 'textarea', req: true, rows: 5, attrs: 'maxlength="1500"' }) +
        `<p class="note">Everything here is visible to students, faculty and organisers. Do not share personal details or contact numbers. Use Messages for private matters.</p>`,
      onOk: (v, f) => {
        let ok = true; if (v.title.length < 5) { fieldError(f, 'title', 'Enter a title of at least 5 characters.'); ok = false; } if (v.text.length < 10) { fieldError(f, 'text', 'Describe your question in a little more detail.'); ok = false; } if (!ok) return false;
        const q = { id: nid('fq'), ev: v.ev, by: u.id, title: v.title, text: v.text, at: stamp(), status: org ? 'approved' : 'pending', replies: [] };
        db.forum.push(q); fmAfterPost(q, null); save(); location.hash = '#/forum/' + q.id; toast(org ? 'Topic published' : 'Sent for approval. It appears in the forum once the organiser approves it.');
      } });
  }
  function fmAfterPost(q, r) {
    const u = me(), x = r || q;
    if (x.status === 'pending') notify([ORG], { ev: q.ev || null, type: 'system', title: (r ? 'Forum reply' : 'Forum question') + ' waiting for approval', body: u.name + ': ' + (r ? 'Re: ' : '') + q.title, hash: '#/forum' });
    log(r ? 'Posted forum reply' : 'Posted forum question', q.title, x.status === 'pending' ? 'Waiting for approval' : 'Published', q.ev || '');
  }
  const fmFind = x => { const [qid, rid] = x.split('|'), q = db.forum.find(y => y.id === qid); return { q, r: rid ? q.replies.find(y => y.id === rid) : null }; };

  Object.assign(A, {
    fmNew: () => forumDialog(),
    fmReply: x => { const q = db.forum.find(y => y.id === x), el = $('#fmr'), text = el ? el.value.trim() : '', u = me();
      if (text.length < 2) { toast('Write a reply before sending.'); if (el) el.focus(); return; }
      const r = { id: nid('fr'), by: u.id, at: stamp(), text, status: u.role === 'organiser' ? 'approved' : 'pending' };
      q.replies.push(r); fmAfterPost(q, r);
      if (r.status === 'approved' && q.by !== u.id) notify([q.by], { ev: q.ev || null, type: 'qa', title: 'New reply to your forum question', body: q.title, hash: '#/forum/' + q.id });
      commit(r.status === 'pending' ? 'Sent for approval. It appears once the organiser approves it.' : 'Reply published'); },
    fmApprove: x => { const { q, r } = fmFind(x), it = r || q, u = me(); if (it.status !== 'pending') return;
      it.status = 'approved'; it.decidedBy = u.id; it.decidedAt = stamp();
      notify([it.by], { ev: q.ev || null, type: 'qa', title: (r ? 'Your reply' : 'Your question') + ' was published', body: q.title, hash: '#/forum/' + q.id });
      if (r && q.by !== it.by) notify([q.by], { ev: q.ev || null, type: 'qa', title: 'New reply to your forum question', body: q.title, hash: '#/forum/' + q.id });
      log('Approved forum ' + (r ? 'reply' : 'question'), q.title, 'By ' + user(it.by).name, q.ev || ''); commit('Published to the forum'); },
    fmReject: x => { const { q, r } = fmFind(x), it = r || q;
      modal({ title: 'Reject this ' + (r ? 'reply' : 'question') + '?', sub: 'It will not appear in the forum. The author sees your reason.', ok: 'Reject', danger: false,
        body: `<p class="xs" style="white-space:pre-wrap;margin-bottom:12px">${esc(it.text.slice(0, 300))}</p>` + F('Reason', 'note', { type: 'textarea', req: true, rows: 3, ph: 'For example: already answered in the event rules, or please use Messages for this.' }),
        onOk: (v, f) => { if (!v.note) { fieldError(f, 'note', 'Give a short reason.'); return false; }
          it.status = 'rejected'; it.note = v.note; it.decidedBy = me().id; it.decidedAt = stamp();
          notify([it.by], { ev: q.ev || null, type: 'qa', title: (r ? 'Your reply' : 'Your question') + ' was not published', body: v.note, hash: '#/forum/' + q.id });
          log('Rejected forum ' + (r ? 'reply' : 'question'), q.title, v.note, q.ev || ''); commit('Rejected. The author was told why.'); } }); }
  });

  /* ================= Actions ================= */
  Object.assign(A, {
    newThread: x => newThreadDialog(x),
    msgOnly: x => newThreadDialog(x, true),
    thReply: x => { const th = db.threads.find(t => t.id === x), el = $('#thr'), text = el ? el.value.trim() : ''; if (!text) { toast('Write a reply before sending.'); if (el) el.focus(); return; } const cc = addMsg(th, text); commit(cc.length ? `Reply sent. A copy was emailed via ${MAIL} to ${plural(cc.length, 'team member')}.` : 'Reply sent'); },
    newBroadcast: () => broadcastDialog(),
    viewBroadcast: x => { const b = db.broadcasts.find(y => y.id === x); modal({ title: b.subject, sub: `Sent ${fmt(b.at)} via ${MAIL} to ${plural(b.count, 'person', 'people')} · ${esc(audText(b))}`, ok: false, cancel: 'Close', body: `<p class="xs" style="white-space:pre-wrap">${esc(b.body)}</p>` }); },
    addVenue: x => venueDialog(evt(x)),
    editVenue: x => { const [ev, id] = x.split('|'), e = evt(ev); venueDialog(e, e.venues.find(v => v.id === id)); },
    delVenue: x => { const [ev, id] = x.split('|'), e = evt(ev), v = e.venues.find(y => y.id === id); confirmBox({ title: 'Remove this venue?', sub: esc(v.label), ok: 'Remove venue', danger: true, onOk: () => withUndo(() => { e.venues = e.venues.filter(y => y !== v); log('Removed venue', v.label, '', e.id); }, 'Venue removed') }); },
    saveBooking: x => { const m = msById(x), b = bookingOf(m.id), f = $('#bkf'); $$('[data-err]', f).forEach(n => n.remove()); $$('.err', f).forEach(n => n.classList.remove('err'));
      const v = { from: $('[name=from]', f).value, to: $('[name=to]', f).value, start: $('[name=start]', f).value, end: $('[name=end]', f).value, len: +$('[name=len]', f).value, skipWeekends: $('[name=skipWeekends]', f).checked };
      let ok = true; const bad = (n, t) => { fieldError(f, n, t); ok = false; };
      if (!v.from) bad('from', 'Pick the first date.'); if (!v.to) bad('to', 'Pick the last date.'); else if (v.from && v.to < v.from) bad('to', 'The last date must be on or after the first date.');
      if (!v.start || !v.end || v.end <= v.start) bad('end', 'The daily end must be after the start.');
      else if ((Date.parse('2000-01-01T' + v.end) - Date.parse('2000-01-01T' + v.start)) / 60000 < v.len) bad('end', 'The day is shorter than one slot.');
      if (v.from && v.to && Date.parse(v.to + 'T23:59:00+05:30') < NOW) bad('to', 'Pick dates in the future.');
      if (!ok) { toast('Fix the highlighted fields.'); return; }
      Object.assign(b, v); const r = buildSlots(m);
      Object.assign(m, { sessionFor: $('[name=sessionFor]', f).value.trim() });
      log('Set session slots', m.name, `${v.from} to ${v.to}, ${v.start}-${v.end}, ${v.len} min`, m.ev); commit(`${plural(r.total, 'slot')} ready${r.kept ? ` (${r.kept} booked slots kept)` : ''}.${b.open ? '' : ' Open booking when you want judges to choose.'}`); },
    openBooking: x => { const m = msById(x), b = bookingOf(m.id), js = poolJudges();
      confirmBox({ title: 'Open booking for judges?', sub: `${plural(slotsOf(m.id).length, 'slot')} for ${esc(evt(m.ev).name)}. An email goes via ${MAIL} to all ${plural(js.length, 'judge')} in the system asking if they want to book a slot.`, ok: 'Open booking',
        onOk: () => { b.open = true; b.openedAt = stamp(); notify(js.map(j => j.id), { ev: m.ev, type: 'deadline', title: 'Book your time for judge sessions', body: `${evt(m.ev).name}. ${purposeOf(m)} Pick one or more slots if you can give the time.`, hash: '#/sessions' });
          log('Opened judge booking', m.name, plural(js.length, 'judge') + ' emailed via ' + MAIL, m.ev); commit(`Booking open. ${plural(js.length, 'judge')} emailed via ${MAIL}.`); } }); },
    closeBooking: x => { const m = msById(x); bookingOf(m.id).open = false; log('Closed judge booking', m.name, '', m.ev); commit('Booking closed. Booked slots stay as they are.'); },
    remindBooking: x => { const m = msById(x), js = poolJudges().filter(j => !db.slots.some(s => s.ms === m.id && s.judge === j.id)); notify(js.map(j => j.id), { ev: m.ev, type: 'deadline', title: 'Reminder: judge session slots are open', body: `${evt(m.ev).name} · ${slotsOf(m.id).filter(s => !s.judge).length} slots still free.`, hash: '#/sessions' }); log('Reminded judges to book', m.name, plural(js.length, 'judge'), m.ev); commit(`Reminder emailed via ${MAIL} to ${plural(js.length, 'judge')} who have not booked`); },
    bookSlot: x => { const s = db.slots.find(y => y.id === x), m = msById(s.ms), e = evt(m.ev), u = me();
      if (s.judge) { toast('Another judge has just booked this slot.'); render(); return; }
      if (!(db.booking[m.id] || {}).open) { toast('Booking has been closed by the organiser.'); render(); return; }
      s.judge = u.id; if (!judgeEvs(u).includes(e.id)) { if (u.role === 'faculty') u.judging = (u.judging || []).concat(e.id); else u.events = (u.events || []).concat(e.id); }
      notify([e.organiser], { ev: e.id, type: 'system', title: `${u.name} booked a session slot`, body: `${e.name} · ${fmt(s.start)}. Give it to a team.`, hash: `#/e/${e.id}/sessions` });
      log('Booked session slot', `${m.name} · ${fmt(s.start)}`, u.name, e.id); commit(`Booked ${fmt(s.start)}. The organiser will give it to a team.`); },
    cancelBook: x => { const s = db.slots.find(y => y.id === x), m = msById(s.ms), e = evt(m.ev);
      if (s.team) { toast('This slot has already been given to a team. Message the organiser to change it.'); return; }
      confirmBox({ title: 'Cancel this booking?', sub: `${esc(fmt(s.start))} · ${esc(e.name)}. The slot becomes free for other judges.`, ok: 'Cancel booking', danger: true,
        onOk: () => { s.judge = ''; notify([e.organiser], { ev: e.id, type: 'system', title: `${me().name} cancelled a slot`, body: `${e.name} · ${fmt(s.start)}`, hash: `#/e/${e.id}/sessions` }); log('Cancelled slot booking', `${m.name} · ${fmt(s.start)}`, me().name, e.id); commit('Booking cancelled'); } }); },
    assignSlot: (x, el) => { const s = db.slots.find(y => y.id === x), m = msById(s.ms), e = evt(m.ev), old = s.team && team(s.team), t = el.value && team(el.value);
      const go = () => { s.team = el.value; s.meet = ''; s.manual = false; s.access = ''; s.invited = [];
        if (old && old !== t) notify(old.members, { ev: e.id, type: 'deadline', title: `Your session slot was cancelled: ${fmt(s.start)}`, body: `${e.name}. The organiser will give your team another slot.`, hash: '#/e/' + e.id });
        if (t) notify(t.members, { ev: e.id, type: 'deadline', title: `Your session with a judge: ${fmt(s.start)} IST`, body: `${e.name} · with ${user(s.judge).name}. ${purposeOf(m)} The Google Meet link follows in a calendar invite.`, hash: '#/e/' + e.id });
        notify([s.judge], { ev: e.id, type: 'deadline', title: t ? `${t.name} has your slot at ${fmt(s.start)}` : `Your slot at ${fmt(s.start)} has no team now`, body: e.name, hash: '#/sessions' });
        log(t ? (old ? 'Changed team for slot' : 'Gave slot to team') : 'Removed team from slot', `${m.name} · ${fmt(s.start)}`, (old ? old.name + ' → ' : '') + (t ? t.name : 'none'), e.id);
        commit(t ? `${t.name} has the ${fmt(s.start)} slot with ${user(s.judge).name}. The team and the judge were notified.` : 'Team removed from the slot'); };
      if (s.meet) return confirmBox({ title: 'Change the team for this slot?', sub: `${esc(fmt(s.start))} with ${esc(user(s.judge).name)}. The Meet link and calendar invite for ${esc(old ? old.name : 'the old team')} are cancelled. Create a new link after the change.`, ok: 'Change team', onOk: go, onCancel: () => render() });
      go(); },
    fillSlots: x => { const m = msById(x), e = evt(m.ev), sl = slotsOf(m.id), used = new Set(sl.filter(s => s.team).map(s => s.team));
      const free = teamsOf(e.id).filter(t => t.status === 'active' && !used.has(t.id)).sort((a, b) => a.name.localeCompare(b.name)), open = sl.filter(s => s.judge && !s.team && Date.parse(s.start) > NOW).sort((a, b) => a.start.localeCompare(b.start));
      const n = Math.min(free.length, open.length);
      confirmBox({ title: `Give ${plural(n, 'booked slot')} to teams?`, sub: `Teams without a slot are given the earliest booked slots, in alphabetical order. You can change any of them afterwards. Each team and judge is notified.`, ok: 'Give slots',
        onOk: () => { open.slice(0, n).forEach((s, i) => { const t = free[i]; s.team = t.id;
            notify(t.members, { ev: e.id, type: 'deadline', title: `Your session with a judge: ${fmt(s.start)} IST`, body: `${e.name} · with ${user(s.judge).name}. The Google Meet link follows in a calendar invite.`, hash: '#/e/' + e.id });
            notify([s.judge], { ev: e.id, type: 'deadline', title: `${t.name} has your slot at ${fmt(s.start)}`, body: e.name, hash: '#/sessions' }); });
          log('Gave booked slots to teams', m.name, plural(n, 'slot'), e.id); commit(`${plural(n, 'slot')} given to teams. Teams and judges were notified.`); } }); },
    setMeet: x => { const s = db.slots.find(y => y.id === x), m = msById(s.ms), t = team(s.team);
      modal({ title: `Google Meet link for ${t.name}`, sub: `${esc(fmt(s.start))}–${timeOnly(s.end)} IST with ${esc(user(s.judge).name)}`, ok: 'Save Meet link',
        body: `<div class="alert warn xs" style="margin-bottom:12px"><span class="ico">!</span><div>Use this only if the system could not create the link. A pasted link has no calendar invite from the system, so people may have to ask to join.</div></div>` + F('Google Meet link', 'meet', { type: 'url', req: true, value: s.meet, ph: 'https://meet.google.com/abc-defg-hij', help: 'Create the meeting in Google Meet or Google Calendar, then paste its link.' }),
        onOk: (v, f) => { if (!/^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}(\?\S*)?$/.test(v.meet)) { fieldError(f, 'meet', 'Paste a Google Meet link like https://meet.google.com/abc-defg-hij'); return false; }
          const changed = !!s.meet; s.meet = v.meet; s.manual = true;
          notify([t.spoc], { ev: m.ev, type: 'deadline', title: `${changed ? 'Meet link changed' : 'Your session with a judge'}: ${fmt(s.start)} IST`, body: `${evt(m.ev).name}. ${purposeOf(m)} Join with Google Meet from your workspace.`, hash: '#/e/' + m.ev });
          notify([s.judge], { ev: m.ev, type: 'deadline', title: `Session: ${t.name} at ${fmt(s.start)}`, body: evt(m.ev).name + (changed ? ' · Meet link changed' : ''), hash: '#/sessions' });
          log(changed ? 'Changed Meet link' : 'Added Meet link', `${t.name} · ${fmt(s.start)}`, '', m.ev); commit(`Meet link saved. ${t.name} and ${user(s.judge).name} were notified.`); } }); },
    genMeets: x => { const m = msById(x), e = evt(m.ev), g = db.google, todo = slotsOf(m.id).filter(s => s.team && s.judge && !s.meet && Date.parse(s.end) > NOW);
      if (!g.connected) return alertBox('No Google account connected', 'Connect a Google account in Account settings first.');
      confirmBox({ title: `Create ${plural(todo.length, 'Meet link')}?`, sub: `In ${esc(g.account)}. Each meeting is set to Trusted access, and the judge and team members get a Google Calendar invite.`, ok: 'Create Meet links',
        onOk: () => { const L = 'abcdefghijkmnopqrstuvwxyz', code = (sd, n) => { let o = ''; for (let i = 0; i < n; i++) { sd = (sd * 9301 + 49297) % 233280; o += L[sd % L.length]; } return o; };
          todo.forEach((s, i) => { const t = team(s.team), sd = Date.now() % 9973 + i * 131;
            s.meet = `https://meet.google.com/${code(sd, 3)}-${code(sd + 7, 4)}-${code(sd + 13, 3)}`; s.manual = false; s.access = 'TRUSTED'; s.invited = t.members.concat(s.judge);
            notify(t.members, { ev: e.id, type: 'deadline', title: `Calendar invite: your session with a judge, ${fmt(s.start)} IST`, body: `${e.name}. ${purposeOf(m)} The Google Meet link is in the invite and on your workspace.`, hash: '#/e/' + e.id });
            notify([s.judge], { ev: e.id, type: 'deadline', title: `Calendar invite: ${t.name} at ${fmt(s.start)}`, body: e.name, hash: '#/sessions' }); });
          log('Created Meet links', m.name, `${plural(todo.length, 'meeting')} · Trusted access · calendar invites sent`, e.id); commit(`${plural(todo.length, 'Meet link')} created. Judges and teams got calendar invites.`); } }); },
    delSlot: x => { const s = db.slots.find(y => y.id === x); withUndo(() => { db.slots = db.slots.filter(y => y !== s); }, 'Slot removed'); },
    setRec: x => { const s = db.slots.find(y => y.id === x), m = msById(s.ms), t = team(s.team);
      modal({ title: `Recording link for ${t.name}`, ok: 'Save recording link', body: F('Recording link', 'rec', { type: 'url', req: true, value: s.recording, ph: 'https://drive.google.com/file/d/…', help: 'For example from Google Drive. Recording in Meet needs a paid Google Workspace plan. Make sure the team and the judge can open it.' }),
        onOk: (v, f) => { if (!/^https:\/\/\S+\.\S+/.test(v.rec)) { fieldError(f, 'rec', 'Paste a full link starting with https://'); return false; } s.recording = v.rec;
          notify([t.spoc, s.judge], { ev: m.ev, type: 'result', title: 'Session recording available', body: `${t.name} · ${fmt(s.start)}`, hash: '#/e/' + m.ev }); log('Added recording link', `${t.name} · ${fmt(s.start)}`, '', m.ev); commit('Recording link saved'); } }); },
    joinMeet: (x, el, ev) => { ev.preventDefault(); toast('Opens Google Meet: ' + x.replace('https://', '') + ' (simulated)'); },
    openRec: (x, el, ev) => { ev.preventDefault(); toast('Opens the recording in Google Drive (simulated)'); },
    saveGpay: x => {
      const [ev, tid] = x.split('|'), e = evt(ev), t = team(tid), po = payout(e, t), f = $('#gpf'); $$('[data-err]', f).forEach(n => n.remove()); $$('.err', f).forEach(n => n.classList.remove('err'));
      const no = $('[name=gpay]', f).value.replace(/[\s-]/g, '').replace(/^\+?91/, ''), holder = $('[name=holder]', f).value.trim();
      let ok = true; if (!/^[6-9]\d{9}$/.test(no)) { fieldError(f, 'gpay', 'Enter the 10-digit mobile number linked to Google Pay.'); ok = false; } if (holder.length < 3) { fieldError(f, 'holder', 'Enter the name on the account.'); ok = false; }
      if (!$('#gpok').checked) { toast('Tick the confirmation to continue.'); ok = false; } if (!ok) return;
      const panEl = $('[name=pan]', f); if (panEl) { const pan = panEl.value.trim().toUpperCase(); if (!/^[A-Z]{5}\d{4}[A-Z]$/.test(pan)) { fieldError(f, 'pan', 'Enter a valid PAN, for example ABCDE1234F.'); return; } po.pan = pan; }
      Object.assign(po, { gpay: no, holder, status: 'Provided', by: me().id, at: stamp() }); UI.open['gp' + t.id] = false;
      notify([e.organiser], { ev: e.id, type: 'system', title: `${t.name} provided their Google Pay number`, body: `${po.award} · ${inr(po.amount)}. Ready to pay.`, hash: '#/e/' + e.id + '/closure' });
      log('Provided Google Pay number', t.name, po.award, e.id); commit('Google Pay number saved. The organiser will pay the prize.');
    },
    markPaid: x => { const [ev, tid] = x.split('|'), e = evt(ev), t = team(tid), po = payout(e, t);
      modal({ title: `Mark the prize for ${t.name} as paid?`, sub: `${po.award} · ${inr(po.amount)} to Google Pay ${esc(po.gpay)} (${esc(po.holder)}).`, ok: 'Mark as paid', body: F('UPI transaction reference', 'ref', { req: true, ph: '12-digit UPI reference' }),
        onOk: (v, f) => { if (!/^\d{12}$/.test(v.ref)) { fieldError(f, 'ref', 'Enter the 12-digit UPI reference.'); return false; } Object.assign(po, { status: 'Paid', ref: v.ref, paidAt: stamp() });
          notify(t.members, { ev: e.id, type: 'result', title: 'Your prize has been paid', body: `${inr(po.amount)} to Google Pay ${maskNo(po.gpay)}. UPI reference ${v.ref}.`, hash: '#/e/' + e.id + '/results' }); log('Paid prize', t.name, inr(po.amount) + ' · UPI ' + v.ref, e.id); commit('Marked as paid. The team was notified.'); } }); },
    remindGpay: x => { const [ev, tid] = x.split('|'), e = evt(ev), t = team(tid), po = payout(e, t); notify([t.spoc], { ev: e.id, type: 'result', title: 'Reminder: provide your Google Pay number', body: `${t.name} · ${po.award} (${inr(po.amount)})`, hash: '#/e/' + e.id + '/results' }); commit('Reminder sent to ' + user(t.spoc).name); },
    startSurvey: x => { const e = evt(x); modal({ title: 'Send a feedback survey?', sub: 'Three ratings and two optional comments. Recipients get a notification and an email via ' + MAIL + '.', ok: 'Send survey',
      body: `<fieldset style="border:0;padding:0;margin:0"><legend class="lbl">Who should answer?</legend><div class="col">${[['participants', 'Participants'], ['judges', 'Judges'], ['faculty', 'Faculty'], ['sponsors', 'Sponsors']].map(([k, l], i) => `<label class="chk"><input type="checkbox" name="roles" value="${k}"${i < 3 ? ' checked' : ''}>${l}</label>`).join('')}</div></fieldset>`,
      onOk: (v, f) => { if (!v.roles.length) { fieldError(f, 'roles', 'Choose at least one group.'); return false; } const s = { id: nid('sv'), ev: e.id, roles: v.roles, at: stamp(), by: me().id, status: 'open' }; db.surveys.push(s);
        const ids = recipients(e.id, v.roles, []).map(u => u.id); notify(ids, { ev: e.id, type: 'system', title: 'Feedback survey: ' + e.name, body: 'The organiser asks for your feedback. It takes about two minutes.', hash: '#/survey/' + s.id });
        log('Sent feedback survey', e.name, plural(ids.length, 'recipient'), e.id); commit(`Survey sent to ${plural(ids.length, 'person', 'people')}`); } }); },
    closeSurvey: x => { const s = db.surveys.find(y => y.id === x); s.status = 'closed'; log('Closed feedback survey', evt(s.ev).name, '', s.ev); commit('Survey closed'); },
    sendSurvey: x => { const f = $('#svf'); $$('[data-err]', f).forEach(n => n.remove()); const r = {}; let ok = true;
      Q.forEach(([k]) => { const c = $(`[name=${k}]:checked`, f); if (!c) { const e = document.createElement('div'); e.className = 'errt'; e.dataset.err = 1; e.textContent = 'Choose a rating.'; $(`[name=${k}]`, f).closest('fieldset').appendChild(e); ok = false; } else r[k] = +c.value; });
      if (!ok) { toast('Answer the three rating questions.'); return; }
      db.responses.push({ survey: x, user: me().id, r, good: $('[name=good]', f).value.trim(), improve: $('[name=improve]', f).value.trim(), at: stamp() }); commit('Thank you. Your feedback was sent.'); },
    cert: x => { const e = evt(x), t = myTeam(e.id, me().id); openCertificate(e, t, me()); }
  });

  window.CMS = { ORG, MAIL, FEAT, canMessage, unreadMsgs, messagesNav, inboxPage, threadPage, announcePage, recipients, liveStages, collegeDialog, collegeCard, collegesPage, orgPresentations, judgeAvailability, teamSlots, slotLine, slotsOf, bookingOf, buildSlots, topicBadge, topicHist,
    requestPayouts, prizeCard, orgPrizes, surveyNav, surveyPage, surveyResults, stageLabel, copyTo,
    forumNav, canForum, forumRoutes: [[/^\/forum$/, () => forumPage()], [/^\/forum\/(?<id>[\w-]+)$/, p => forumThreadPage(p)]],
    routes: [[/^\/messages$/, () => inboxPage()], [/^\/messages\/(?<id>[\w-]+)$/, p => threadPage(p)], [/^\/survey\/(?<id>[\w-]+)$/, p => surveyPage(p)]] };
})();
