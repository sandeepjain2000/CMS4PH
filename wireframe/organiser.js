/* Organiser prototype: events, settings, milestones, teams, Q&A, evaluation, closure. */
(function () {
  const R = [], route = (re, fn) => R.push([re, fn]);
  const DEFREQ = { full_name: true, email: true, college: true, branch: true, batch: true, roll: true, phone: true, linkedin: false, github: false, skills: false, bio: false };
  const live = e => e.status === 'live';
  const eCr = (e, last) => last ? [['Events', '#/'], [e.name, '#/e/' + e.id], [last]] : [['Events', '#/'], [e.name]];
  const sw = (on, attrs, label) => `<button type="button" class="sw${on ? ' on' : ''}" role="switch" aria-checked="${on}" aria-label="${esc(label)}" ${attrs}></button>`;
  const dis = (why) => why ? ` aria-disabled="true" data-why="${esc(why)}" title="${esc(why)}"` : '';
  const closedWhy = e => live(e) ? '' : 'The event is ' + EVS[e.status][1].toLowerCase() + '.';

  function nav(p, cur) {
    let h = navItem('#/dashboard', 'Dashboard', 'dashboard', cur) + navItem('#/', 'Events', 'events', cur) + CMS.messagesNav(cur) + CMS.forumNav(cur) + navItem('#/announcements', 'Announcements', 'announce', cur) + navItem('#/judges', 'Judges', 'judges', cur, vacancies().length) + navItem('#/colleges', 'Colleges', 'colleges', cur, 0, 'house') +
      navItem('#/activity', 'Activity', 'notifications', cur, unread()) + navItem('#/settings', 'Account settings', 'acct', cur);
    const e = p.ev && evt(p.ev);
    if (e) {
      const aw = ticketsOf(e.id).filter(k => k.status === 'Awaiting organiser').length;
      const od = teamsOf(e.id).filter(t => t.status === 'overdue' || t.topicStatus === 'pending').length;
      h += `<div class="lbl">${esc(e.name)}</div>` + navItem('#/e/' + e.id, 'Overview', 'overview', cur) + navItem(`#/e/${e.id}/settings`, 'Settings', 'settings', cur) +
        navItem(`#/e/${e.id}/milestones`, 'Milestones', 'milestones', cur) + navItem(`#/e/${e.id}/teams`, 'Teams', 'teams', cur, od) +
        (qaMs(e.id).length || ticketsOf(e.id).length ? navItem(`#/e/${e.id}/qa`, 'Q&A', 'qa', cur, aw) : '') +
        (CMS.liveStages(e.id).length ? navItem(`#/e/${e.id}/sessions`, 'Sessions', 'present', cur) : '') +
        navItem(`#/e/${e.id}/evaluation`, 'Evaluation', 'evaluation', cur) + navItem(`#/e/${e.id}/closure`, 'Closure', 'closure', cur) +
        (e.status !== 'draft' && AI_ON('aiPost') ? navItem(`#/e/${e.id}/posts`, 'Social posts', 'posts', cur, db.posts.filter(x => x.ev === e.id && x.status === 'Draft').length) : '');
    }
    return h;
  }

  /* ================= Dashboard (all my events at a glance) ================= */
  route(/^\/dashboard$/, () => {
    const evs = db.events.filter(e => e.organiser === me().id), lv = evs.filter(e => ['live', 'participation_closed'].includes(e.status));
    const teams = lv.flatMap(e => teamsOf(e.id)), act = teams.filter(t => t.status === 'active');
    const stageOf = e => nextMs(e.id) || msOf(e.id).find(m => ['open', 'grace'].includes(msState(m))) || msOf(e.id).filter(m => msState(m) === 'completed').pop() || msOf(e.id)[0];
    const subd = lv.reduce((n, e) => { const m = nextMs(e.id); return n + (m ? teamsOf(e.id).filter(t => t.status === 'active' && latest(t, m)).length : 0); }, 0);
    const due = lv.reduce((n, e) => { const m = nextMs(e.id); return n + (m ? teamsOf(e.id).filter(t => t.status === 'active').length : 0); }, 0);
    const pend = teams.filter(t => t.topicStatus === 'pending'), chg = teams.filter(t => t.topicStatus === 'change'), od = teams.filter(t => t.status === 'overdue');
    const qa = lv.flatMap(e => ticketsOf(e.id).filter(k => k.status === 'Awaiting organiser')), gp = act.filter(t => gaps(t).length);
    const noMeet = db.slots.filter(s => s.team && !s.meet && Date.parse(s.end) > NOW && lv.some(e => msById(s.ms).ev === e.id));
    const unc = db.colleges.filter(c => !c.verifiedBy), vac = vacancies().filter(e => e.organiser === me().id);
    const toReview = lv.flatMap(e => msOf(e.id).filter(m => !judgedStage(m) && msState(m) !== 'upcoming').flatMap(m => teamsOf(e.id).filter(t => latest(t, m) && !db.evals.some(v => v.org && v.ms === m.id && v.team === t.id)).map(t => ({ e, m, t }))));
    const att = [
      [pend.length, 'Topics awaiting your approval', pend[0] ? `#/e/${pend[0].ev}/teams` : ''],
      [chg.length, 'Topics marked "needs a change": waiting for the corrected topic', chg[0] ? `#/e/${chg[0].ev}/teams` : ''],
      [toReview.length, 'Submissions in earlier stages without your feedback', toReview[0] ? `#/e/${toReview[0].e.id}/evaluation` : ''],
      [qa.length, 'Q&A tickets awaiting your reply', qa[0] ? `#/e/${qa[0].ev}/qa` : ''],
      [od.length, 'Overdue teams to decide on', od[0] ? `#/e/${od[0].ev}/teams` : ''],
      [gp.length, 'Active teams locked by an incomplete member profile', gp[0] ? `#/e/${gp[0].ev}/teams` : ''],
      [noMeet.length, 'Judge sessions without a Meet link', noMeet[0] ? `#/e/${msById(noMeet[0].ms).ev}/sessions` : ''],
      [vac.reduce((n, e) => n + e.judgesNeeded - judgesOf(e.id).length, 0), 'Open judging places', '#/judges'],
      [unc.length, 'Colleges whose details are not confirmed', '#/colleges'],
      [evs.filter(e => e.status === 'draft').length, 'Draft events not published yet', (evs.find(e => e.status === 'draft') || {}).id ? '#/e/' + evs.find(e => e.status === 'draft').id : '']].filter(a => a[0]);
    const soon = lv.flatMap(e => msOf(e.id).filter(m => m.teamSubmits && Date.parse(m.deadline) > NOW && Date.parse(m.deadline) - NOW < 14 * DAY).map(m => ({ at: m.deadline, h: `<b>${m.seq} · ${esc(m.name)}</b> due<div class="sub">${esc(e.name)} · ${left(m.deadline)}</div>`, x: `#/e/${e.id}` })))
      .concat(db.slots.filter(s => s.team && Date.parse(s.start) > NOW && Date.parse(s.start) - NOW < 14 * DAY && lv.some(e => msById(s.ms).ev === e.id)).map(s => ({ at: s.start, h: `<b>Judge session</b>: ${esc(team(s.team).name)} with ${esc(user(s.judge).name)}<div class="sub">${esc(evt(msById(s.ms).ev).name)}${s.meet ? '' : ' · no Meet link yet'}</div>`, x: `#/e/${msById(s.ms).ev}/sessions` })))
      .sort((a, b) => a.at.localeCompare(b.at)).slice(0, 8);
    const cols = db.colleges.map(c => { const st = lv.flatMap(e => participantsOf(e.id)).filter((id, i, a) => a.indexOf(id) === i).map(user).filter(u => u.profile.college === c.name);
      const ts = teams.filter(t => t.members.some(id => user(id).profile.college === c.name)); return { c, st, ts, inc: st.filter(u => lv.some(e => myTeam(e.id, u.id) && missing(u, e).length)).length }; });
    const bar = (n, d) => `<div class="row xs"><div class="progress grow" style="max-width:120px"><i style="width:${d ? Math.round(n / d * 100) : 0}%"></i></div><span class="tnum">${n} of ${d}</span></div>`;
    return {
      nav: 'dashboard', crumbs: [['Dashboard']],
      html: `<div class="ph"><div><h1>Dashboard</h1><p>Your events at a glance: what is due, what needs you, and how each college is taking part.</p></div><a class="btn o" href="#/">All events</a></div>
      <div class="grid4"><div class="kpi"><div class="v">${lv.length}</div><div class="l">Running events</div></div><div class="kpi"><div class="v">${act.length}</div><div class="l">Active teams of ${teams.length}</div></div>
        <div class="kpi"><div class="v">${subd}<span class="xs muted"> / ${due}</span></div><div class="l">Submitted the open stage</div></div><div class="kpi"><div class="v">${att.reduce((n, a) => n + a[0], 0)}</div><div class="l">Items need you</div></div></div>
      <div class="split mt4"><div>
        <h2 class="h3" style="margin-bottom:8px">Needs your attention</h2>${att.length ? `<div class="tbl"><table class="t"><tbody>${att.map(a => `<tr><td style="width:60px" class="tnum b">${a[0]}</td><td class="xs">${a[1]}</td><td class="right">${a[2] ? `<a class="btn o sm" href="${a[2]}">Open</a>` : ''}</td></tr>`).join('')}</tbody></table></div>` : `<div class="card">${empty({ icon: 'check', title: 'Nothing needs your attention', desc: 'Topics, reviews, Q&A and overdue teams appear here.' })}</div>`}
        <h2 class="h3 mt6" style="margin-bottom:8px">Events</h2><div class="tbl"><div class="tscroll"><table class="t"><thead><tr><th>Event</th><th>Status</th><th>Current milestone</th><th>Submitted</th><th>Judges</th><th><span class="sr-only">Open</span></th></tr></thead><tbody>
          ${evs.filter(e => e.status !== 'disclosed').map(e => { const m = stageOf(e), nm = nextMs(e.id), a = teamsOf(e.id).filter(t => t.status === 'active'); return `<tr><td><a class="lnk" href="#/e/${e.id}">${esc(e.name)}</a><div class="sub">${plural(teamsOf(e.id).length, 'entry', 'entries')}</div></td><td>${evBadge(e.status)}</td><td class="xs">${m ? `M${m.seq} · ${esc(m.name)}<div class="sub">${nm ? 'Due ' + fmt(nm.deadline) + ' · ' + left(nm.deadline) : ['open', 'grace'].includes(msState(m)) ? 'Judges and you until ' + fmt(m.deadline) : msState(m) === 'completed' ? 'Completed' : 'Opens ' + fmt(m.opens)}</div>` : 'No milestones'}</td><td>${nm ? bar(a.filter(t => latest(t, nm)).length, a.length) : '<span class="xs muted">–</span>'}</td><td class="xs">${judgesOf(e.id).length} of ${e.judgesNeeded}</td><td class="right"><a class="btn g sm" href="#/e/${e.id}">Open</a></td></tr>`; }).join('')}
        </tbody></table></div></div>
        <h2 class="h3 mt6" style="margin-bottom:8px">Taking part by college</h2><div class="tbl"><table class="t"><thead><tr><th>College</th><th>Teams</th><th>Students</th><th>Incomplete profiles</th><th>Faculty guides</th></tr></thead><tbody>
          ${cols.map(x => `<tr><td><b>${esc(x.c.name)}</b><div class="sub">${x.c.verifiedBy ? 'Details confirmed' : 'Details not confirmed'} · <a class="ulink xs" href="${esc(x.c.maps)}" target="_blank" rel="noopener noreferrer">Google Maps ↗</a></div></td><td class="tnum">${x.ts.length}</td><td class="tnum">${x.st.length}</td><td>${x.inc ? B('s-warn', String(x.inc)) : '<span class="xs muted">0</span>'}</td><td class="xs">${(x.c.guides || []).map(g => esc(g.name)).join(', ') || '<span class="muted">None</span>'}</td></tr>`).join('')}
        </tbody></table></div></div>
      <div class="col"><div class="card"><h2 class="h3">Next 14 days</h2>${soon.length ? soon.map(s => `<a class="row between mt2" href="${s.x}" style="text-decoration:none;color:inherit"><span class="xs">${s.h}</span><span class="xs muted" style="white-space:nowrap">${fmt(s.at)}</span></a>`).join('') : '<p class="xs muted mt2">No deadlines or sessions in the next two weeks.</p>'}</div>
        <div class="card"><h2 class="h3">Recent activity</h2>${db.audit.filter(a => !a.ev || evs.some(e => e.id === a.ev)).slice(0, 6).map(a => `<div class="xs mt2"><b>${esc(user(a.who).name)}</b> ${esc(a.action.toLowerCase())}: ${esc(a.obj)} <span class="muted">· ${fmt(a.at)}</span></div>`).join('') || '<p class="xs muted mt2">No activity yet.</p>'}<a class="ulink xs mt3" href="#/activity" style="display:inline-block">All activity</a></div></div></div>`
    };
  });

  /* ================= Events list ================= */
  route(/^\/$/, () => ({
    nav: 'events', crumbs: [['Events']],
    html: `<div class="ph"><div><h1>Events</h1><p>Competitions you organise in Westbridge Institute of Technology. PlacementHub hackathon listings link to these events.</p></div><button type="button" class="btn p" data-a="newEvent">${ic('plus')} Create event</button></div>` +
      table('events', {
        noun: 'events', key: r => r.id, name: r => r.name, rows: db.events.slice(), search: r => r.name + ' ' + r.sponsor, ph: 'Search events or sponsors', sort: 'name',
        filters: [{ key: 'status', label: 'Status', options: LIFE.map(s => EVS[s][1]), get: r => EVS[r.status][1] }, { key: 'mode', label: 'Mode', options: ['Team', 'Individual'], get: r => r.mode }],
        cols: [
          { key: 'name', label: 'Event', sort: r => r.name.toLowerCase(), render: r => `<a class="lnk" href="#/e/${r.id}">${esc(r.name)}</a><div class="sub">${r.sponsor ? 'Sponsor: ' + esc(r.sponsor) : 'No sponsor yet'}</div>` },
          { key: 'status', label: 'Status', sort: r => LIFE.indexOf(r.status), render: r => evBadge(r.status) },
          { key: 'mode', label: 'Mode', render: r => r.mode === 'Team' ? `Team, ${r.teamMin} to ${r.teamMax}` : 'Individual' },
          { key: 'entries', label: 'Entries', sort: r => teamsOf(r.id).length, render: r => `<span class="tnum">${teamsOf(r.id).length}</span> <span class="sub">/ ${Number(r.capacity).toLocaleString('en-IN')}</span>` },
          { key: 'next', label: 'Next deadline', sort: r => { const m = nextMs(r.id); return m ? m.deadline : 'z'; }, render: r => { const m = nextMs(r.id); return m ? `M${m.seq} · ${fmt(m.deadline)}<div class="sub">${left(m.deadline)}</div>` : '<span class="xs muted">None</span>'; } },
          { key: 'dates', label: 'Dates', sort: r => r.start || 'z', render: r => `<span class="xs">${r.start ? fmtD(r.start) + ' to ' + fmtD(r.end) : 'Not set'}</span>` },
          { key: 'act', label: '', render: r => `<div class="acts">${r.status === 'draft' ? `<button type="button" class="btn p sm" data-a="publish" data-x="${r.id}"${dis(publishWhy(r))}>Publish</button>` : ''}<a class="btn o sm" href="#/e/${r.id}">Open</a><button type="button" class="btn g sm" data-a="cloneEvent" data-x="${r.id}">Clone</button></div>` }]
      })
  }));

  // Sponsor: a company name from the employer directory; companies with a sponsor account get the event linked to that account
  const DIRECTORY = ['Northwind Capital', 'Verdant Energy', 'Metro Labs', 'PlacementHub'];
  const sponsorAccounts = org => db.users.filter(u => u.role === 'sponsor' && u.org === org && u.status !== 'disabled');
  const sponsorOptions = cur => [['', 'No sponsor yet']].concat([...new Set(DIRECTORY.concat(db.users.filter(u => u.role === 'sponsor').map(u => u.org)).concat(cur ? [cur] : []))].sort()
    .map(o => { const a = sponsorAccounts(o); return [o, o + (a.length ? ' · sponsor account: ' + a.map(u => u.name).join(', ') : ' · no sponsor account yet')]; }));
  function linkSponsor(e) {
    db.users.filter(u => u.role === 'sponsor').forEach(u => { const has = (u.events || []).includes(e.id), want = !!e.sponsor && u.org === e.sponsor && u.status !== 'disabled';
      if (want && !has) { u.events = (u.events || []).concat(e.id); if (e.status !== 'draft') notify([u.id], { ev: e.id, type: 'system', title: `You are the sponsor of ${e.name}`, body: 'You can follow its progress, teams and results.', hash: '#/e/' + e.id }); }
      if (!want && has) u.events = u.events.filter(x => x !== e.id); });
    return sponsorAccounts(e.sponsor || '');
  }
  function eventForm(e) {
    e = e || { mode: 'Team', capacity: 100, teamMin: 2, teamMax: 4, faculty: [] };
    return F('Event name', 'name', { req: true, value: e.name, ph: 'e.g. Fintech Ideathon 2027' }) +
      `<div class="grid2">${F('Participation mode', 'mode', { type: 'select', options: ['Team', 'Individual'], value: e.mode, dis: e.id && teamsOf(e.id).length > 0, help: e.id && teamsOf(e.id).length ? 'Locked because the event already has entries.' : 'Individual entries are single-member teams with the entrant as SPOC.' })}${F('Capacity (entries)', 'capacity', { type: 'number', value: e.capacity, req: true, attrs: 'min="1"' })}</div>
      <div class="grid2" data-teamsize>${F('Minimum team size', 'teamMin', { type: 'number', value: e.teamMin, attrs: 'min="1"' })}${F('Maximum team size', 'teamMax', { type: 'number', value: e.teamMax, attrs: 'min="1"' })}</div>
      ${F('Judges needed', 'judgesNeeded', { type: 'number', value: e.judgesNeeded || 1, attrs: 'min="1" max="20"', help: 'Usually one judge is enough. Open places are shown to judges as vacancies they can pick.' })}
      <div class="grid2">${F('Start date', 'start', { type: 'date', req: true, value: e.start })}${F('End date', 'end', { type: 'date', req: true, value: e.end })}</div>
      ${F('Sponsor', 'sponsor', { type: 'select', options: sponsorOptions(e.sponsor), value: e.sponsor, help: 'Companies from the PlacementHub employer directory. Only a company with a sponsor account sees the event (after you publish it). The SuperAdmin creates sponsor accounts.' })}
      ${!e.id ? `<label class="chk" style="margin-bottom:14px"><input type="checkbox" name="selfReg" checked> Students can register themselves for this event</label><div class="help" style="margin:-10px 0 14px">If you turn this off, students only join from the college list you import on the Teams page. You can change it in the event settings.</div>` : ''}
      <fieldset style="border:0;padding:0;margin:0 0 14px"><legend class="lbl">Faculty (one or more)</legend><div class="row wrap g4">${db.users.filter(u => u.role === 'faculty').map(u => `<label class="chk"><input type="checkbox" name="faculty" value="${u.id}"${(e.faculty || []).includes(u.id) ? ' checked' : ''}>${esc(u.name)}</label>`).join('')}</div></fieldset>`;
  }
  function checkEvent(v, f, self) {
    let ok = true; const bad = (n, m) => { fieldError(f, n, m); ok = false; };
    if (!v.name) bad('name', 'Enter an event name.');
    else if (db.events.some(x => x !== self && x.name.toLowerCase() === v.name.toLowerCase())) bad('name', 'An event with this name already exists.');
    if (!v.start) bad('start', 'Pick a start date.');
    if (!v.end) bad('end', 'Pick an end date.'); else if (v.start && v.end < v.start) bad('end', 'The end date must be on or after the start date.');
    if (!(+v.capacity >= 1)) bad('capacity', 'Enter a number of 1 or more.');
    if ((v.mode || (self && self.mode)) === 'Team' && !(+v.teamMin >= 1 && +v.teamMax >= +v.teamMin)) bad('teamMax', 'The maximum must be at least the minimum.');
    return ok;
  }
  const bindMode = f => { const s = $('[name=mode]', f), box = $('[data-teamsize]', f); const sync = () => $$('input', box).forEach(i => i.disabled = s.value === 'Individual'); s.addEventListener('change', sync); sync(); };

  /* ================= Overview ================= */
  route(/^\/e\/(?<ev>e\d+)$/, p => {
    const e = evt(p.ev); if (!e) return null;
    if (e.status === 'draft') return draftView(e);
    const teams = teamsOf(e.id), act = teams.filter(t => t.status === 'active'), m = nextMs(e.id);
    const notSub = m ? act.filter(t => !latest(t, m)) : [];
    const aw = ticketsOf(e.id).filter(k => k.status === 'Awaiting organiser');
    const od = teams.filter(t => t.status === 'overdue'), reqs = teams.filter(t => t.topicStatus === 'pending'), gp = act.filter(t => gaps(t).length), inv = judgesOf(e.id).filter(u => u.status === 'invited');
    const alert = m && Date.parse(m.deadline) - NOW < 7 * DAY ? `<div class="alert warn mb4" style="margin-bottom:16px"><span class="ico">${ic('clock')}</span><div class="grow"><b>Milestone ${m.seq} deadline: ${left(m.deadline)}.</b> ${esc(m.name)} · ${fmt(m.deadline)} IST. Grace period ends ${fmt(new Date(Date.parse(m.deadline) + DAY).toISOString())}. ${notSub.length} of ${act.length} active teams have not submitted.${db.reminded[m.id] ? ' Last reminder sent ' + fmt(db.reminded[m.id]) + '.' : ''}</div>${notSub.length && live(e) ? `<button type="button" class="btn o sm" data-a="remind" data-x="${m.id}">Remind ${plural(notSub.length, 'team')}</button>` : ''}</div>` : '';
    const att = [];
    if (od.length) att.push([B('s-red', 'Overdue'), `${od.map(t => esc(t.name)).join(' and ')} missed a deadline and the 1 day grace period.`, `<a class="btn o sm" href="#/e/${e.id}/teams">Decide</a>`]);
    reqs.forEach(t => att.push([B('s-warn', 'Topic'), `${esc(t.name)}'s topic is awaiting your approval: "${esc(t.topic || 'No topic yet')}".`, `<a class="btn o sm" href="#/e/${e.id}/team/${t.id}">Review</a>`]));
    teams.filter(t => t.topicStatus === 'change').forEach(t => att.push([B('s-red', 'Topic'), `${esc(t.name)} was asked to change its topic. Enter the corrected topic when the team sends it.`, `<a class="btn o sm" href="#/e/${e.id}/team/${t.id}">Open</a>`]));
    if (aw.length) att.push([B('s-warn', 'Q&A'), `${aw.map(k => k.id).join(', ')} ${aw.length === 1 ? 'is' : 'are'} awaiting your reply.`, `<a class="btn o sm" href="#/e/${e.id}/qa">Open Q&amp;A</a>`]);
    if (gp.length) att.push([B('s-pend', 'Profiles'), `${plural(gp.length, 'active team')} ${gp.length === 1 ? 'has' : 'have'} a member with an incomplete profile, so ${gp.length === 1 ? 'its' : 'their'} submissions are locked.`, `<a class="btn o sm" href="#/e/${e.id}/teams">View teams</a>`]);
    inv.forEach(u => att.push([B('s-pend', 'Judge'), `${esc(u.name)} has not signed in yet. The admin can resend the link.`, '']));
    const stepper = `<div class="stepper">${msOf(e.id).map(x => { const s = msState(x); return `<div class="step ${s === 'completed' ? 'done' : s === 'open' || s === 'grace' ? 'cur' : ''}"><div class="bar"></div><div class="n">${x.seq} · ${esc(x.name)}</div><div class="d">${s === 'upcoming' ? 'Opens ' + fmt(x.opens) : s === 'completed' ? 'Completed' : 'Due ' + fmt(x.deadline)}${x.qa ? ' · Q&A on' : ''}${x.gonogo ? ' · Go/No-Go' : ''}</div></div>`; }).join('')}</div>`;
    const recent = db.audit.filter(a => a.ev === e.id).slice(0, 5);
    const subCount = m ? act.filter(t => latest(t, m)).length : 0;
    return {
      nav: 'overview', crumbs: eCr(e),
      html: `<div class="ph"><div><div class="row wrap"><h1>${esc(e.name)}</h1>${evBadge(e.status)}</div><p>${e.mode === 'Team' ? `Team event, ${e.teamMin} to ${e.teamMax} members` : 'Individual entry'} · ${e.sponsor ? 'Sponsor ' + esc(e.sponsor) + ' · ' : ''}Faculty: ${e.faculty.map(f => esc(user(f).name)).join(', ') || 'none'} · Completion by ${esc(e.completion)}</p></div><a class="btn o" href="#/e/${e.id}/closure">Closure</a></div>
        ${alert}
        <div class="grid4"><div class="kpi"><div class="v">${act.length}</div><div class="l">Active of ${plural(teams.length, 'entry', 'entries')}</div></div><div class="kpi"><div class="v">${subCount}</div><div class="l">${m ? 'Submitted milestone ' + m.seq : 'No milestone open'}</div></div><div class="kpi"><div class="v">${aw.length}</div><div class="l">Q&amp;A tickets awaiting you</div></div><div class="kpi"><div class="v">${od.length}</div><div class="l">Overdue teams to decide</div></div></div>
        <div class="split mt4"><div><h2 class="h3" style="margin-bottom:8px">Milestones</h2>${stepper}
          <h2 class="h3 mt6" style="margin-bottom:8px">Needs attention</h2>${att.length ? `<div class="tbl"><table class="t"><tbody>${att.map(a => `<tr><td style="width:90px">${a[0]}</td><td>${a[1]}</td><td class="right">${a[2]}</td></tr>`).join('')}</tbody></table></div>` : `<div class="card">${empty({ icon: 'check', title: 'Nothing needs your attention', desc: 'Topics to approve, overdue teams and Q&A replies appear here.' })}</div>`}</div>
          <div class="col">${venueCard(e, { edit: true })}<div class="card"><div class="h3">Judges</div><div class="xs mt1">${judgesOf(e.id).length} of ${e.judgesNeeded} assigned${judgesOf(e.id).length < e.judgesNeeded ? ` · ${B('s-warn', (e.judgesNeeded - judgesOf(e.id).length) + ' open')}` : ''}</div><a class="btn o sm mt2" href="#/judges">Manage judges</a></div><div class="card"><div class="h3">Closure stage</div><div class="xs muted mt1">Stage ${LIFE.indexOf(e.status) + 1} of 5 · ${EVS[e.status][1]}</div><div class="progress mt2"><i style="width:${(LIFE.indexOf(e.status) + 1) * 20}%"></i></div><a class="btn o sm mt3" href="#/e/${e.id}/closure">Go to closure</a></div>
            <div class="card"><div class="h3">Recent activity</div>${recent.length ? recent.map(a => `<div class="xs mt2"><b>${esc(user(a.who).name)}</b> ${esc(a.action.toLowerCase())}: ${esc(a.obj)} <span class="muted">· ${fmt(a.at)}</span></div>`).join('') : '<div class="xs muted mt2">No activity yet.</div>'}</div></div></div>`
    };
  });
  const publishWhy = e => !(e.start && e.end) ? 'Set the start and end dates in the event settings first.' : !msOf(e.id).length ? 'Add at least one milestone first.' : '';
  const draftBanner = e => e.status !== 'draft' ? '' : `<div class="banner info"><div class="row between wrap" style="width:100%"><span><b>Draft.</b> Participants${e.sponsor ? ', the sponsor' : ''} and judges cannot see this event until you publish it.</span><button type="button" class="btn p sm" data-a="publish" data-x="${e.id}"${dis(publishWhy(e))}>Publish event</button></div></div>`;
  function draftView(e) {
    const ms = msOf(e.id), dates = !!(e.start && e.end);
    const rows = [[true, 'Basic details', 'Name, mode, team size, capacity', `<a class="btn g sm" href="#/e/${e.id}/settings">Edit</a>`],
      [true, 'Profile attributes', `${reqAttrs(e).length} mandatory, ${db.attrs.length - reqAttrs(e).length} optional`, `<a class="btn g sm" href="#/e/${e.id}/settings">Edit</a>`],
      [dates, 'Dates', dates ? fmtD(e.start) + ' to ' + fmtD(e.end) : 'Start and end dates are required', `<a class="btn ${dates ? 'g' : 'o'} sm" href="#/e/${e.id}/settings">${dates ? 'Edit' : 'Set dates'}</a>`],
      [ms.length > 0, 'Milestones', ms.length ? `${plural(ms.length, 'milestone')} · first and last set automatically by sequence` : 'Add at least one milestone. Choose Q&A on or off for each.', `<a class="btn ${ms.length ? 'g' : 'o'} sm" href="#/e/${e.id}/milestones">${ms.length ? 'Edit' : 'Add milestone'}</a>`],
      [e.selfReg || participantsOf(e.id).length > 0, 'How students join', e.selfReg ? 'Students can register themselves' + (participantsOf(e.id).length ? ` · ${plural(participantsOf(e.id).length, 'student')} imported` : '') : participantsOf(e.id).length ? plural(participantsOf(e.id).length, 'student') + ' imported from the college list' : 'Self-registration is off and no students are imported, so no student will see the event.', `<a class="btn ${e.selfReg || participantsOf(e.id).length ? 'g' : 'o'} sm" href="#/e/${e.id}/settings">${e.selfReg ? 'Change' : 'Turn on self-registration'}</a>${e.selfReg ? '' : ` <a class="btn g sm" href="#/e/${e.id}/import">Import students</a>`}`],
      [judgesOf(e.id).length > 0, 'Judges (recommended)', judgesOf(e.id).length ? judgesOf(e.id).map(u => u.name).join(', ') : 'The platform admin creates judge accounts and assigns them to events.', '']];
    const done = rows.filter(r => r[0]).length, ready = !publishWhy(e);
    return {
      nav: 'overview', crumbs: eCr(e),
      html: `<div class="ph"><div><div class="row"><h1>${esc(e.name)}</h1>${evBadge('draft')}</div><p>Finish these steps to publish. Changes are saved as you go.</p></div><button type="button" class="btn p" data-a="publish" data-x="${e.id}"${dis(ready ? '' : 'Set the dates and add at least one milestone first.')}>Publish event</button></div>
        <div class="row xs"><div class="progress grow" style="max-width:320px"><i style="width:${Math.round(done / rows.length * 100)}%"></i></div><span>${done} of ${rows.length} done</span></div>
        <div class="tbl mt3"><table class="t"><tbody>${rows.map(r => `<tr><td style="width:36px">${r[0] ? B('s-ok', 'Done') : B('s-pend', 'To do')}</td><td><b>${r[1]}</b><div class="sub">${esc(r[2])}</div></td><td class="right">${r[3]}</td></tr>`).join('')}</tbody></table></div>`
    };
  }

  /* ================= Settings ================= */
  route(/^\/e\/(?<ev>e\d+)\/settings$/, p => {
    const e = evt(p.ev); if (!e) return null;
    const blocked = teamsOf(e.id).filter(t => t.status === 'active' && gaps(t).length).length;
    return {
      nav: 'settings', crumbs: eCr(e, 'Settings'), banner: draftBanner(e),
      html: `<div class="ph"><div><h1>Event settings</h1><p>Changes apply immediately. Settings that would break existing entries are locked once teams exist.</p></div></div>
      <div class="settings-grid col g4">
      <section class="card"><h2 class="h2">General</h2><form id="genForm" class="mt3" novalidate>${eventForm(e)}
        ${F('Completion authority', 'completion', { type: 'select', options: ['Participant / team', 'Organiser / sponsor', 'PlacementHub'], value: e.completion, help: 'Who declares the event complete. Closure always closes participants first, then judges and organiser (D09).' })}
        ${F('Description', 'desc', { type: 'textarea', value: e.desc, opt: true })}
        <div class="row" style="justify-content:flex-end"><button type="button" class="btn p" data-a="saveGeneral" data-x="${e.id}">Save changes</button></div></form></section>
      <section class="card"><h2 class="h2">Profile attributes</h2><p class="xs muted mt1">Every member must complete all mandatory attributes before the team can submit (D07). Right now ${plural(blocked, 'active team')} ${blocked === 1 ? 'is' : 'are'} blocked by an incomplete profile.</p>
        <div class="tbl mt3"><table class="t"><thead><tr><th>Attribute</th><th>Profile section</th><th>Mandatory</th><th>Members missing it</th></tr></thead><tbody>
        ${db.attrs.map(a => { const on = !!e.attrReq[a.key]; const miss = participantsOf(e.id).filter(id => !filled(user(id).profile, a.key)).length; return `<tr><td>${esc(a.label)}</td><td class="xs">${esc(a.group)}${a.list ? ' <span class="muted">(at least one entry)</span>' : ''}</td><td><span class="row">${sw(on, `data-a="attrReq" data-x="${e.id}|${a.key}"${a.lock ? ' disabled' : ''}`, a.label + ' mandatory')}<span class="xs muted">${a.lock ? 'Always' : on ? 'Mandatory' : 'Optional'}</span></span></td><td class="xs tnum">${miss}</td></tr>`; }).join('')}
        </tbody></table></div></section>
      <section class="card"><h2 class="h2">Uploads</h2><p class="xs muted mt1">Files are stored on AWS S3 (D08). Teams can upload any file format: documents, spreadsheets, PDF, PowerPoint and more. These limits are shown and enforced in the upload screen. Each team can submit up to ${e.maxVersions} versions per stage; the latest version is the one judged.</p>
        <form id="limForm" class="grid3 mt3" novalidate>${F('Max file size (MB)', 'fileMB', { type: 'number', value: e.limits.fileMB, attrs: 'min="1" max="5120"' })}${F('Files per submission', 'files', { type: 'number', value: e.limits.files, attrs: 'min="1" max="50"' })}${F('Links per submission', 'links', { type: 'number', value: e.limits.links, attrs: 'min="0" max="50"' })}</form>
        <div class="row" style="justify-content:flex-end"><button type="button" class="btn o" data-a="saveLimits" data-x="${e.id}">Save upload limits</button></div></section>
      <section class="card"><h2 class="h2">Prizes</h2><p class="xs muted mt1">When prizes are on, winning teams are asked for a Google Pay number after you disclose results. Nobody else is asked.</p>
        <div class="row mt3">${sw(e.prizes.enabled, `data-a="prizeToggle" data-x="${e.id}"`, 'Give prizes')}<span class="xs">${e.prizes.enabled ? 'Prizes on' : 'No prizes'}</span></div>
        ${e.prizes.enabled ? `<form id="przForm" class="grid3 mt3" novalidate>${['Winner', 'Runner-up', 'Finalist'].map(k => F(k + ' (INR)', 'p_' + k, { type: 'number', value: e.prizes.amounts[k] || 0, attrs: 'min="0" step="500"' })).join('')}</form><div class="row" style="justify-content:flex-end"><button type="button" class="btn o" data-a="savePrizes" data-x="${e.id}">Save prize amounts</button></div>` : ''}</section>
      <section class="card"><div class="row between wrap"><div><h2 class="h2">Rules for participants</h2><p class="xs muted mt1">Shown to participants on the event's Rules &amp; help page, with the help text and your contact details.</p></div><button type="button" class="btn o sm" data-a="addRule" data-x="${e.id}">${ic('plus')} Add rule</button></div>
        ${e.rules.length ? `<div class="tbl mt3"><table class="t"><tbody>${e.rules.map((r, i) => `<tr><td class="mono xs" style="width:28px">${i + 1}</td><td><b>${esc(r.title)}</b><div class="sub" style="white-space:pre-wrap">${esc(r.text)}</div></td><td><div class="acts">${i ? `<button type="button" class="btn ic" data-a="moveRule" data-x="${e.id}|${i}|-1" aria-label="Move rule ${i + 1} up">↑</button>` : ''}<button type="button" class="btn g sm" data-a="editRule" data-x="${e.id}|${r.id}">Edit</button><button type="button" class="btn g sm" data-a="delRule" data-x="${e.id}|${r.id}">Remove</button></div></td></tr>`).join('')}</tbody></table></div>` : `<div class="tbl mt3">${empty({ icon: 'book', title: 'No rules yet', desc: 'Add the rules participants must follow: eligibility, originality, deadlines, use of AI and so on.' })}</div>`}
        <h3 class="h3 mt4">Contact for participants</h3><form id="ctForm" class="grid2 mt2" novalidate>${F('Name', 'cname', { value: e.contact.name || user(e.organiser).name })}${F('Email', 'cemail', { type: 'email', value: e.contact.email || user(e.organiser).email })}${F('Phone', 'cphone', { type: 'tel', opt: true, value: e.contact.phone, attrs: 'inputmode="numeric" maxlength="10"' })}${F('When to contact', 'chours', { opt: true, value: e.contact.hours, ph: 'e.g. Mon to Fri, 10:00 to 17:00 IST' })}</form>
        <div class="row" style="justify-content:flex-end"><button type="button" class="btn o" data-a="saveContact" data-x="${e.id}">Save contact</button></div></section>
      <section class="card"><h2 class="h2">Registration</h2><p class="xs muted mt1">Students can always be added from a college list (Import from CSV on the Teams page). You can also let students register themselves for this event.</p>
        <div class="row mt3">${sw(e.selfReg, `data-a="selfRegToggle" data-x="${e.id}"`, 'Students can register themselves')}<span class="xs">${e.selfReg ? 'Students can register themselves' : 'Only students from the college list'}</span></div>
        ${e.mode === 'Team' ? `<p class="xs mt2">A student who registers creates a team or joins one with the team code the team lead shares. The team name cannot be changed later. You approve each team's topic.</p>` : ''}</section>
      ${e.mode === 'Team' ? `<section class="card"><h2 class="h2">Team names and topics</h2><p class="xs mt1">Team names never change. You approve each topic. If a topic needs a change (for example it is outside the scope of the event), mark it on the team's page with the reason. The team is emailed, sends you the corrected topic by email or Messages, and you enter it.</p></section>` : ''}
      </div>`,
      after: () => { const f = $('#genForm'); if (f) bindMode(f); }
    };
  });

  /* ================= Milestones ================= */
  route(/^\/e\/(?<ev>e\d+)\/milestones$/, p => {
    const e = evt(p.ev); if (!e) return null;
    const ms = msOf(e.id), closed = LIFE.indexOf(e.status) > 1;
    const rows = ms.map(m => {
      const used = db.submissions.some(s => s.ms === m.id) || db.tickets.some(k => k.ms === m.id) || db.evals.some(v => v.ms === m.id);
      return `<tr><td class="mono">${m.seq}</td><td><b>${esc(m.name)}</b>${m.instructions ? `<div class="sub" style="max-width:320px">${esc(m.instructions)}</div>` : ''}</td>
        <td><span class="row wrap g2">${isFirst(m) ? '<span class="tag">First</span>' : ''}${isLast(m) ? '<span class="tag">Last</span>' : ''}${m.gonogo ? '<span class="tag">Go / No-Go</span>' : ''}</span></td>
        <td class="xs">${fmt(m.opens)} to<br><b>${fmt(m.deadline)}</b><div class="sub">${m.teamSubmits ? 'Grace to ' + fmt(new Date(Date.parse(m.deadline) + DAY).toISOString()) : 'Judges and organiser only'}</div></td>
        <td><span class="row">${sw(m.qa, `data-a="toggleQa" data-x="${m.id}"${closed ? ' disabled' : ''}`, 'Questions and answers for milestone ' + m.seq)}<span class="xs">${m.qa ? 'On' : 'Off'}</span></span></td>
        <td class="xs">${m.teamSubmits ? 'Team Leader (SPOC)' : 'No team uploads'}<div class="sub">${judgedStage(m) ? 'Reviewed by judges' + (m.presentation === 'live' ? ' in sessions' : '') + '; you decide the result' : 'Reviewed by you (organiser)'}</div></td><td class="xs">${esc(m.accepts.join(', '))}</td><td>${msBadge(m)}</td>
        <td><div class="acts"><button type="button" class="btn o sm" data-a="editMs" data-x="${m.id}"${dis(closed ? 'The event is closed.' : '')}>Edit</button><button type="button" class="btn g sm" data-a="delMs" data-x="${m.id}"${dis(used ? 'This milestone already has submissions, tickets or evaluations.' : closed ? 'The event is closed.' : '')}>Delete</button></div></td></tr>`;
    }).join('');
    return {
      nav: 'milestones', crumbs: eCr(e, 'Milestones'), banner: draftBanner(e),
      html: `<div class="ph"><div><h1>Milestones</h1><p>Milestones run in sequence. The first and last milestones follow the sequence. Milestone N+1 cannot be completed before milestone N. You review the earlier milestones; judges take part only in the last one.</p></div><button type="button" class="btn p" data-a="newMs" data-x="${e.id}"${dis(closed ? 'The event is closed.' : '')}>${ic('plus')} Add milestone</button></div>
      ${ms.length ? `<div class="tbl"><div class="tscroll"><table class="t"><thead><tr><th>Seq</th><th>Milestone</th><th>Flags</th><th>Window (IST)</th><th>Q&amp;A</th><th>Uploads and review</th><th>Accepts</th><th>Status</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>${rows}</tbody></table></div></div><div class="tfoot"><span>Showing ${plural(ms.length, 'milestone')}</span></div>`
        : `<div class="tbl">${empty({ icon: 'plus', title: 'No milestones yet', desc: 'Add the first milestone. Each one has a deadline, a Q&A on/off setting and the deliverables it accepts.', cta: `<button type="button" class="btn p sm" data-a="newMs" data-x="${e.id}">Add milestone</button>` })}</div>`}
      <div class="alert info mt3 xs"><span class="ico">${ic('info')}</span><div><b>Rules for every milestone.</b> Q&amp;A is set per milestone: when it is off there are no questions and answers for that milestone. A missed deadline gives a 1 day grace period, then the team is Overdue and you decide whether to close its participation (D06). A No-Go on an elimination milestone removes the team from later milestones.</div></div>
      ${(() => { const rl = db.evals.some(v => v.status === 'submitted' && msById(v.ms) && msById(v.ms).ev === e.id); return `<div class="card mt4"><div class="row between wrap"><div><h2 class="h3">Rubric</h2><p class="xs muted mt1">One rubric per event, for the judges. Judges take part only in the last milestone${ms.length ? ` (${esc(ms[ms.length - 1].name)})` : ''} and score each criterion from 0 to 10. Participants see it on that milestone's page. Earlier milestones are reviewed by you without a rubric. No sponsor approval is needed.</p></div><button type="button" class="btn o sm" data-a="addCrit" data-x="${e.id}"${dis(rl ? 'Judges have already submitted scores with this rubric.' : closed ? 'The event is closed.' : e.rubric.length >= 8 ? 'Up to 8 criteria.' : '')}>${ic('plus')} Add criterion</button></div>
        <div class="tbl mt3"><table class="t"><thead><tr><th>Criterion</th><th>What judges look for</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>${e.rubric.map((c, i) => `<tr><td><b>${esc(c[1])}</b></td><td class="xs">${esc(c[2] || '')}</td><td><div class="acts"><button type="button" class="btn g sm" data-a="editCrit" data-x="${e.id}|${i}"${dis(rl ? 'Judges have already submitted scores with this rubric.' : closed ? 'The event is closed.' : '')}>Edit</button><button type="button" class="btn g sm" data-a="delCrit" data-x="${e.id}|${i}"${dis(rl ? 'Judges have already submitted scores with this rubric.' : e.rubric.length <= 1 ? 'Keep at least one criterion.' : closed ? 'The event is closed.' : '')}>Remove</button></div></td></tr>`).join('')}</tbody></table></div>
        ${rl ? '<p class="note mt2">Locked because judges have submitted scores. Changing it now would make scores inconsistent.</p>' : ''}</div>`; })()}`
    };
  });
  function ruleDialog(e, r) {
    modal({ title: r ? 'Edit rule' : 'Add rule', ok: r ? 'Save rule' : 'Add rule', wide: true,
      body: F('Title', 'title', { req: true, value: r && r.title, ph: 'e.g. Use of AI tools', attrs: 'maxlength="80"' }) + F('Rule', 'text', { type: 'textarea', req: true, rows: 4, value: r && r.text, attrs: 'maxlength="1500"' }),
      onOk: (v, f) => { let ok = true; if (!v.title) { fieldError(f, 'title', 'Give the rule a title.'); ok = false; } if (!v.text) { fieldError(f, 'text', 'Write the rule.'); ok = false; } if (!ok) return false;
        if (r) Object.assign(r, { title: v.title, text: v.text }); else e.rules.push({ id: nid('r'), title: v.title, text: v.text });
        log(r ? 'Edited rule' : 'Added rule', v.title, '', e.id); commit(r ? 'Rule saved' : 'Rule added. Participants see it on Rules & help.'); } });
  }
  function critDialog(e, i) {
    const c = i == null ? null : e.rubric[i];
    modal({ title: c ? 'Edit criterion' : 'Add criterion', ok: c ? 'Save criterion' : 'Add criterion',
      body: F('Criterion', 'label', { req: true, value: c && c[1], ph: 'e.g. Impact on the environment', attrs: 'maxlength="60"' }) + F('What judges look for', 'desc', { type: 'textarea', rows: 2, opt: true, value: c && c[2], help: 'Shown to judges and participants.' }),
      onOk: (v, f) => { if (!v.label) { fieldError(f, 'label', 'Name the criterion.'); return false; } if (e.rubric.some((x, k) => k !== i && x[1].toLowerCase() === v.label.toLowerCase())) { fieldError(f, 'label', 'This criterion is already in the rubric.'); return false; }
        if (c) { c[1] = v.label; c[2] = v.desc; } else e.rubric.push([nid('c'), v.label, v.desc]);
        log(c ? 'Edited rubric criterion' : 'Added rubric criterion', v.label, '', e.id); commit(c ? 'Criterion saved' : 'Criterion added'); } });
  }
  function msForm(m, e) {
    m = m || { teamSubmits: true, qa: false, gonogo: false, accepts: ['Files', 'Links', 'Text'] };
    const started = m.id && msState(m) !== 'upcoming';
    return F('Name', 'name', { req: true, value: m.name, ph: 'e.g. Prototype demo' }) +
      `<div class="grid2">${F('Opens (IST)', 'opens', { type: 'datetime-local', req: true, value: toInput(m.opens), ro: started, help: started ? 'Locked because the milestone has opened.' : '' })}${F('Deadline (IST)', 'deadline', { type: 'datetime-local', req: true, value: toInput(m.deadline), help: 'A 1 day grace period follows the deadline.' })}</div>
      <div class="col" style="margin-bottom:14px"><label class="chk"><input type="checkbox" name="teamSubmits"${m.teamSubmits ? ' checked' : ''}> Teams submit for this milestone</label>
      <label class="chk"><input type="checkbox" name="qa"${m.qa ? ' checked' : ''}> Questions and answers (organiser can open Q&amp;A tickets)</label>
      <label class="chk"><input type="checkbox" name="gonogo"${m.gonogo ? ' checked' : ''}> Go / No-Go elimination</label></div>
      ${F('Sessions with judges', 'presentation', { type: 'select', value: m.presentation || 'none', options: [['none', 'None (submission only)'], ['live', 'Live on Google Meet (judges book time slots)'], ['recorded', 'Recorded video link']], help: 'Usually the final milestone, but any milestone can have sessions. Judges book slots, you give each slot to a team, and the slot\'s judge scores that team for this milestone. A session can be a presentation, a discussion or anything the event needs.' })}
      <fieldset style="border:0;padding:0;margin:0 0 14px"><legend class="lbl">Accepts</legend><div class="row wrap g4">${['Files', 'Links', 'Text'].map(a => `<label class="chk"><input type="checkbox" name="accepts" value="${a}"${m.accepts.includes(a) ? ' checked' : ''}>${a === 'Files' ? 'Files (any format, multiple)' : a === 'Links' ? 'Links (multiple)' : 'Text response'}</label>`).join('')}</div><div class="help">When files are accepted, participants can always add links too: instead of a file that is too large or in the wrong format, or for extra material such as interviews or surveys.</div></fieldset>
      ${F('What to upload (optional)', 'uploadNames', { opt: true, value: (m.uploadNames || []).join(', '), ph: 'e.g. Pitch deck, Financial model', help: 'Name the items you expect, separated by commas. Teams label each file with one of these names. The milestone is still the deliverable.' })}
      ${F('Instructions for teams', 'instructions', { type: 'textarea', value: m.instructions, opt: true })}`;
  }
  function checkMs(v, f, e, m) {
    let ok = true; const bad = (n, x) => { fieldError(f, n, x); ok = false; };
    // stages run in sequence: a stage cannot open before the previous stage's deadline, nor end after the next stage opens
    const list = msOf(e.id).filter(x => !m || x.id !== m.id), seq = m ? m.seq : list.length + 1;
    const prev = list.filter(x => x.seq < seq).pop(), next = list.find(x => x.seq > seq);
    const op = v.opens && Date.parse(fromInput(v.opens)), dl = v.deadline && Date.parse(fromInput(v.deadline));
    if (op && prev && op < Date.parse(prev.deadline)) bad('opens', `Milestone ${prev.seq} (${prev.name}) is due ${fmt(prev.deadline)}. This milestone must open at or after that deadline.`);
    if (dl && prev && dl <= Date.parse(prev.deadline)) bad('deadline', `The deadline must be after milestone ${prev.seq}'s deadline (${fmt(prev.deadline)}).`);
    if (dl && next && dl > Date.parse(next.opens)) bad('deadline', `Milestone ${next.seq} (${next.name}) opens ${fmt(next.opens)}. The deadline must be on or before that.`);
    if (!v.name) bad('name', 'Enter a milestone name.');
    if (!v.opens) bad('opens', 'Pick when the milestone opens.');
    if (!v.deadline) bad('deadline', 'Pick a deadline.'); else if (v.opens && v.deadline <= v.opens) bad('deadline', 'The deadline must be after the opening time.');
    if (v.teamSubmits && !v.accepts.length) bad('accepts', 'Choose at least one deliverable type.');
    return ok;
  }

  /* ================= Teams ================= */
  route(/^\/e\/(?<ev>e\d+)\/teams$/, p => {
    const e = evt(p.ev); if (!e) return null;
    const tid = 'teams-' + e.id, all = teamsOf(e.id), sm = msOf(e.id).filter(m => m.teamSubmits), cur = nextMs(e.id) || sm[sm.length - 1];
    const st = tstate(tid) || { f: {} }, fs = st.f || {};
    const tabs = [['', 'All', all.length], ['Active', 'Active', all.filter(t => t.status === 'active').length], ['Overdue', 'Overdue', all.filter(t => t.status === 'overdue').length], ['Closed (delay)', 'Closed (delay)', all.filter(t => t.status === 'closed').length], ['Eliminated (No-Go)', 'Eliminated', all.filter(t => t.status === 'eliminated').length]];
    const tabHtml = `<div class="tabs" role="group" aria-label="Filter by status">${tabs.map(([v, l, n]) => `<button type="button" class="tab${(fs.status || '') === v ? ' on' : ''}" aria-pressed="${(fs.status || '') === v}" data-a="teamTab" data-x="${tid}|${v}">${l} ${n}</button>`).join('')}</div>`;
    const actions = t => {
      if (!live(e)) return '';
      if (t.status === 'overdue') return `<button type="button" class="btn o sm" data-a="keepOpen" data-x="${t.id}">Keep open</button><button type="button" class="btn dg sm" data-a="closeTeam" data-x="${t.id}">Close participation</button>`;
      if (t.status === 'closed') return `<button type="button" class="btn o sm" data-a="reopenTeam" data-x="${t.id}">Reopen</button>`;
      return '';
    };
    return {
      nav: 'teams', crumbs: eCr(e, 'Teams'), banner: draftBanner(e),
      html: `<div class="ph"><div><h1>${e.mode === 'Team' ? 'Teams' : 'Entrants'}</h1><p>${plural(all.length, 'entry', 'entries')}. Teams and members are separate: a participant can be in only one team in this event (D02).</p></div><span class="row"><a class="btn o" href="#/e/${e.id}/import">${ic('upload')} Import from CSV</a><button type="button" class="btn o" data-a="exportPH" data-x="${e.id}">Export for PlacementHub</button>${CMS.FEAT('exports') ? `<button type="button" class="btn o" data-a="exportTeams" data-x="${e.id}">Export</button>` : ''}</span></div>${tabHtml}` +
        table(tid, {
          noun: e.mode === 'Team' ? 'teams' : 'entrants', key: r => r.id, name: r => r.name, rows: all, search: r => r.name + ' ' + user(r.spoc).name + ' ' + r.topic, ph: 'Search team, SPOC or topic', sort: 'name',
          filters: [{ key: 'status', label: 'Status', options: ['Active', 'Overdue', 'Closed (delay)', 'Eliminated (No-Go)'], get: r => ({ active: 'Active', overdue: 'Overdue', closed: 'Closed (delay)', eliminated: 'Eliminated (No-Go)' })[r.status] },
            { key: 'tp', label: 'Topic', options: ['Approved', 'Awaiting approval', 'Needs a change'], get: r => ({ approved: 'Approved', pending: 'Awaiting approval', change: 'Needs a change' })[r.topicStatus] },
            { key: 'profile', label: 'Profiles', options: ['Complete', 'Incomplete'], get: r => gaps(r).length ? 'Incomplete' : 'Complete' }]
            .concat(cur ? [{ key: 'cur', label: 'M' + cur.seq, options: ['Submitted', 'Draft', 'Not started'], get: r => latest(r, cur) ? 'Submitted' : draftOf(r, cur) ? 'Draft' : 'Not started' }] : []),
          bulk: live(e) ? [{ label: 'Send reminder', run: (ids, done) => { done(); remindTeams(e, ids.map(team), cur); } }, { label: 'Close participation', danger: true, run: (ids, done) => closeTeams(ids, done) }] : null,
          cols: [
            { key: 'name', label: e.mode === 'Team' ? 'Team' : 'Entrant', sort: r => r.name.toLowerCase(), render: r => `<a class="lnk" href="#/e/${e.id}/team/${r.id}">${esc(r.name)}</a>` },
            { key: 'spoc', label: 'SPOC', sort: r => user(r.spoc).name, render: r => esc(user(r.spoc).name) },
            { key: 'members', label: 'Members', sort: r => r.members.length, render: r => `<span class="tnum">${r.members.length}</span>` },
            { key: 'profiles', label: 'Profiles', sort: r => gaps(r).length, render: r => { const g = gaps(r).length, n = r.members.length; return B(g ? 's-warn' : 's-ok', (n - g) + ' of ' + n); } },
            { key: 'topic', label: 'Topic', sort: r => r.topicStatus, render: r => `<span class="xs">${esc(r.topic || 'No topic yet')}</span>${e.mode === 'Team' ? '<div class="sub">' + CMS.topicBadge(r) + '</div>' : ''}` }]
            .concat(sm.map(m => ({ key: m.id, label: 'M' + m.seq, render: r => subBadge(r, m) + (isPub(m) && decision(m, r) ? ' ' + decBadge(decision(m, r)) : '') })))
            .concat([{ key: 'status', label: 'Status', sort: r => r.status, render: r => teamBadge(r.status) }, { key: 'act', label: '', render: r => `<div class="acts"><a class="btn g sm" href="#/e/${e.id}/team/${r.id}">View</a>${actions(r)}</div>` }])
        })
    };
  });
  function remindTeams(e, teams, m) {
    const list = teams.filter(t => t.status === 'active');
    list.forEach(t => notify(t.members, { ev: e.id, type: 'deadline', title: m ? `Reminder: ${m.name} is due ${fmt(m.deadline)}` : 'Reminder from the organiser', body: `${e.name} · ${t.name}${m ? ' · ' + m.name + '. ' + left(m.deadline) + '.' : ''}`, hash: '#/e/' + e.id }));
    if (m) db.reminded[m.id] = stamp();
    log('Sent deadline reminder', plural(list.length, 'team'), m ? 'Milestone ' + m.seq : '', e.id);
    commit(`Reminder sent to ${plural(list.length, 'team')}`);
  }
  const REASONS = ['Missed the milestone deadline and the grace period', 'No response to reminders', 'Withdrew from the event', 'Other'];
  function closeTeams(ids, done) {
    const ts = ids.map(team).filter(t => t.status === 'active' || t.status === 'overdue');
    if (!ts.length) { alertBox('Nothing to close', 'The selected teams are already closed or eliminated.'); return; }
    const one = ts.length === 1 ? ts[0] : null;
    modal({ title: one ? `Close participation for ${one.name}?` : `Close participation for ${ts.length} teams?`, danger: true, ok: 'Close participation',
      sub: one && one.status === 'overdue' ? 'The team missed a deadline and the 1 day grace period has ended.' : 'Use this when a team is delayed (D06).',
      body: `<div class="alert red xs"><span class="ico">!</span><div>${plural(ts.reduce((n, t) => n + t.members.length, 0), 'member')} will lose the ability to submit and reply. They keep read-only access to what they already submitted, and are notified by email and in the app.</div></div>
        <div class="mt3">${F('Reason', 'reason', { type: 'select', options: REASONS, req: true })}${F('Note to the team', 'note', { type: 'textarea', opt: true, ph: 'Shown in the email and on the team\'s event page' })}</div>`,
      onOk: v => {
        withUndo(() => {
          ts.forEach(t => { t.status = 'closed'; t.closedReason = v.reason + (v.note ? '. ' + v.note : ''); notify(t.members, { ev: t.ev, type: 'delay', title: 'Your participation was closed', body: `${evt(t.ev).name} · ${t.name}. Reason: ${v.reason}.${v.note ? ' ' + v.note : ''}`, hash: '#/e/' + t.ev }); log('Closed participation (delay)', t.name, v.reason, t.ev); });
          if (done) done();
        }, one ? `Participation closed for ${one.name}` : `Participation closed for ${ts.length} teams`);
      }
    });
  }

  /* ================= AI features (simulated; on demand only) ================= */
  const AI_ON = k => db.integrations[k] !== false;
  const AI_NOTE = 'AI-generated draft. Check it against the original before relying on it.';
  const sumKey = (s, f) => s.id + '|' + f.name;
  function fileRow(s, f) {
    const k = sumKey(s, f), sm = db.summaries[k], busy = UI.busy === k, open = UI.open['sum' + k];
    const btn = !AI_ON('aiSum') ? '' : busy ? `<button type="button" class="btn o sm" disabled>Generating…</button>`
      : sm ? `<button type="button" class="btn g sm" data-a="tk" data-x="sum${esc(k)}" aria-expanded="${!!open}">${open ? 'Hide summary' : 'View summary'}</button>`
        : `<button type="button" class="btn o sm" data-a="aiSum" data-x="${esc(k)}">Generate summary</button>`;
    return `<div class="file"><span class="ft">${esc(ext(f.name))}</span><span class="grow">${esc(f.name)}<div class="xxs muted">${f.item ? esc(f.item) + ' · ' : ''}${size(f.size)}${sm ? ' · summary generated ' + fmt(sm.at) : ''}</div></span>${btn}</div>` +
      (sm && open ? `<div class="card" style="margin:-2px 0 6px"><div class="row between wrap"><b class="xs">AI summary · ${esc(sm.provider)}</b><span class="row"><button type="button" class="btn g sm" data-a="aiSum" data-x="${esc(k)}">Regenerate</button><button type="button" class="btn g sm" data-a="aiCopy" data-x="${esc(k)}">Copy</button></span></div>
        <p class="xs mt1">${esc(sm.gist)}</p><ul class="xs" style="margin:6px 0 0 18px;padding:0">${sm.points.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        <div class="xs mt2"><b>Points to check:</b> ${esc(sm.check)}</div><div class="note mt2">${AI_NOTE} Generated by ${esc(user(sm.by).name)} on ${fmt(sm.at)}. Visible to the organiser only.</div></div>` : '');
  }
  function makeSummary(s, f) {
    const t = team(s.team), m = msById(s.ms), x = ext(f.name);
    const kind = { PPTX: 'presentation deck', PPT: 'presentation deck', PDF: 'document', DOCX: 'document', DOC: 'document', XLSX: 'spreadsheet', XLS: 'spreadsheet', CSV: 'data file' }[x] || 'file';
    const topic = t.topic;
    const pts = kind === 'spreadsheet' || kind === 'data file'
      ? [`Financial or research data supporting "${topic}".`, 'Main assumptions are listed on the first sheet; projections cover three years.', 'Customer acquisition cost and break-even month are the key outputs.']
      : kind === 'presentation deck'
        ? [`Problem: the gap the team sees in "${topic}".`, 'Solution, target customer segment and value proposition.', 'Go-to-market plan for a pilot city and the revenue model.', 'Team, milestones and the ask from judges or sponsors.']
        : [`Problem statement and proposed solution for "${topic}".`, 'Target customer segment with an estimate of market size.', 'Early validation evidence and next steps.'];
    return { gist: `${t.name}'s ${kind} for milestone ${m.seq} (${m.name}), version ${s.version}. Topic: ${topic}. It explains the idea and how the team plans to deliver it.`,
      points: pts, check: kind === 'spreadsheet' ? 'whether growth rates and costs are justified elsewhere in the submission.' : 'sources for market figures, and whether claims of customer validation are backed by data.',
      provider: db.integrations.aiProvider || 'NVIDIA NIM', by: me().id, at: stamp() };
  }

  /* ---------- LinkedIn post drafts ---------- */
  function occasions(e) {
    const out = [];
    msOf(e.id).forEach(m => {
      const st = msState(m);
      if (st === 'open' || st === 'upcoming') out.push({ k: 'open|' + m.id, label: `Milestone ${m.seq} ${st === 'open' ? 'is open' : 'opens soon'}: ${m.name}` });
      if (isPub(m) && m.gonogo) out.push({ k: 'result|' + m.id, label: `Milestone ${m.seq} results: ${m.name}` });
    });
    const last = msOf(e.id).slice(-1)[0];
    const win = last ? teamsOf(e.id).filter(t => ['Winner', 'Runner-up', 'Finalist'].includes(decision(last, t))) : [];
    out.push({ k: 'winners', label: 'Winners announcement', why: !win.length ? 'Record final results (Winner, Runner-up, Finalist) on the last milestone first.' : '' });
    out.push({ k: 'launch', label: 'Event launch / registration open' });
    return out;
  }
  const namesFor = t => { const ok = t.members.filter(id => !CMS.FEAT('consent') || ((user(id).consent || {}).posts)); return ok.length ? ' (' + ok.map(id => user(id).name).join(', ') + ')' : ''; };
  const IG_TAGS = ['competition', 'studentlife', 'innovation', 'startupindia', 'businessplan', 'hackathon', 'campus', 'winners', 'westbridge', 'placementhub'];
  function makePost(e, occ, o) {
    const base = makeLinkedIn(e, occ, o);
    if (o.platform !== 'Instagram') return base;
    const body = base.split('\n\n#')[0].replace(/\. /g, '.\n').replace(/Thank you to/, '🙏 Thank you to');
    return (o.tone === 'Celebratory' ? '🏆 ' : '') + body + '\n\n🔗 Link in bio' + (o.hashtags ? '\n\n' + IG_TAGS.map(x => '#' + x).join(' ') + ' #' + e.name.replace(/[^A-Za-z]/g, '').toLowerCase().slice(0, 24) : '');
  }
  const imageText = (e, occ) => { const [k, mid] = occ.split('|'); return k === 'winners' ? `WINNERS · ${e.name}` : k === 'result' ? `${msById(mid).name.toUpperCase()} · RESULTS` : k === 'open' ? `NOW OPEN · ${msById(mid).name}` : `REGISTRATIONS OPEN · ${e.name}`; };
  function makeLinkedIn(e, occ, o) {
    const [kind, mid] = occ.split('|'), m = mid && msById(mid), teams = teamsOf(e.id);
    const sp = o.sponsor && e.sponsor && e.sponsor !== 'PlacementHub' ? ` Thank you to ${e.sponsor} for sponsoring the competition.` : '';
    const tag = o.hashtags ? '\n\n#' + ['Competition', 'StudentInnovation', e.name.replace(/[^A-Za-z]/g, '').slice(0, 24), 'WestbridgeInstitute', 'PlacementHub'].join(' #') : '';
    const cheer = o.tone === 'Celebratory' ? ' 🎉' : '';
    let txt = '';
    if (kind === 'winners') {
      const last = msOf(e.id).slice(-1)[0], rank = ['Winner', 'Runner-up', 'Finalist'];
      const list = teams.filter(t => rank.includes(decision(last, t))).sort((a, b) => rank.indexOf(decision(last, a)) - rank.indexOf(decision(last, b)));
      txt = `Congratulations to the winners of ${e.name}!${cheer}\n\n` + list.map(t => `${decision(last, t)}: ${t.name}${o.members ? namesFor(t) : ''} for "${t.topic}"`).join('\n') +
        `\n\n${teams.length} teams took part across ${plural(msOf(e.id).length, 'stage')}. Every team received detailed feedback from the judges.${sp}`;
    } else if (kind === 'result') {
      const ent = teams.filter(t => decision(m, t)), go = ent.filter(t => decision(m, t) === 'Go').length, nx = msOf(e.id).find(x => x.seq === m.seq + 1);
      txt = `${m.name}, stage ${m.seq} of ${e.name}, is complete.${cheer}\n\n${ent.length} teams submitted their ${m.name.toLowerCase()} and ${go} move on${nx ? ' to ' + nx.name : ''}. Teams that did not progress have received structured feedback from the judges, so everyone leaves with something to build on.${sp}`;
    } else if (kind === 'open') {
      txt = `${e.name}: ${m.name} (stage ${m.seq}) ${msState(m) === 'open' ? 'is now open' : 'opens on ' + fmt(m.opens)}.\n\nTeams submit by ${fmt(m.deadline)} IST.${m.instructions ? ' ' + m.instructions : ''}${sp}`;
    } else {
      txt = `We are launching ${e.name}!${cheer}\n\n${e.desc} ${e.mode === 'Team' ? `Form a team of ${e.teamMin} to ${e.teamMax}` : 'Enter as an individual'} and take part in ${plural(msOf(e.id).length, 'stage')} judged by industry and faculty experts.${sp}`;
    }
    if (o.length === 'Short') txt = txt.split('\n\n').slice(0, 2).join('\n\n');
    return txt + tag;
  }
  route(/^\/e\/(?<ev>e\d+)\/posts$/, p => {
    const e = evt(p.ev); if (!e) return null;
    const list = db.posts.filter(x => x.ev === e.id).sort((a, b) => b.at.localeCompare(a.at));
    return {
      nav: 'posts', crumbs: eCr(e, 'Social posts'),
      html: `<div class="ph"><div><h1>Social posts</h1><p>Generate a first draft of a LinkedIn or Instagram post with AI for any milestone or for the winners announcement. Drafts are generated only when you ask. Edit, copy and post them from your own account.</p></div><button type="button" class="btn p" data-a="newPost" data-x="${e.id}"${dis(AI_ON('aiPost') ? '' : 'AI post drafts are turned off in platform settings.')}>Generate draft</button></div>` +
        (list.length ? list.map(x => `<div class="card mb2" style="margin-bottom:10px"><div class="row between wrap"><span class="row wrap"><span class="tag">${esc(x.platform || 'LinkedIn')}</span><b>${esc(x.title)}</b>${x.status === 'Posted' ? B('s-ok', 'Marked as posted') : B('s-pend', 'Draft')}</span><span class="xs muted">${esc(x.tone)} · ${esc(x.length)} · ${fmt(x.at)} by ${esc(user(x.by).name)}</span></div>
          <label class="sr-only" for="pt-${x.id}">Post text</label><textarea class="in mt2" id="pt-${x.id}" rows="8" maxlength="${x.platform === 'Instagram' ? 2200 : 3000}" data-ch="postEdit" data-x="${x.id}"${x.status === 'Posted' ? ' readonly' : ''}>${esc(x.text)}</textarea>
          <div class="row between wrap mt1"><span class="xs muted">${x.text.length} of ${x.platform === 'Instagram' ? '2,200' : '3,000'} characters${x.image ? ' · Image text: <b>' + esc(x.image) + '</b>' : ''} · ${AI_NOTE}</span><span class="row wrap">${x.status === 'Posted' ? '' : `<button type="button" class="btn g sm" data-a="regenPost" data-x="${x.id}">Regenerate</button><button type="button" class="btn g sm" data-a="delPost" data-x="${x.id}">Delete</button>`}<button type="button" class="btn o sm" data-a="copyPost" data-x="${x.id}">Copy text</button>${x.status === 'Posted' ? '' : `<button type="button" class="btn o sm" data-a="postedPost" data-x="${x.id}">Mark as posted</button>`}</span></div></div>`).join('')
          : `<div class="tbl">${empty({ icon: 'plus', title: 'No drafts yet', desc: 'Generate a draft for a milestone, its results, or the winners. Nothing is generated or posted automatically.', cta: AI_ON('aiPost') ? `<button type="button" class="btn p sm" data-a="newPost" data-x="${e.id}">Generate draft</button>` : '' })}</div>`) +
        `<p class="note mt3">The prototype simulates the AI provider (${esc(db.integrations.aiProvider)}). In the product, the request is sent from the server with the platform API key; the key is never exposed in the browser.</p>`
    };
  });

  /* ================= Team detail ================= */
  route(/^\/e\/(?<ev>e\d+)\/team\/(?<t>t\d+)$/, p => {
    const e = evt(p.ev), t = team(p.t); if (!e || !t || t.ev !== e.id) return null;
    const ms = msOf(e.id).filter(m => m.teamSubmits);
    const tf = t.topicFlag, open = live(e) && t.status !== 'eliminated';
    const topicCard = e.mode !== 'Team' ? '' : `<div class="card" style="margin-bottom:12px"><div class="row between wrap"><span class="row wrap"><h2 class="h3">Topic</h2>${CMS.topicBadge(t)}</span><span class="xs muted">Team code ${esc(t.code)} · the team name cannot be changed</span></div>
        <div class="m mt2">${esc(t.topic || 'No topic yet')}</div>
        ${t.topicStatus === 'change' && tf ? `<div class="alert red xs mt2"><span class="ico">!</span><div><b>Change needed</b> (marked by ${esc(user(tf.by).name)} on ${fmt(tf.at)}): ${esc(tf.reason)}. The team was emailed and sends the corrected topic to you.</div></div>` : ''}
        <div class="row wrap mt3">${t.topicStatus === 'pending' ? `<button type="button" class="btn p sm" data-a="approveTopic" data-x="${t.id}"${dis(open ? (t.topic ? '' : 'The team has not entered a topic yet.') : closedWhy(e) || 'This team is not active.')}>Approve topic</button>` : ''}
          <span class="row">${sw(t.topicStatus === 'change', `data-a="topicFlag" data-x="${t.id}"${open ? '' : ' disabled'}`, 'Topic needs a change')}<span class="xs">Topic needs a change</span></span>
          ${t.topicStatus === 'change' ? `<button type="button" class="btn o sm" data-a="fixTopic" data-x="${t.id}"${dis(open ? '' : closedWhy(e) || 'This team is not active.')}>Enter corrected topic</button>` : ''}</div></div>`;
    const top = !live(e) ? '' : t.status === 'overdue' ? `<button type="button" class="btn o" data-a="keepOpen" data-x="${t.id}">Keep open</button><button type="button" class="btn dg" data-a="closeTeam" data-x="${t.id}">Close participation</button>`
      : t.status === 'closed' ? `<button type="button" class="btn o" data-a="reopenTeam" data-x="${t.id}">Reopen participation</button>` : t.status === 'active' ? `<button type="button" class="btn g" data-a="closeTeam" data-x="${t.id}">Close participation</button>` : '';
    const subsHtml = ms.map(m => { const v = subs(t, m), d = draftOf(t, m), dc = decision(m, t);
      return `<div class="ms"><div class="row between wrap"><span class="row"><span class="mono xs">${m.seq}</span><b>${esc(m.name)}</b>${msBadge(m)}</span><span class="row">${subBadge(t, m)}${dc ? decBadge(dc) + (isPub(m) ? '' : ' <span class="xs muted">not published</span>') : ''}</span></div>
        ${v.length ? v.map(s => `<div class="mt2 xs"><b>v${s.version}</b> · ${fmt(s.at)} by ${esc(user(s.by).name)}${s.summary ? ` · "${esc(s.summary)}"` : ''}<div class="col g2 mt1">${s.files.map(f => fileRow(s, f)).join('')}</div>${s.links.length ? `<div class="row wrap g2 mt1">${s.links.map(l => `<span class="tag">Link · ${esc(l.label || l.url)}</span>`).join('')}</div>` : ''}</div>`).join('') : '<div class="xs muted mt2">No submitted version.</div>'}
        ${d ? `<div class="xs muted mt2">Draft v${d.version} saved ${fmt(d.at)}. Drafts are not visible to judges.</div>` : ''}</div>`; }).join('');
    return {
      nav: 'teams', crumbs: [['Events', '#/'], [e.name, '#/e/' + e.id], ['Teams', `#/e/${e.id}/teams`], [t.name]],
      html: `<div class="ph"><div><div class="row wrap"><h1>${esc(t.name)}</h1>${teamBadge(t.status)}</div><p>SPOC ${esc(user(t.spoc).name)} · ${plural(t.members.length, 'member')} · Registered ${fmtD(t.created)}${t.selfReg ? ' · Registered by the students' : ''}</p></div><div class="row">${top}</div></div>
      ${t.status === 'closed' ? `<div class="alert red mb4" style="margin-bottom:16px"><span class="ico">!</span><div>Participation closed. ${esc(t.closedReason || '')}</div></div>` : ''}
      ${topicCard}
      <h2 class="h3 mt6" style="margin-bottom:8px">Members</h2>
      <div class="tbl"><table class="t"><thead><tr><th>Member</th><th>Role</th><th>Profile</th><th>Missing mandatory fields</th><th>Email</th></tr></thead><tbody>${t.members.map(id => { const u = user(id), mi = missing(u, e); return `<tr><td><span class="row"><span class="av sm" aria-hidden="true">${esc(initials(u.name))}</span>${esc(u.name)}</span></td><td>${t.spoc === id ? 'Team Leader (SPOC)' : 'Member'}</td><td>${mi.length ? B('s-red', 'Incomplete') : B('s-ok', 'Complete')}</td><td class="xs${mi.length ? '' : ' muted'}">${mi.length ? esc(mi.join(', ')) : 'None'}</td><td class="xs">${esc(u.email)}</td></tr>`; }).join('')}</tbody></table></div>
      <h2 class="h3 mt6" style="margin-bottom:8px">Submissions</h2>${subsHtml || '<div class="xs muted">No milestones with team submissions.</div>'}
      <h2 class="h3 mt6" style="margin-bottom:8px">Topic history</h2>
      <div class="tbl"><table class="t"><thead><tr><th>When</th><th>Topic</th><th>What happened</th></tr></thead><tbody>${t.history.slice().reverse().map(h => `<tr><td class="xs">${fmt(h.at)}</td><td class="xs">${esc(h.to || '')}</td><td class="xs">${esc(CMS.topicHist(h))}</td></tr>`).join('')}</tbody></table></div>
      <h2 class="h3 mt6" style="margin-bottom:8px">Q&amp;A tickets</h2>${ticketList(ticketsOf(e.id).filter(k => k.team === t.id), { manage: true, canReply: k => live(e) && msById(k.ms).qa, readOnlyNote: k => live(e) ? 'Q&A is off for this milestone. The ticket is read-only.' : 'The event is closed. Tickets are read-only.', emptyTitle: 'No tickets for this team', emptyDesc: 'Open a ticket from the Q&A page.' })}`
    };
  });

  /* ================= Q&A ================= */
  route(/^\/e\/(?<ev>e\d+)\/qa$/, p => {
    const e = evt(p.ev); if (!e) return null;
    const qms = msOf(e.id).filter(m => m.qa || ticketsOf(e.id).some(k => k.ms === m.id));
    if (!qms.length) return { nav: 'qa', crumbs: eCr(e, 'Q&A'), html: `<div class="ph"><div><h1>Questions and answers</h1></div></div><div class="tbl">${empty({ icon: 'info', title: 'Q&A is off for every milestone', desc: 'Questions and answers are set per milestone. Turn on the Q&A attribute on a milestone to open tickets for teams.', cta: `<a class="btn o sm" href="#/e/${e.id}/milestones">Go to milestones</a>` })}</div>` };
    let cur = UI.tab['qa' + e.id]; if (!qms.some(m => m.id === cur)) cur = (qms.find(m => m.qa) || qms[0]).id;
    const cm = msById(cur), st = UI.tab['qas' + e.id] || '', q = (UI.tab['qaq' + e.id] || '').toLowerCase();
    const list = ticketsOf(e.id).filter(k => k.ms === cur && (!st || k.status === st) && (!q || (k.id + ' ' + k.subject + ' ' + team(k.team).name).toLowerCase().includes(q))).sort((a, b) => b.msgs[b.msgs.length - 1].at.localeCompare(a.msgs[a.msgs.length - 1].at));
    const off = msOf(e.id).filter(m => !m.qa).map(m => 'M' + m.seq);
    return {
      nav: 'qa', crumbs: eCr(e, 'Q&A'),
      html: `<div class="ph"><div><h1>Questions and answers</h1><p>Only the organiser opens tickets (D05). Any team member can reply (D03). ${off.length ? 'Q&A is off for ' + off.join(', ') + '.' : ''}</p></div><button type="button" class="btn p" data-a="newTicket" data-x="${e.id}"${dis(!live(e) ? closedWhy(e) : !qaMs(e.id).length ? 'Turn on Q&A for a milestone first.' : '')}>${ic('plus')} New ticket</button></div>
      <div class="tabs" role="tablist">${qms.map(m => `<button type="button" role="tab" class="tab${m.id === cur ? ' on' : ''}" aria-selected="${m.id === cur}" data-a="setTab" data-x="qa${e.id}|${m.id}">M${m.seq} · ${esc(m.name)} ${ticketsOf(e.id).filter(k => k.ms === m.id).length}${m.qa ? '' : ' (Q&A off)'}</button>`).join('')}</div>
      ${cm.qa ? '' : `<div class="alert info xs" style="margin-bottom:12px"><span class="ico">i</span><div>Q&amp;A is off for this milestone, so these tickets are read-only. Turn it on in Milestones to allow replies.</div></div>`}
      <div class="toolbar"><label class="sr-only" for="qaq">Search tickets</label><input class="in" style="width:260px" type="search" id="qaq" placeholder="Search tickets or teams" value="${esc(UI.tab['qaq' + e.id] || '')}"><label class="sr-only" for="qas">Status</label><select class="in sm" id="qas" data-ch="qaStatus" data-x="${e.id}"><option value="">Status: All</option>${['Open', 'Awaiting team', 'Awaiting organiser', 'Resolved', 'Reopened'].map(s => `<option${s === st ? ' selected' : ''}>${s}</option>`).join('')}</select><span class="grow"></span><button type="button" class="btn o sm" data-a="expandAll" data-x="${list.map(k => k.id).join(',')}">Expand all</button></div>
      ${ticketList(list, { showTeam: true, manage: true, canReply: k => live(e) && msById(k.ms).qa, readOnlyNote: k => live(e) ? 'Q&A is off for this milestone. The ticket is read-only.' : 'The event is closed. Tickets are read-only.', emptyTitle: q || st ? 'No tickets match' : 'No tickets for this milestone yet', emptyDesc: q || st ? 'Try a different search or status.' : 'Open a ticket to ask a team a question about its submission.' })}
      <div class="tfoot"><span>Showing ${plural(list.length, 'ticket')} · newest activity first</span></div>`,
      after: () => { const i = $('#qaq'); if (i) i.addEventListener('input', () => { UI.tab['qaq' + e.id] = i.value; render(); }); }
    };
  });

  /* ================= Evaluation ================= */
  route(/^\/e\/(?<ev>e\d+)\/evaluation$/, p => {
    const e = evt(p.ev); if (!e) return null;
    const ems = msOf(e.id).filter(m => msState(m) !== 'upcoming' || db.evals.some(v => v.ms === m.id) || judgedStage(m));
    if (!ems.length) return { nav: 'evaluation', crumbs: eCr(e, 'Evaluation'), html: `<div class="ph"><div><h1>Evaluation</h1></div></div><div class="tbl">${empty({ icon: 'clock', title: 'Nothing to evaluate yet', desc: 'Evaluation starts when the first milestone opens.' })}</div>` };
    let cur = UI.tab['ev' + e.id]; if (!ems.some(m => m.id === cur)) cur = ems[ems.length - 1].id;
    const m = msById(cur), kind = m.gonogo ? 'gonogo' : isLast(m) ? 'result' : '', judged = judgedStage(m);
    const entries = m.teamSubmits ? teamsOf(e.id).filter(t => latest(t, m)) : teamsOf(e.id).filter(t => t.status === 'active');
    const jids = judged ? [...new Set(judgesOf(e.id).map(u => u.id).concat(db.evals.filter(v => v.ms === m.id && !v.org).map(v => v.judge)))] : [];
    const orgRev = t => db.evals.find(v => v.ms === m.id && v.team === t.id && v.org);
    const revLocked = !['live', 'participation_closed'].includes(e.status) || (e.status === 'participation_closed' && !isLast(m));
    const locked = !['live', 'participation_closed'].includes(e.status) || (m.gonogo && isPub(m));
    const opts = kind === 'gonogo' ? ['Go', 'No-Go'] : RESULTS;
    const undecided = entries.filter(t => !decision(m, t)).length;
    const cell = (t, j) => { const v = db.evals.find(x => x.ms === m.id && x.team === t.id && x.judge === j && !x.org); if (!v) return '<span class="xs muted">Pending</span>'; if (v.status === 'recused') return B('s-pend', 'Recused'); if (v.status === 'draft') return B('s-pend', 'Draft'); const sc = evalScore(v); return `<span class="tnum">${sc == null ? '–' : sc.toFixed(1)}</span>${v.rec ? ' <span class="xs muted">' + v.rec + '</span>' : ''}`; };
    const avgOf = t => { const a = evalsFor(m, t).filter(v => v.status === 'submitted' && !v.org).map(evalScore).filter(x => x != null); return a.length ? avg(a) : null; };
    const recs = t => { const v = evalsFor(m, t).filter(x => x.status === 'submitted' && x.rec && !x.org); const g = v.filter(x => x.rec === 'Go').length, n = v.length - g; return v.length ? `${g} Go${n ? ', ' + n + ' No-Go' : ''}` : '<span class="muted">None</span>'; };
    const note = kind === 'gonogo' ? (isPub(m) ? `<div class="alert ok xs"><span class="ico">${ic('check')}</span><div>Results published ${fmt(db.published[e.id + '|' + m.id])}. Teams were notified and No-Go teams were removed from later milestones.</div></div>` : `<div class="alert info xs"><span class="ico">i</span><div>Record Go or No-Go for each team, then publish. ${undecided ? plural(undecided, 'team') + ' still need a decision.' : 'All teams have a decision.'}</div></div>`)
      : kind === 'result' ? `<div class="alert info xs"><span class="ico">i</span><div>This is the last milestone. Record the final result for each entry. Results are released when you disclose results on the Closure page. ${undecided ? plural(undecided, 'entry', 'entries') + ' still need a result.' : 'All entries have a result.'}</div></div>`
        : `<div class="alert info xs"><span class="ico">i</span><div>No decision is needed for this milestone. Teams see your feedback as soon as you save it.</div></div>`;
    const meet = isMeetFinal(m), started = finalsStarted(m), ej = judgesOf(e.id), noJ = entries.filter(t => !finalJudge(m, t)).length;
    const who = judged ? `<div class="alert ${started ? 'ok' : 'info'} xs" style="margin-bottom:10px"><span class="ico">${started ? ic('check') : 'i'}</span><div class="grow"><b>${started ? 'Finals started ' + fmt(db.finals[m.id]) + '.' : 'Finals not started.'}</b> Each team has one judge${meet ? ', taken from its session slot on the Sessions page' : ', chosen by you below'}. A judge sees and rates only their own teams' submissions, and only after you start the finals. Scoring uses the event rubric (${rubricOf(e.id).length} criteria, plain average).${noJ ? ` <b>${plural(noJ, 'team')} without a judge.</b>` : ''}</div>${!meet && !locked && ej.length ? `<button type="button" class="btn o sm" data-a="autoAssign" data-x="${m.id}">Share teams evenly</button>` : ''}</div>`
      : `<div class="alert info xs" style="margin-bottom:10px"><span class="ico">i</span><div><b>You review this milestone yourself.</b> Judges take part only in the last milestone, so their time is kept for the final stage. There is no rubric here: read each entry, write feedback for the team and ${m.gonogo ? 'record Go or No-Go' : 'note anything for later'}.</div></div>`;
    const judgeCell = t => { const j = finalJudge(m, t), done = j && db.evals.some(v => v.ms === m.id && v.team === t.id && v.judge === j && v.status === 'submitted');
      if (meet) return j ? `<span class="xs">${esc(user(j).name)}</span><div class="sub">From the session slot</div>` : `<span class="xs muted">No session slot yet</span>`;
      if (locked || done) return j ? `<span class="xs">${esc(user(j).name)}</span>${done ? '<div class="sub">Evaluation submitted</div>' : ''}` : '<span class="xs muted">None</span>';
      return `<label class="sr-only" for="fj-${t.id}">Judge for ${esc(t.name)}</label><select class="in sm" id="fj-${t.id}" data-ch="setJudge" data-x="${m.id}|${t.id}"><option value="">Choose a judge</option>${ej.map(u => `<option value="${u.id}"${u.id === j ? ' selected' : ''}>${esc(u.name)} (${entries.filter(x => finalJudge(m, x) === u.id).length})</option>`).join('')}</select>`; };
    const revCell = t => { const v = orgRev(t); return `${v && v.external ? `<div class="xs" style="max-width:340px">${esc(v.external)}</div><div class="sub">Shown to the team · ${fmt(v.at)}</div>` : '<span class="xs muted">No feedback yet</span>'}`; };
    const revBtn = t => `<button type="button" class="btn ${orgRev(t) ? 'g' : 'o'} sm" data-a="orgReview" data-x="${m.id}|${t.id}"${dis(revLocked ? 'Reviews are closed for this milestone.' : '')}>${orgRev(t) ? 'Edit feedback' : 'Write feedback'}</button>`;
    return {
      nav: 'evaluation', crumbs: eCr(e, 'Evaluation'),
      html: `<div class="ph"><div><h1>Evaluation</h1><p>You review the earlier milestones yourself, like an internal judge. Judges score the last milestone, and any milestone with sessions (presentations), against the event rubric. Teams see feedback (yours or a judge's) as soon as it is saved, whatever the outcome. Scores and decisions are shared only when you publish or disclose results.</p></div>${judged && !finalsStarted(m) ? `<button type="button" class="btn p" data-a="startFinals" data-x="${m.id}"${dis(locked ? 'Evaluation is closed for this event.' : !entries.length ? 'There are no teams in the finals yet.' : '')}>${isLast(m) ? 'Start the finals' : 'Start judging'}</button>` : ''}${kind === 'gonogo' && !isPub(m) ? `<button type="button" class="btn p" data-a="publishMs" data-x="${m.id}"${dis(locked ? 'Evaluation is closed for this event.' : '')}>Publish results to teams</button>` : ''}</div>
      <div class="tabs" role="tablist">${ems.map(x => `<button type="button" role="tab" class="tab${x.id === cur ? ' on' : ''}" aria-selected="${x.id === cur}" data-a="setTab" data-x="ev${e.id}|${x.id}">M${x.seq} · ${esc(x.name)}</button>`).join('')}</div>
      ${who}${note}
      ${entries.length ? `<div class="tbl mt3"><div class="tscroll"><table class="t"><thead><tr><th>${e.mode === 'Team' ? 'Team' : 'Entrant'}</th><th>Version</th>${judged ? '<th>Judge</th><th>Judge\'s score</th>' : '<th>Your feedback to the team</th>'}${kind ? `<th>${kind === 'gonogo' ? 'Decision' : 'Final result'}</th>` : ''}<th><span class="sr-only">Details</span></th></tr></thead><tbody>
        ${entries.map(t => { const a = avgOf(t), l = latest(t, m), dc = decision(m, t); return `<tr><td><a class="lnk" href="#/e/${e.id}/team/${t.id}">${esc(t.name)}</a></td><td class="mono xs">${l ? 'v' + l.version : 'n/a'}</td>${judged ? `<td>${judgeCell(t)}</td><td>${finalJudge(m, t) ? cell(t, finalJudge(m, t)) : '<span class="xs muted">–</span>'}</td>` : `<td>${revCell(t)}</td>`}${kind ? `<td>${locked ? (decBadge(dc) || '<span class="xs muted">None</span>') : `<label class="sr-only" for="dc-${t.id}">${kind === 'gonogo' ? 'Decision' : 'Final result'} for ${esc(t.name)}</label><select class="in sm" id="dc-${t.id}" data-ch="decide" data-x="${m.id}|${t.id}"><option value="">Choose</option>${opts.map(o => `<option${o === dc ? ' selected' : ''}>${o}</option>`).join('')}</select>`}</td>` : ''}<td class="right">${judged ? `<button type="button" class="btn g sm" data-a="viewEvals" data-x="${m.id}|${t.id}">${ic('eye')} Inputs</button>` : revBtn(t)}</td></tr>`; }).join('')}
        </tbody></table></div></div><div class="tfoot"><span>Showing ${plural(entries.length, 'entry', 'entries')}</span></div>` : `<div class="tbl mt3">${empty({ icon: 'clock', title: 'No entries to evaluate', desc: 'Entries appear here once teams submit this milestone.' })}</div>`}`
    };
  });

  /* ================= Closure ================= */
  route(/^\/e\/(?<ev>e\d+)\/closure$/, p => {
    const e = evt(p.ev); if (!e) return null;
    const i = LIFE.indexOf(e.status), teams = teamsOf(e.id), act = teams.filter(t => t.status === 'active');
    const last = msOf(e.id).slice(-1)[0];
    const drafts = db.submissions.filter(s => s.status === 'draft' && teams.some(t => t.id === s.team)).length;
    const openTk = ticketsOf(e.id).filter(k => k.status !== 'Resolved').length;
    const lastEntries = last ? (last.teamSubmits ? teams.filter(t => latest(t, last)) : act) : [];
    const noResult = last ? lastEntries.filter(t => !decision(last, t)).length : 0;
    const needed = lastEntries.length; // judges are partial: at least one evaluation per entry, the organiser decides the final result
    const doneEv = last ? lastEntries.filter(t => db.evals.some(v => v.ms === last.id && v.team === t.id && v.status === 'submitted')).length : 0;
    const lc = `<div class="lc">${LIFE.map((s, k) => `<div class="${k < i ? 'done' : k === i ? 'on' : ''}"><b>${k + 1}. ${EVS[s][1]}</b>${(e.closure.find(c => c.stage === s) || {}).at ? fmt(e.closure.find(c => c.stage === s).at) : k < i ? 'Done' : k === i ? 'Current stage' : 'Not yet'}</div>`).join('')}</div>`;
    let card = '';
    if (e.status === 'draft') card = `<div class="card">${empty({ icon: 'info', title: 'The event is still a draft', desc: 'Publish the event from the overview before it can be closed.', cta: `<a class="btn o sm" href="#/e/${e.id}">Go to overview</a>` })}</div>`;
    if (e.status === 'live') card = `<div class="card"><h2 class="h3">Next: close for participants (stage 3)</h2><p class="xs mt1">Participants can no longer submit or reply. They keep read-only access to the portal. Judges and you can then only add inputs to the last milestone.</p>
      <div class="tbl mt3"><table class="t"><tbody><tr><td class="xs">Active teams who lose submit and reply</td><td class="right tnum b">${act.length}</td></tr><tr><td class="xs">Drafts that will not be submitted</td><td class="right tnum b">${drafts}</td></tr><tr><td class="xs">Q&amp;A tickets that become read-only</td><td class="right tnum b">${openTk}</td></tr><tr><td class="xs">Participants notified</td><td class="right tnum b">${participantsOf(e.id).length}</td></tr></tbody></table></div>
      <button type="button" class="btn d mt3" data-a="closeParticipants" data-x="${e.id}">Close for participants</button></div>`;
    if (e.status === 'participation_closed') card = `<div class="card"><h2 class="h3">Next: close for judges &amp; organiser (stage 4)</h2><p class="xs mt1">Evaluation is frozen and every record becomes read-only. Until then, judges and you can add inputs to the last milestone only.</p>
      <div class="col g2 xs mt3"><span class="row">${noResult ? B('s-warn', 'To do') : B('s-ok', 'Done')} Final result recorded for ${lastEntries.length - noResult} of ${plural(lastEntries.length, 'entry', 'entries')}</span><span class="row">${doneEv >= needed ? B('s-ok', 'Done') : B('s-warn', 'Open')} ${doneEv} of ${plural(needed, 'entry', 'entries')} have at least one judge evaluation for the last milestone (judges review only some entries; you enter the final result)</span><span class="row">${openTk ? B('s-pend', 'Info') : B('s-ok', 'Done')} ${plural(openTk, 'unresolved Q&A ticket')}</span></div>
      <div class="row mt3 wrap"><a class="btn o" href="#/e/${e.id}/evaluation">Record results</a><button type="button" class="btn p" data-a="closeEvaluation" data-x="${e.id}"${dis(noResult ? `Record the final result for ${plural(noResult, 'entry', 'entries')} on the Evaluation page first.` : '')}>Close evaluation</button></div></div>`;
    if (e.status === 'evaluation_closed') card = `<div class="card"><h2 class="h3">Next: disclose results (stage 5)</h2><p class="xs mt1">Releases final results and external judge feedback to participants and faculty, and sends the event completion notice. This cannot be undone.</p><button type="button" class="btn p mt3" data-a="disclose" data-x="${e.id}">Disclose results</button></div>`;
    if (e.status === 'disclosed') card = `<div class="alert ok"><span class="ico">${ic('check')}</span><div><b>Results disclosed.</b> The event is complete and read-only. Students, judges and faculty can still visit the portal.</div></div>`;
    return {
      nav: 'closure', crumbs: eCr(e, 'Closure'),
      banner: e.status === 'participation_closed' ? `<div class="banner warn"><b>Closed for participants.</b> Judges and organiser can add inputs to the last milestone only.</div>` : '',
      html: `<div class="ph"><div><h1>Closure</h1><p>Closure runs in order (D09). Participants are closed first, then judges and organiser. You disclose results last.</p></div></div>${lc}
      <div class="split mt4"><div>${card}</div><div class="card"><h2 class="h3">Closure history</h2>${e.closure.length ? e.closure.map(c => `<div class="xs mt2"><b>${EVS[c.stage][1]}</b> · ${fmt(c.at)} by ${esc(user(c.by).name)}${c.note ? `<div class="muted">"${esc(c.note)}"</div>` : ''}</div>`).join('') : '<div class="xs muted mt2">Not closed yet.</div>'}<div class="note mt3">Closed events are not reopened in the system. Data retention and deletion are also handled manually, outside the system.</div></div></div>
      ${CMS.orgPrizes(e)}${CMS.surveyResults(e)}
      <div class="alert info mt4 xs"><span class="ico">i</span><div>After closure the portal stays open. Students, judges and faculty can sign in and view the event, read-only.</div></div>`
    };
  });

  route(/^\/(activity|notifications)$/, () => Object.assign(notifPage(), { crumbs: [['Activity']] }));
  route(/^\/announcements$/, () => CMS.announcePage());

  /* ================= Import students and teams from CSV (view-only placeholder in the wireframe) ================= */
  route(/^\/e\/(?<ev>e\d+)\/import$/, p => {
    const e = evt(p.ev); if (!e) return null;
    const team = e.mode === 'Team';
    const cols = [['student_name', 'Yes', 'Full name of the student', 'Rohan Sharma'], ['email', 'Yes', 'College email address. Used to sign in and to match an existing PlacementHub account.', 'rohan.sharma@westbridge.edu']]
      .concat(team ? [['team_name', 'Yes', 'Team the student belongs to. Team names cannot be changed later.', 'Quantum Ledger'], ['team_lead', 'Yes', 'Yes for the team lead (one per team), No for other members.', 'Yes']] : []);
    const sample = team ? [['Rohan Sharma', 'rohan.sharma@westbridge.edu', 'Quantum Ledger', 'Yes'], ['Neha Iyer', 'neha.iyer@westbridge.edu', 'Quantum Ledger', 'No'], ['Aman Verma', 'aman.verma@westbridge.edu', 'Quantum Ledger', 'No'], ['Sara Thomas', 'sara.thomas@northfield.edu', 'Lattice', 'Yes']]
      : [['Rohan Sharma', 'rohan.sharma@westbridge.edu'], ['Sara Thomas', 'sara.thomas@northfield.edu']];
    return {
      nav: 'teams', crumbs: [['Events', '#/'], [e.name, '#/e/' + e.id], ['Teams', `#/e/${e.id}/teams`], ['Import from CSV']],
      html: `<div class="ph"><div><h1>Import ${team ? 'students and teams' : 'students'} from CSV</h1><p>Upload a list of students for ${esc(e.name)}. Each student gets an account and a sign-in link by email. ${team ? 'The student name, email, team name and team lead are required. The topic is not in the file: each team enters it after signing in and you approve it.' : 'Only the student name and email are required.'}</p></div>${B('s-pend', 'Wireframe only')}</div>
      <div class="split"><div>
        <div class="card"><h2 class="h3">1. Download the template</h2><p class="xs muted mt1">A CSV file (comma separated, UTF-8) with one row per student and this header row:</p>
          <pre class="mono xs" style="background:hsl(var(--muted));border:1px solid hsl(var(--border));border-radius:6px;padding:10px 12px;margin:10px 0;overflow-x:auto">${cols.map(c => c[0]).join(',')}</pre>
          <button type="button" class="btn o sm" data-a="noop" aria-disabled="true" data-why="Not available in the wireframe. Import is shown for review only.">Download template (.csv)</button></div>
        <div class="card mt3"><h2 class="h3">Columns</h2><div class="tbl mt2"><table class="t"><thead><tr><th>Column</th><th>Required</th><th>What to enter</th><th>Example</th></tr></thead><tbody>${cols.map(c => `<tr><td class="mono xs">${c[0]}</td><td>${c[1] === 'Yes' ? B('s-ok', 'Required') : B('s-pend', 'Optional')}</td><td class="xs">${esc(c[2])}</td><td class="xs">${esc(c[3])}</td></tr>`).join('')}</tbody></table></div></div>
        <div class="card mt3"><h2 class="h3">Sample file</h2><div class="tbl mt2"><table class="t"><thead><tr>${cols.map(c => `<th class="mono">${c[0]}</th>`).join('')}</tr></thead><tbody>${sample.map(r => `<tr>${r.map(x => `<td class="xs">${esc(x) || '<span class="muted">(empty)</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>
        <div class="card mt3"><h2 class="h3">2. Upload the file</h2><div class="dz mt2" aria-disabled="true"><b>Drop the CSV file here</b> or <span class="btn o sm" aria-disabled="true">Browse</span><div class="xs muted mt1">Up to 10,000 rows · .csv only</div></div>
          <h3 class="h3 mt4">3. Check before importing</h3><p class="xs muted mt1">After upload, the system shows each row as Ready, Already registered, or Error, before anything is created:</p>
          <div class="tbl mt2"><table class="t"><thead><tr><th>Row</th><th>Student</th><th>Email</th>${team ? '<th>Team</th>' : ''}<th>Result</th></tr></thead><tbody>
            <tr><td class="tnum">2</td><td>Ishaan Malhotra</td><td class="xs">ishaan.malhotra@westbridge.edu</td>${team ? '<td class="xs">Lattice</td>' : ''}<td>${B('s-ok', 'Ready')}</td></tr>
            <tr><td class="tnum">3</td><td>Farhan Khan</td><td class="xs">farhan.khan@westbridge.edu</td>${team ? '<td class="xs">Delta Drift</td>' : ''}<td>${B('s-warn', 'Already in team Cobalt Crew')}</td></tr>
            <tr><td class="tnum">4</td><td>Kabir Sethi</td><td class="xs">kabir.sethi@westbridge</td>${team ? '<td class="xs"></td>' : ''}<td>${B('s-red', 'Invalid email')}</td></tr>${team ? `<tr><td class="tnum">5</td><td>Riya Kapoor</td><td class="xs">riya.kapoor@westbridge.edu</td><td class="xs muted">(empty)</td><td>${B('s-red', 'Team name missing')}</td>` : ''}</tr>
          </tbody></table></div>
          <div class="row mt3" style="justify-content:flex-end"><button type="button" class="btn p" data-a="noop" aria-disabled="true" data-why="Not available in the wireframe. Import is shown for review only.">Import 1 student</button></div></div>
      </div><div class="col"><div class="card"><h2 class="h3">Rules</h2><ul class="xs" style="margin:6px 0 0 18px;padding:0">
        <li>One row per student. The header row must match the template.</li><li>Email must be unique. A student already in the system is linked, not duplicated.</li>
        ${team ? `<li>A student can be in only one team per event (D02).</li><li>Team size must be ${e.teamMin} to ${e.teamMax}. Each team needs exactly one row with team_lead = Yes.</li><li>Students who are not in the list can register themselves only if self-registration is on in the event settings (currently ${e.selfReg ? 'on' : 'off'}).</li>` : '<li>Each student is an individual entry and their own lead.</li>'}
        <li>Nobody is emailed until you confirm the import.</li></ul></div>
        <div class="card"><h2 class="h3">After import</h2><p class="xs mt1">Each student receives a sign-in link by email through ${esc(CMS.MAIL)}, then completes their profile. Students with a PlacementHub account sign in with it.</p></div></div></div>`
    };
  });
  route(/^\/e\/(?<ev>e\d+)\/sessions$/, p => CMS.orgPresentations(p));

  /* ================= Judge pool (judges stay in the system across events) ================= */
  function vacancies() { return db.events.filter(e => e.status === 'live' && judgesOf(e.id).length < (e.judgesNeeded || 1)); }
  route(/^\/colleges$/, () => CMS.collegesPage('org'));
  route(/^\/judges$/, () => {
    const js = db.users.filter(u => u.role === 'judge'), vac = vacancies();
    const past = u => db.events.filter(e => (u.events || []).includes(e.id) && ['evaluation_closed', 'disclosed'].includes(e.status));
    const curr = u => db.events.filter(e => (u.events || []).includes(e.id) && !['evaluation_closed', 'disclosed'].includes(e.status));
    return {
      nav: 'judges', crumbs: [['Judges']],
      html: `<div class="ph"><div><h1>Judges</h1><p>Judges stay in the system after an event ends, so you can contact them again. Events with open judging places are shown to judges, who can pick one.</p></div></div>
      <h2 class="h3" style="margin-bottom:8px">Open judging places</h2>
      ${vac.length ? `<div class="tbl"><table class="t"><thead><tr><th>Event</th><th>Judges</th><th>Open</th><th><span class="sr-only">Action</span></th></tr></thead><tbody>${vac.map(e => `<tr><td><b>${esc(e.name)}</b></td><td class="xs">${judgesOf(e.id).map(u => esc(u.name)).join(', ') || 'None yet'}</td><td>${B('s-warn', (e.judgesNeeded - judgesOf(e.id).length) + ' of ' + e.judgesNeeded)}</td><td class="right"><a class="btn g sm" href="#/e/${e.id}/settings">Change number</a></td></tr>`).join('')}</tbody></table></div>`
        : '<p class="xs muted">Every live event has the judges it needs.</p>'}
      <h2 class="h3 mt6" style="margin-bottom:8px">All judges</h2>` +
        table('jpool', {
          noun: 'judges', key: r => r.id, name: r => r.name, rows: js, search: r => r.name + ' ' + (r.org || ''), ph: 'Search name or organisation', sort: 'name',
          filters: [{ key: 'st', label: 'Status', options: ['active', 'invited', 'disabled'], get: r => r.status }],
          cols: [
            { key: 'name', label: 'Judge', sort: r => r.name.replace(/^Dr\.\s*/, ''), render: r => `<b>${esc(r.name)}</b><div class="sub">${esc(r.org || '')}</div>` },
            { key: 'cur', label: 'Current events', render: r => `<span class="xs">${curr(r).map(e => esc(e.name)).join(', ') || 'None'}</span>` },
            { key: 'past', label: 'Past events', sort: r => past(r).length, render: r => `<span class="xs">${past(r).map(e => esc(e.name)).join(', ') || 'None'}</span>` },
            { key: 'st', label: 'Status', sort: r => r.status, render: r => B(r.status === 'active' ? 's-ok' : r.status === 'invited' ? 's-warn' : 's-pend', r.status[0].toUpperCase() + r.status.slice(1)) },
            { key: 'act', label: '', render: r => `<div class="acts"><button type="button" class="btn o sm" data-a="msgJudge" data-x="${r.id}"${dis(r.status === 'disabled' ? 'This account is disabled.' : '')}>Message</button><button type="button" class="btn g sm" data-a="assignJudge" data-x="${r.id}"${dis(r.status === 'disabled' ? 'This account is disabled.' : '')}>Assign to events</button></div>` }]
        }) + (() => { const fac = db.users.filter(u => u.role === 'faculty'), evs = db.events.filter(e => !['evaluation_closed', 'disclosed'].includes(e.status));
        return `<h2 class="h3 mt6" style="margin-bottom:8px">Faculty with a judge role</h2><p class="xs muted" style="margin-bottom:8px">Turn on a judge role to let a faculty member score the final stage of an event. They then use the same screens as any judge.</p>
        <div class="tbl"><div class="tscroll"><table class="t"><thead><tr><th>Faculty</th>${evs.map(e => `<th>${esc(e.name)}</th>`).join('')}</tr></thead><tbody>${fac.map(u => `<tr><td><b>${esc(u.name)}</b><div class="sub">${esc(u.college || '')}</div></td>${evs.map(e => { const on = (u.judging || []).includes(e.id); return `<td><span class="row">${sw(on, `data-a="facJudge" data-x="${u.id}|${e.id}"`, `Judge role for ${u.name} in ${e.name}`)}<span class="xs">${on ? 'Judge' : e.faculty.includes(u.id) ? 'Faculty' : 'No'}</span></span></td>`; }).join('')}</tr>`).join('')}</tbody></table></div></div>`; })() + `<p class="note mt3">New judge accounts are created by the SuperAdmin. A faculty member judging an event of another college is set up the same way and works like any other judge.</p>`
    };
  });

  /* ================= Organiser account settings (feature switches) ================= */
  route(/^\/settings$/, () => {
    const o = db.orgSettings[me().id] || {}, g = db.google;
    const row = (k, title, desc) => `<div class="row between" style="padding:12px 0;border-bottom:1px solid hsl(var(--border))"><div><div class="m">${title}</div><div class="xs muted">${desc}</div></div><span class="row">${sw(!!o[k], `data-a="acctToggle" data-x="${k}"`, title)}<span class="xs">${o[k] ? 'On' : 'Off'}</span></span></div>`;
    return {
      nav: 'acct', crumbs: [['Account settings']],
      html: `<div class="ph"><div><h1>Account settings</h1><p>Features for your organiser account. They are off by default, so nothing is exposed to participants until you are ready.</p></div></div>
      <div class="grid2"><section class="card"><h2 class="h3">Features</h2>
        ${row('certificates', 'Certificate downloads', 'Participants can download a certificate from the Results page once results are disclosed.')}
        ${row('exports', 'Data exports', 'Show Export buttons for team, event and student profile data. Off by default to keep personal data inside the system. The PlacementHub export on the Teams page is always available to you.')}
        ${row('consent', 'Consent for social posts', 'Ask participants for consent before they are named in LinkedIn or Instagram posts. Useful for events outside India.')}
        ${row('pan', 'PAN for prize payouts', 'Ask winning teams for a PAN along with the Google Pay number. Off for now; turn it on only if payouts need it.')}</section>
      <section class="card"><div class="row between"><h2 class="h3">Google Meet</h2>${g.connected ? B('s-ok', 'Connected') : B('s-pend', 'Not connected')}</div>
        <p class="xs mt1">${g.connected ? `Meet links and calendar invites for judge sessions are created in <b>${esc(g.account)}</b> (${esc(g.edition)}).` : 'Connect a Google account so the system can create Meet links and calendar invites for judge sessions. A free Google account works.'}</p>
        <p class="xs mt2">Meetings are set to Trusted access: the judge and team members are invited through Google Calendar and join without waiting to be let in.</p>
        ${/free/i.test(g.edition || '') || !g.connected ? '<p class="xs mt2 muted">With a free account, calls with 3 or more people end after 60 minutes and recording is not available. A Google Workspace account removes these limits.</p>' : ''}
        <button type="button" class="btn ${g.connected ? 'o' : 'p'} sm mt3" data-a="googleToggle">${g.connected ? 'Disconnect' : 'Connect Google account'}</button><p class="note mt3">Simulated: in the product you sign in with Google and allow the system to create meetings and calendar events.</p></section></div>`
    };
  });

  /* ================= Actions ================= */
  const findFile = k => { const [sid, ...rest] = k.split('|'), nm = rest.join('|'), s = db.submissions.find(x => x.id === sid); return { s, f: s && s.files.find(f => f.name === nm) }; };
  const clip = (txt, msg) => { (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => toast(msg), () => toast('Copy is not available here. Select the text and copy it.')); };
  function postDialog(e, x) {
    const occ = occasions(e);
    modal({ title: x ? 'Regenerate post draft' : 'Generate a social post draft', sub: 'AI writes a first draft from the event data. You can edit it before copying. Nothing is posted automatically.', ok: x ? 'Regenerate' : 'Generate draft', wide: true,
      body: F('Platform', 'platform', { type: 'select', options: ['LinkedIn', 'Instagram'], value: x ? (x.platform || 'LinkedIn') : 'LinkedIn', help: 'Instagram drafts are shorter, with emoji, more hashtags and a suggested line of text for the image.' }) + F('What is the post about?', 'occ', { type: 'select', req: true, value: x ? x.occ : '', options: [['', 'Choose']].concat(occ.map(o => [o.k, o.label + (o.why ? ' (not available yet)' : ''), !!o.why])), help: occ.find(o => o.why) ? occ.find(o => o.why).why : 'Any milestone, its results, or the winners.' }) +
        `<div class="grid2">${F('Tone', 'tone', { type: 'select', options: ['Professional', 'Celebratory'], value: x ? x.tone : 'Professional' })}${F('Length', 'length', { type: 'select', options: ['Standard', 'Short'], value: x ? x.length : 'Standard' })}</div>
        <div class="col"><label class="chk"><input type="checkbox" name="hashtags"${!x || x.o.hashtags ? ' checked' : ''}> Add hashtags</label><label class="chk"><input type="checkbox" name="sponsor"${!x || x.o.sponsor ? ' checked' : ''}> Thank the sponsor</label><label class="chk"><input type="checkbox" name="members"${x && x.o.members ? ' checked' : ''}> Name team members${CMS.FEAT('consent') ? ' (only those who gave consent)' : ''}</label></div>`,
      onOk: (v, f) => {
        if (!v.occ) { fieldError(f, 'occ', 'Choose what the post is about.'); return false; }
        const o = { hashtags: v.hashtags, sponsor: v.sponsor, members: v.members, tone: v.tone, length: v.length, platform: v.platform };
        const label = occ.find(y => y.k === v.occ).label, text = makePost(e, v.occ, o);
        const image = v.platform === 'Instagram' ? imageText(e, v.occ) : '';
        if (x) Object.assign(x, { occ: v.occ, title: label, tone: v.tone, length: v.length, o, text, platform: v.platform, image, at: stamp() });
        else db.posts.push({ id: nid('lp'), ev: e.id, occ: v.occ, title: label, tone: v.tone, length: v.length, o, text, platform: v.platform, image, status: 'Draft', at: stamp(), by: me().id });
        log(x ? 'Regenerated ' + v.platform + ' draft' : 'Generated ' + v.platform + ' draft', label, db.integrations.aiProvider, e.id); commit('Draft ready. Review and edit it before posting.');
      } });
  }
  const actions = {
    aiSum: x => { const { s, f } = findFile(x); if (!f || UI.busy) return; UI.busy = x; render();
      setTimeout(() => { db.summaries[x] = makeSummary(s, f); UI.busy = null; UI.open['sum' + x] = true; log('Generated AI summary', f.name, team(s.team).name + ' · ' + db.integrations.aiProvider, msById(s.ms).ev); commit('Summary generated for ' + f.name); }, 700); },
    aiCopy: x => { const sm = db.summaries[x]; clip(sm.gist + '\n- ' + sm.points.join('\n- '), 'Summary copied'); },
    newPost: x => postDialog(evt(x)),
    regenPost: x => { const p = db.posts.find(y => y.id === x); postDialog(evt(p.ev), p); },
    postEdit: (x, el) => { const p = db.posts.find(y => y.id === x); p.text = el.value; save(); toast('Draft saved'); },
    copyPost: x => { const el = $('#pt-' + x), p = db.posts.find(y => y.id === x); clip(el ? el.value : p.text, 'Post copied. Paste it into ' + (p.platform || 'LinkedIn') + '.'); },
    msgJudge: x => A.msgOnly(x),
    postedPost: x => { const p = db.posts.find(y => y.id === x), el = $('#pt-' + x); if (el) p.text = el.value; p.status = 'Posted'; log('Marked ' + (p.platform || 'LinkedIn') + ' post as posted', p.title, '', p.ev); commit('Marked as posted'); },
    delPost: x => { const p = db.posts.find(y => y.id === x); confirmBox({ title: 'Delete this draft?', ok: 'Delete draft', danger: true, onOk: () => withUndo(() => { db.posts = db.posts.filter(y => y !== p); }, 'Draft deleted') }); },
    newEvent: () => modal({ title: 'Create event', sub: 'The event is created as a draft. Participants cannot see it until you publish it.', ok: 'Create event', wide: true, body: eventForm(), onMount: bindMode,
      onOk: (v, f) => {
        if (!checkEvent(v, f)) return false;
        const id = 'e' + (++db.seq.ev), ind = v.mode === 'Individual';
        db.events.push({ id, name: v.name, status: 'draft', mode: v.mode, teamMin: ind ? 1 : +v.teamMin, teamMax: ind ? 1 : +v.teamMax, capacity: +v.capacity, judgesNeeded: Math.max(1, +v.judgesNeeded || 1), venues: [], prizes: { enabled: false, amounts: { Winner: 0, 'Runner-up': 0, Finalist: 0 } }, sponsor: v.sponsor, faculty: v.faculty, start: v.start, end: v.end, selfReg: !!v.selfReg, maxVersions: 3, completion: 'Organiser / sponsor', organiser: me().id, attrReq: Object.assign({}, DEFREQ), limits: { fileMB: 25, files: 10, links: 10 }, showScores: true, closure: [], desc: '', rubric: CRITERIA.map(c => c.slice()), rules: [], contact: { name: me().name, email: me().email, phone: '', hours: '' } });
        const sp = linkSponsor(evt(id));
        log('Created event', v.name, 'Draft' + (sp.length ? ' · sponsor ' + sp.map(u => u.name).join(', ') : ''), id); save(); location.hash = '#/e/' + id;
        toast('Event created as a draft. Add milestones, then publish it.' + (v.sponsor && !sp.length ? ` ${v.sponsor} has no sponsor account yet, so nobody from it can sign in to see the event.` : ''));
      } }),
    cloneEvent: x => { const s = evt(x); confirmBox({ title: `Clone ${s.name}?`, sub: 'Creates a new draft with the same settings, profile attributes and milestones. Teams, submissions and Q&A are not copied.', ok: 'Clone as draft',
      onOk: () => { const id = 'e' + (++db.seq.ev); let nm = 'Copy of ' + s.name, k = 2; while (db.events.some(e => e.name === nm)) nm = 'Copy of ' + s.name + ' (' + k++ + ')';
        db.events.push(Object.assign(JSON.parse(JSON.stringify(s)), { id, name: nm, status: 'draft', closure: [] }));
        msOf(s.id).forEach(m => db.milestones.push(Object.assign({}, m, { id: nid('m'), ev: id })));
        linkSponsor(evt(id)); log('Cloned event', nm, 'From ' + s.name, id); save(); location.hash = '#/e/' + id; toast('Draft created from ' + s.name); } }); },
    publish: x => { const e = evt(x), why = publishWhy(e); if (why) return alertBox('Not ready to publish', esc(why));
      const listed = participantsOf(e.id).length, sp = sponsorAccounts(e.sponsor || '');
      confirmBox({ title: `Publish ${e.name}?`, sub: 'The event becomes Live.', ok: 'Publish event',
        body: `<div class="tbl"><table class="t"><tbody><tr><td class="xs">Students from the college list</td><td class="right tnum b">${listed}</td></tr><tr><td class="xs">Milestones</td><td class="right tnum b">${msOf(e.id).length}</td></tr><tr><td class="xs">Sponsor who will see it</td><td class="right xs">${sp.length ? esc(sp.map(u => u.name).join(', ')) : e.sponsor ? esc(e.sponsor) + ' (no sponsor account)' : 'None'}</td></tr></tbody></table></div>
          <label class="chk mt3"><input type="checkbox" name="selfReg"${e.selfReg ? ' checked' : ''}> Students can register themselves for this event</label>
          <div class="help">${listed ? 'Imported students see the event either way.' : 'No students are imported yet. Leave this on, or import the college list on the Teams page, otherwise no student can see the event.'}</div>`,
      onOk: v => { e.selfReg = !!v.selfReg; e.status = 'live'; linkSponsor(e); if (sp.length) notify(sp.map(u => u.id), { ev: e.id, type: 'system', title: `${e.name} is live`, body: 'You can follow it as the sponsor.', hash: '#/e/' + e.id }); notify(db.users.filter(u => u.role === 'participant').map(u => u.id), { ev: e.id, type: 'system', title: 'New event open to join', body: `${e.name}. ${e.mode === 'Team' ? 'Team' : 'Individual'} entry.`, hash: '#/' }); log('Published event', e.name, e.selfReg ? 'Self-registration on' : 'College list only', e.id); commit(e.selfReg || listed ? 'Published. Participants were notified.' : 'Published. Import the college list on the Teams page so students can see it.'); } }); },
    saveGeneral: x => {
      const e = evt(x), f = $('#genForm'); $$('[data-err]', f).forEach(n => n.remove()); $$('.err', f).forEach(n => n.classList.remove('err'));
      const v = Object.assign({}, { mode: e.mode }, (() => { const o = {}; $$('[name]', f).forEach(el => { if (el.disabled) return; if (el.type === 'checkbox') { (o[el.name] = o[el.name] || []); if (el.checked) o[el.name].push(el.value); } else o[el.name] = el.value.trim(); }); return o; })());
      if (!checkEvent(v, f, e)) { toast('Fix the highlighted fields.'); return; }
      Object.assign(e, { name: v.name, capacity: +v.capacity, judgesNeeded: Math.max(1, +v.judgesNeeded || 1), start: v.start, end: v.end, sponsor: v.sponsor, faculty: v.faculty || [], completion: v.completion, desc: v.desc }); linkSponsor(e);
      if (!teamsOf(e.id).length) { e.mode = v.mode; e.teamMin = v.mode === 'Individual' ? 1 : +v.teamMin; e.teamMax = v.mode === 'Individual' ? 1 : +v.teamMax; }
      else if (v.teamMin) { e.teamMin = +v.teamMin; e.teamMax = +v.teamMax; }
      log('Updated event settings', e.name, 'General', e.id); commit('Settings saved');
    },
    attrReq: x => { const [ev, k] = x.split('|'), e = evt(ev), a = db.attrs.find(y => y.key === k); e.attrReq[k] = !e.attrReq[k];
      const blocked = teamsOf(e.id).filter(t => t.status === 'active' && gaps(t).length).length;
      log('Changed profile attribute', a.label, e.attrReq[k] ? 'Mandatory' : 'Optional', e.id);
      commit(`${a.label} is now ${e.attrReq[k] ? 'mandatory' : 'optional'}. ${plural(blocked, 'active team')} ${blocked === 1 ? 'has' : 'have'} incomplete profiles.`); },
    addRule: x => ruleDialog(evt(x)),
    editRule: x => { const [ev, id] = x.split('|'), e = evt(ev); ruleDialog(e, e.rules.find(r => r.id === id)); },
    delRule: x => { const [ev, id] = x.split('|'), e = evt(ev), r = e.rules.find(y => y.id === id); confirmBox({ title: `Remove the rule "${esc(r.title)}"?`, ok: 'Remove rule', danger: true, onOk: () => withUndo(() => { e.rules = e.rules.filter(y => y !== r); log('Removed rule', r.title, '', e.id); }, 'Rule removed') }); },
    moveRule: x => { const [ev, i, d] = x.split('|'), e = evt(ev), a = +i, b = a + +d; [e.rules[a], e.rules[b]] = [e.rules[b], e.rules[a]]; commit('Rule moved'); },
    saveContact: x => { const e = evt(x), f = $('#ctForm'); $$('[data-err]', f).forEach(n => n.remove()); $$('.err', f).forEach(n => n.classList.remove('err'));
      const v = k => $(`[name=${k}]`, f).value.trim(), c = { name: v('cname'), email: v('cemail'), phone: v('cphone').replace(/[\s-]/g, ''), hours: v('chours') }; let ok = true;
      if (!c.name) { fieldError(f, 'cname', 'Enter a name.'); ok = false; } if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) { fieldError(f, 'cemail', 'Enter a valid email address.'); ok = false; } if (c.phone && !/^[6-9]\d{9}$/.test(c.phone)) { fieldError(f, 'cphone', 'Enter a 10-digit mobile number.'); ok = false; }
      if (!ok) { toast('Fix the highlighted fields.'); return; } e.contact = c; log('Changed participant contact', e.name, c.email, e.id); commit('Contact saved'); },
    setJudge: (x, el) => { const [mid, tid] = x.split('|'), m = msById(mid), t = team(tid), old = (db.assign[mid] || {})[tid]; db.assign[mid] = db.assign[mid] || {};
      if (el.value) db.assign[mid][tid] = el.value; else delete db.assign[mid][tid];
      if (finalsStarted(m)) { if (el.value) notify([el.value], { ev: m.ev, type: 'deadline', title: `New team to evaluate: ${t.name}`, body: evt(m.ev).name, hash: '#/' }); if (old && old !== el.value) notify([old], { ev: m.ev, type: 'system', title: `${t.name} was given to another judge`, body: evt(m.ev).name, hash: '#/' }); }
      log('Set judge for team', t.name, el.value ? user(el.value).name : 'None', m.ev); commit(el.value ? `${user(el.value).name} judges ${t.name}` : `${t.name} has no judge`); },
    autoAssign: x => { const m = msById(x), e = evt(m.ev), js = judgesOf(e.id), ents = (m.teamSubmits ? teamsOf(e.id).filter(t => latest(t, m)) : teamsOf(e.id).filter(t => t.status === 'active')), free = ents.filter(t => !finalJudge(m, t));
      if (!free.length) return alertBox('Every team has a judge', 'Change a team\'s judge in the table if needed.');
      const load = {}; js.forEach(u => load[u.id] = ents.filter(t => finalJudge(m, t) === u.id).length); db.assign[m.id] = db.assign[m.id] || {};
      free.forEach(t => { const u = js.slice().sort((a, b) => load[a.id] - load[b.id])[0]; db.assign[m.id][t.id] = u.id; load[u.id]++; });
      log('Shared teams among judges', `M${m.seq} · ${m.name}`, plural(free.length, 'team'), e.id); commit(`${plural(free.length, 'team')} shared among ${plural(js.length, 'judge')}`); },
    startFinals: x => { const m = msById(x), e = evt(m.ev), ents = (m.teamSubmits ? teamsOf(e.id).filter(t => latest(t, m)) : teamsOf(e.id).filter(t => t.status === 'active')), none = ents.filter(t => !finalJudge(m, t));
      confirmBox({ title: `Start the finals for ${e.name}?`, sub: `${ents.length - none.length} of ${plural(ents.length, 'team')} have a judge.${none.length ? ' Teams without a judge are not evaluated until you give them one.' : ''} Each judge is emailed and sees only their own teams.`, ok: 'Start the finals',
        onOk: () => { db.finals[m.id] = stamp(); const by = {}; ents.forEach(t => { const j = finalJudge(m, t); if (j) by[j] = (by[j] || 0) + 1; });
          Object.entries(by).forEach(([j, n]) => notify([j], { ev: e.id, type: 'deadline', title: `The finals have started: ${e.name}`, body: `${plural(n, 'team')} to evaluate. You see only the teams given to you.`, hash: '#/' }));
          log('Started the finals', `${e.name} · M${m.seq}`, plural(Object.keys(by).length, 'judge') + ' emailed', e.id); commit(`Finals started. ${plural(Object.keys(by).length, 'judge')} emailed.`); } }); },
    saveLimits: x => { const e = evt(x), f = $('#limForm'), v = {}; $$('[name]', f).forEach(el => v[el.name] = +el.value);
      if (!(v.fileMB >= 1 && v.fileMB <= 5120 && v.files >= 1 && v.files <= 50 && v.links >= 0 && v.links <= 50)) { toast('Enter limits within the allowed ranges.'); return; }
      e.limits = v; log('Changed upload limits', e.name, `${v.fileMB} MB, ${v.files} files, ${v.links} links`, e.id); commit('Upload limits saved'); },
    selfRegToggle: x => { const e = evt(x); e.selfReg = !e.selfReg; log('Changed registration', e.name, e.selfReg ? 'Students can register themselves' : 'College list only', e.id); commit(e.selfReg ? 'Students can now register themselves' : 'Self-registration turned off'); },
    addCrit: x => critDialog(evt(x)),
    editCrit: x => { const [ev, i] = x.split('|'); critDialog(evt(ev), +i); },
    delCrit: x => { const [ev, i] = x.split('|'), e = evt(ev), c = e.rubric[+i]; confirmBox({ title: `Remove "${esc(c[1])}" from the rubric?`, ok: 'Remove', danger: true, onOk: () => { e.rubric.splice(+i, 1); log('Removed rubric criterion', c[1], '', e.id); commit('Criterion removed'); } }); },
    newMs: x => { const e = evt(x); modal({ title: 'Add milestone', sub: `Becomes milestone ${msOf(e.id).length + 1}. It is the last milestone until you add another.`, ok: 'Add milestone', wide: true, body: msForm(null, e),
      onOk: (v, f) => { if (!checkMs(v, f, e)) return false; const seq = msOf(e.id).length + 1;
        db.milestones.push({ id: nid('m'), ev: e.id, seq, name: v.name, opens: fromInput(v.opens), deadline: fromInput(v.deadline), qa: v.qa, gonogo: v.gonogo, teamSubmits: v.teamSubmits, accepts: v.accepts.length ? v.accepts : ['Text'], instructions: v.instructions, presentation: v.presentation, uploadNames: (v.uploadNames || '').split(',').map(x => x.trim()).filter(Boolean).slice(0, 10) });
        log('Added milestone', `M${seq} · ${v.name}`, v.qa ? 'Q&A on' : 'Q&A off', e.id); commit(`Milestone ${seq} added.` + (e.status === 'draft' && !publishWhy(e) ? ' When the milestones are ready, publish the event from the banner above.' : '')); } }); },
    editMs: x => { const m = msById(x), e = evt(m.ev); modal({ title: `Edit milestone ${m.seq}`, sub: esc(m.name), ok: 'Save milestone', wide: true, sheet: true, body: msForm(m, e),
      onOk: (v, f) => { if (!checkMs(v, f, e, m)) return false;
        const turnOff = m.qa && !v.qa && db.tickets.some(k => k.ms === m.id);
        Object.assign(m, { name: v.name, opens: fromInput(v.opens), deadline: fromInput(v.deadline), qa: v.qa, gonogo: v.gonogo, teamSubmits: v.teamSubmits, accepts: v.accepts.length ? v.accepts : m.accepts, instructions: v.instructions, presentation: v.presentation, uploadNames: (v.uploadNames || '').split(',').map(x => x.trim()).filter(Boolean).slice(0, 10) });
        log('Edited milestone', `M${m.seq} · ${m.name}`, 'Deadline ' + fmt(m.deadline), e.id); commit(turnOff ? 'Milestone saved. Existing tickets are now read-only.' : 'Milestone saved'); } }); },
    delMs: x => { const m = msById(x); confirmBox({ title: `Delete milestone ${m.seq}?`, sub: esc(m.name) + '. Later milestones move up one place.', ok: 'Delete milestone', danger: true,
      onOk: () => withUndo(() => { db.milestones = db.milestones.filter(y => y !== m); msOf(m.ev).forEach((y, i) => y.seq = i + 1); log('Deleted milestone', m.name, '', m.ev); }, 'Milestone deleted') }); },
    toggleQa: x => { const m = msById(x), n = db.tickets.filter(k => k.ms === m.id).length;
      const go = () => { m.qa = !m.qa; log(m.qa ? 'Turned Q&A on' : 'Turned Q&A off', `M${m.seq} · ${m.name}`, '', m.ev); commit(m.qa ? `Q&A is on for milestone ${m.seq}` : `Q&A is off for milestone ${m.seq}. There are no questions and answers for it.`); };
      if (m.qa && n) confirmBox({ title: `Turn off Q&A for milestone ${m.seq}?`, sub: `${plural(n, 'existing ticket')} will become read-only. Nothing is deleted.`, ok: 'Turn off Q&A', onOk: go }); else go(); },
    teamTab: x => { const [tid, v] = x.split('|'); const s = tstate(tid); if (s) { s.f.status = v; s.sel.clear(); } render(); },
    exportTeams: x => { const e = evt(x); log('Exported teams', e.name, 'CSV', e.id); notify([me().id], { ev: x, type: 'system', title: 'Export ready', body: `${e.name} · teams.csv (${plural(teamsOf(x).length, 'row')}) is ready to download.`, hash: '#/e/' + x + '/teams' }); commit('Export prepared. Check your notifications.'); },
    remind: x => { const m = msById(x), e = evt(m.ev); remindTeams(e, teamsOf(e.id).filter(t => t.status === 'active' && !latest(t, m)), m); },
    closeTeam: x => closeTeams([x]),
    keepOpen: x => { const t = team(x), e = evt(t.ev); const missed = msOf(e.id).find(m => m.teamSubmits && msState(m) === 'completed' && !latest(t, m));
      confirmBox({ title: `Keep ${t.name} open?`, sub: missed ? `The team can still submit milestone ${missed.seq} late. It is marked as late for judges.` : 'The team returns to Active.', ok: 'Keep open',
        onOk: () => withUndo(() => { t.status = 'active'; if (missed) t.lateOk = (t.lateOk || []).concat(missed.id); notify(t.members, { ev: e.id, type: 'delay', title: 'The organiser kept your team open', body: missed ? `You can still submit ${missed.name}. It will be marked late.` : 'Your team is active again.', hash: '#/e/' + e.id }); log('Kept team open', t.name, missed ? 'Late submission allowed for M' + missed.seq : '', e.id); }, `${t.name} kept open`) }); },
    reopenTeam: x => { const t = team(x); confirmBox({ title: `Reopen participation for ${t.name}?`, ok: 'Reopen', onOk: () => withUndo(() => { t.status = 'active'; t.closedReason = ''; notify(t.members, { ev: t.ev, type: 'delay', title: 'Your participation was reopened', body: evt(t.ev).name + ' · ' + t.name, hash: '#/e/' + t.ev }); log('Reopened participation', t.name, '', t.ev); }, 'Participation reopened for ' + t.name) }); },
    approveTopic: x => { const t = team(x); confirmBox({ title: `Approve the topic for ${t.name}?`, sub: `"${esc(t.topic)}"`, ok: 'Approve topic',
      onOk: () => { t.topicStatus = 'approved'; t.topicFlag = null; t.history.push({ at: stamp(), from: t.topic, to: t.topic, appliedBy: me().id, state: 'approved' });
        notify(t.members, { ev: t.ev, type: 'topic', title: 'Your topic was approved', body: `${t.name} · ${t.topic}`, hash: '#/e/' + t.ev + '/team' }); log('Approved topic', t.name, t.topic, t.ev); commit(`Topic approved. ${t.name} was notified.`); } }); },
    topicFlag: x => { const t = team(x);
      if (t.topicStatus === 'change') return confirmBox({ title: `Clear the change flag for ${t.name}?`, sub: 'The current topic is kept and marked approved.', ok: 'Clear flag',
        onOk: () => { t.topicStatus = 'approved'; t.topicFlag = null; t.history.push({ at: stamp(), from: t.topic, to: t.topic, appliedBy: me().id, state: 'approved' }); log('Cleared topic change flag', t.name, '', t.ev); commit('Flag cleared. The topic is approved.'); } });
      modal({ title: `Topic needs a change: ${t.name}`, sub: `Current topic: "${esc(t.topic)}". The team is emailed through ${esc(CMS.MAIL)} with your reason.`, ok: 'Mark and email the team', danger: true,
        body: F('Reason', 'reason', { type: 'select', req: true, options: [['', 'Choose'], 'Outside the scope of the event', 'Not related to the environment theme', 'Not related to the AI theme', 'Too close to another team\'s topic', 'Other'] }) + F('Note to the team', 'note', { type: 'textarea', opt: true, ph: 'What the corrected topic should cover' }),
        onOk: (v, f) => { if (!v.reason) { fieldError(f, 'reason', 'Choose a reason.'); return false; } const why = v.reason + (v.note ? '. ' + v.note : '');
          t.topicStatus = 'change'; t.topicFlag = { reason: why, by: me().id, at: stamp() }; t.history.push({ at: stamp(), from: t.topic, to: t.topic, appliedBy: me().id, state: 'flagged', note: why });
          notify(t.members, { ev: t.ev, type: 'topic', title: 'Your topic needs a change', body: `${t.name}: ${why}. Send the corrected topic to the organiser by email or Messages.`, hash: '#/e/' + t.ev + '/team' });
          log('Marked topic as needing a change', t.name, why, t.ev); commit(`${t.name} was emailed with the reason.`); } }); },
    fixTopic: x => { const t = team(x); modal({ title: `Enter the corrected topic for ${t.name}`, sub: 'Use the topic the team sent you by email or Messages. The team name stays the same.', ok: 'Save and approve',
      body: F('Corrected topic', 'topic', { req: true, value: t.topic, attrs: 'maxlength="120"' }),
      onOk: (v, f) => { if (!v.topic || v.topic === t.topic) { fieldError(f, 'topic', 'Enter the new topic.'); return false; }
        t.history.push({ at: stamp(), from: t.topic, to: v.topic, appliedBy: me().id, state: 'corrected' }); t.topic = v.topic; t.topicStatus = 'approved'; t.topicFlag = null;
        notify(t.members, { ev: t.ev, type: 'topic', title: 'Your corrected topic was approved', body: `${t.name} · ${v.topic}`, hash: '#/e/' + t.ev + '/team' }); log('Entered corrected topic', t.name, v.topic, t.ev); commit(`Topic updated and approved for ${t.name}.`); } }); },
    exportPH: x => { const e = evt(x), n = participantsOf(e.id).length; log('Exported for PlacementHub', e.name, plural(n, 'student'), e.id); notify([me().id], { ev: x, type: 'system', title: 'PlacementHub export ready', body: `${e.name} · placementhub-import.csv (${plural(n, 'student')}). Import it in PlacementHub. Nothing is sent automatically.`, hash: '#/e/' + x + '/teams' }); commit('PlacementHub file prepared. Check your notifications.'); },
    qaStatus: (x, el) => { UI.tab['qas' + x] = el.value; render(); },
    expandAll: x => { (x ? x.split(',') : []).forEach(id => UI.open[id] = true); render(); },
    newTicket: x => { const e = evt(x), cur = UI.tab['qa' + x];
      const teamsOk = teamsOf(e.id).filter(t => t.status === 'active').sort((a, b) => a.name.localeCompare(b.name));
      modal({ title: 'New ticket', sub: 'The team is notified by email and in the app. Any team member can reply.', ok: 'Create ticket', wide: true,
        body: F('Milestone', 'ms', { type: 'select', req: true, value: cur, options: msOf(e.id).map(m => [m.id, `M${m.seq} · ${m.name}${m.qa ? '' : ' · Q&A off'}`, !m.qa]), help: 'Only milestones with Q&A on can be chosen.' }) +
          F(e.mode === 'Team' ? 'Team' : 'Entrant', 'team', { type: 'select', req: true, options: [['', 'Choose']].concat(teamsOk.map(t => [t.id, t.name])) }) +
          F('Subject', 'subject', { req: true, ph: 'Short summary of the question' }) + F('Question', 'text', { type: 'textarea', req: true, rows: 4 }),
        onOk: (v, f) => { let ok = true; if (!v.ms || !msById(v.ms).qa) { fieldError(f, 'ms', 'Choose a milestone with Q&A on.'); ok = false; } if (!v.team) { fieldError(f, 'team', 'Choose who the question is for.'); ok = false; } if (!v.subject) { fieldError(f, 'subject', 'Enter a subject.'); ok = false; } if (!v.text) { fieldError(f, 'text', 'Write the question.'); ok = false; } if (!ok) return false;
          const id = 'Q-' + String(++db.seq.ticket).padStart(3, '0'), t = team(v.team), at = stamp();
          db.tickets.push({ id, ev: e.id, team: t.id, ms: v.ms, subject: v.subject, status: 'Awaiting team', created: at, msgs: [{ by: me().id, at, text: v.text }] });
          notify(t.members, { ev: e.id, type: 'qa', title: `New question ${id} from the organiser`, body: v.subject + '. Any team member can reply.', hash: '#/e/' + e.id + '/qa' });
          log('Created ticket', id + ' · ' + t.name, v.subject, e.id); UI.open[id] = true; UI.tab['qa' + e.id] = v.ms; commit(`Ticket ${id} created. ${t.name} was notified.`); } }); },
    decide: (x, el) => { const [mid, tid] = x.split('|'), m = msById(mid), t = team(tid), k = dKey(m, t); if (el.value) db.decisions[k] = el.value; else delete db.decisions[k]; log('Recorded decision', `${t.name} · M${m.seq}`, el.value || 'Cleared', m.ev); commit(`${t.name}: ${el.value || 'decision cleared'}`); },
    publishMs: x => { const m = msById(x), e = evt(m.ev), ent = teamsOf(e.id).filter(t => latest(t, m)), und = ent.filter(t => !decision(m, t));
      if (und.length) return alertBox('Some teams have no decision', `Record Go or No-Go for ${und.map(t => esc(t.name)).join(', ')} before publishing.`);
      const no = ent.filter(t => decision(m, t) === 'No-Go');
      confirmBox({ title: `Publish Go / No-Go results for milestone ${m.seq}?`, sub: `${ent.length - no.length} Go, ${no.length} No-Go. Go teams move to ${(msOf(e.id).find(y => y.seq === m.seq + 1) || {}).name ? 'milestone ' + (m.seq + 1) + ' · ' + esc(msOf(e.id).find(y => y.seq === m.seq + 1).name) : 'the next stage'} together; it stays locked for every team until you publish. No-Go teams are removed from later milestones. Every team is notified now.`, ok: 'Publish results',
        onOk: () => { db.published[e.id + '|' + m.id] = stamp(); ent.forEach(t => { const d = decision(m, t); if (d === 'No-Go') t.status = 'eliminated'; notify(t.members, { ev: e.id, type: 'result', title: `${m.name} result: ${d}`, body: d === 'Go' ? `${t.name} has progressed to the next stage.` : `${t.name} did not progress. Feedback from judges is available.`, hash: '#/e/' + e.id + '/results' }); });
          log('Published Go / No-Go results', `Milestone ${m.seq} · ${m.name}`, plural(no.length, 'team') + ' eliminated', e.id); commit('Results published. Teams were notified.'); } }); },
    orgReview: x => { const [mid, tid] = x.split('|'), m = msById(mid), t = team(tid), e = evt(m.ev); let v = db.evals.find(y => y.ms === m.id && y.team === t.id && y.org);
      modal({ title: `Review: ${t.name} · milestone ${m.seq}`, sub: 'No rubric for this milestone. The team sees the feedback as soon as you save it.', ok: 'Save feedback', wide: true,
        body: F('Feedback to the team', 'external', { type: 'textarea', req: true, rows: 4, value: v && v.external, ph: 'What works, what to improve before the next stage' }) + F('Internal note (only you, admins and judges)', 'internal', { type: 'textarea', opt: true, rows: 2, value: v && v.internal }),
        onOk: (val, f) => { if (!val.external) { fieldError(f, 'external', 'Write feedback for the team.'); return false; }
          const first = !v; if (!v) { v = { id: nid('v'), judge: me().id, org: true, team: t.id, ms: m.id, scores: {}, rec: '', docs: [], status: 'submitted' }; db.evals.push(v); }
          Object.assign(v, { external: val.external, internal: val.internal, at: stamp(), status: 'submitted' });
          notify(t.members, { ev: e.id, type: 'result', title: first ? `Feedback from the organiser: ${m.name}` : `Feedback updated: ${m.name}`, body: t.name, hash: '#/e/' + e.id + '/results' });
          log(first ? 'Wrote review feedback' : 'Edited review feedback', `${t.name} · M${m.seq}`, '', e.id); commit(`Feedback saved. ${t.name} can see it now.`); } }); },
    viewEvals: x => { const [mid, tid] = x.split('|'), m = msById(mid), t = team(tid), v = evalsFor(m, t).filter(y => !y.org);
      modal({ title: `${t.name} · milestone ${m.seq}`, sub: 'All judge inputs. Internal feedback is never shown to teams.', ok: false, cancel: 'Close', wide: true,
        body: v.length ? v.map(x => `<div class="card mb2" style="margin-bottom:8px"><div class="row between"><b>${esc(user(x.judge).name)}</b>${x.status === 'submitted' ? B('s-ok', 'Submitted') : x.status === 'recused' ? B('s-pend', 'Recused') : B('s-pend', 'Draft')}</div>
          ${x.status === 'recused' ? `<div class="xs mt2">Declared a conflict: ${esc(x.internal)}</div>` : `<div class="row wrap g4 xs mt2">${rubricOf(m.ev).map(c => `<span>${esc(c[1])}: <b class="tnum">${x.scores[c[0]] === '' || x.scores[c[0]] == null ? '–' : x.scores[c[0]]}</b></span>`).join('')}${x.rec ? `<span>Recommendation: <b>${x.rec}</b></span>` : ''}</div>
          <div class="xs mt2"><span class="tag">Internal</span> ${esc(x.internal || 'None')}</div><div class="xs mt1"><span class="tag">External</span> ${esc(x.external || 'None')}</div>${x.docs.length ? `<div class="row wrap g2 mt2">${x.docs.map(d => `<span class="tag">${esc(d.name)} · ${d.vis}</span>`).join('')}</div>` : ''}`}</div>`).join('') : empty({ icon: 'clock', title: 'No judge inputs yet' }) }); },
    closeParticipants: x => { const e = evt(x); modal({ title: `Close ${e.name} for participants?`, sub: 'Stage 3 of 5. You can still add inputs to the last milestone afterwards.', ok: 'Close for participants', danger: true, confirmText: e.name,
      body: F('Closure notes', 'note', { type: 'textarea', req: true, help: 'Recorded in the audit log and shown to participants.' }) + F('Type the event name to confirm', 'confirm', { ph: e.name, attrs: 'autocomplete="off"' }),
      onOk: (v, f) => { if (!v.note) { fieldError(f, 'note', 'Add closure notes.'); return false; }
        e.status = 'participation_closed'; e.closure.push({ stage: 'participation_closed', by: me().id, at: stamp(), note: v.note });
        notify(participantsOf(e.id), { ev: e.id, type: 'closure', title: `${e.name} is closed for submissions`, body: 'You can still view your submissions and Q&A. Results will be shared by the organiser.', hash: '#/e/' + e.id });
        notify(judgesOf(e.id).map(u => u.id).concat(e.faculty), { ev: e.id, type: 'closure', title: `${e.name} closed for participants`, body: 'Judges and the organiser can still add inputs to the final stage.', hash: '#/' });
        log('Closed event for participants', e.name, v.note, e.id); commit('Closed for participants. Everyone was notified.'); } }); },
    closeEvaluation: x => { const e = evt(x); modal({ title: `Close evaluation for ${e.name}?`, sub: 'Stage 4 of 5. Judges and you can no longer change scores or results. Everything becomes read-only.', ok: 'Close evaluation', danger: true, body: F('Closure notes', 'note', { type: 'textarea', opt: true }),
      onOk: v => { e.status = 'evaluation_closed'; e.closure.push({ stage: 'evaluation_closed', by: me().id, at: stamp(), note: v.note });
        notify(judgesOf(e.id).map(u => u.id).concat(e.faculty), { ev: e.id, type: 'closure', title: `Evaluation closed: ${e.name}`, body: 'Scores and results are final. You can still view the event.', hash: '#/' });
        log('Closed evaluation', e.name, v.note, e.id); commit('Evaluation closed'); } }); },
    disclose: x => { const e = evt(x), last = msOf(e.id).slice(-1)[0]; modal({ title: `Disclose results for ${e.name}?`, sub: 'Stage 5 of 5. Results and external feedback are released to participants and faculty. This cannot be undone.', ok: 'Disclose results', danger: true, confirmText: e.name,
      body: F('Type the event name to confirm', 'confirm', { ph: e.name, attrs: 'autocomplete="off"' }),
      onOk: () => { e.status = 'disclosed'; e.closure.push({ stage: 'disclosed', by: me().id, at: stamp(), note: 'Results and external feedback released.' });
        if (last) db.published[e.id + '|' + last.id] = stamp();
        teamsOf(e.id).forEach(t => notify(t.members, { ev: e.id, type: 'result', title: `Results disclosed: ${e.name}`, body: last && decision(last, t) ? `${t.name}: ${decision(last, t)}. Feedback from judges is available.` : 'Results and feedback are available.', hash: '#/e/' + e.id + '/results' }));
        notify(judgesOf(e.id).map(u => u.id).concat(e.faculty), { ev: e.id, type: 'result', title: `Results disclosed: ${e.name}`, body: 'The event is complete and read-only.', hash: '#/' });
        const np = CMS.requestPayouts(e);
        log('Disclosed results', e.name, np ? plural(np, 'winning team') + ' asked for a Google Pay number' : '', e.id); commit('Results disclosed. Participants were notified.' + (np ? ` ${plural(np, 'winning team')} asked for a Google Pay number.` : '')); } }); },
    prizeToggle: x => { const e = evt(x); e.prizes.enabled = !e.prizes.enabled; log('Changed prizes', e.name, e.prizes.enabled ? 'On' : 'Off', e.id); commit(e.prizes.enabled ? 'Prizes turned on. Set the amounts.' : 'Prizes turned off'); },
    savePrizes: x => { const e = evt(x), f = $('#przForm'); ['Winner', 'Runner-up', 'Finalist'].forEach(k => { e.prizes.amounts[k] = Math.max(0, +$(`[name="p_${k}"]`, f).value || 0); }); log('Changed prize amounts', e.name, ['Winner', 'Runner-up', 'Finalist'].map(k => k + ' ' + inr(e.prizes.amounts[k])).join(', '), e.id); commit('Prize amounts saved'); },
    acctToggle: x => { const o = db.orgSettings[me().id] = db.orgSettings[me().id] || {}; o[x] = !o[x]; log('Changed organiser setting', x, o[x] ? 'On' : 'Off'); commit(({ certificates: 'Certificate downloads', exports: 'Data exports', consent: 'Consent', pan: 'PAN for prize payouts' })[x] + (o[x] ? ' turned on' : ' turned off')); },
    googleToggle: () => { const g = db.google; if (g.connected) { g.connected = false; } else { Object.assign(g, { connected: true, account: 'competitions.westbridge@gmail.com', edition: 'Free Google account' }); } log(g.connected ? 'Connected Google account' : 'Disconnected Google account', g.account || 'Google', ''); commit(g.connected ? 'Google account connected' : 'Google account disconnected'); },
    facJudge: x => { const [uid, ev] = x.split('|'), u = user(uid), e = evt(ev), on = (u.judging || []).includes(ev);
      if (on && db.evals.some(v => v.judge === u.id && v.status === 'submitted' && msById(v.ms).ev === ev)) return alertBox(`${u.name} has submitted scores`, 'The judge role stays on so the scores remain attributed. Ask the judge to declare a conflict if needed.');
      confirmBox({ title: on ? `Remove the judge role for ${u.name}?` : `Give ${u.name} a judge role in ${e.name}?`, sub: on ? 'They go back to faculty access for this event.' : 'They score the final stage like any judge, using the same judge screens. They are told by email.', ok: on ? 'Remove judge role' : 'Give judge role',
        onOk: () => { u.judging = on ? u.judging.filter(y => y !== ev) : (u.judging || []).concat(ev); notify([u.id], { ev, type: 'system', title: on ? `Judge role removed: ${e.name}` : `You are a judge for ${e.name}`, body: on ? 'You have faculty access again.' : 'Open the review queue to score the final stage.', hash: '#/' }); log(on ? 'Removed faculty judge role' : 'Gave faculty a judge role', `${u.name} · ${e.name}`, '', ev); commit(on ? 'Judge role removed' : `${u.name} can now judge ${e.name}`); } }); },
    colAdd: () => CMS.collegeDialog(null, 'org'),
    colEdit: x => CMS.collegeDialog(db.colleges.find(c => c.id === x), 'org'),
    assignJudge: x => { const u = user(x); modal({ title: `Events for ${u.name}`, ok: 'Save', body: `<fieldset style="border:0;padding:0;margin:0"><legend class="lbl">Judge on</legend><div class="col">${db.events.filter(e => e.status !== 'disclosed').map(e => `<label class="chk"><input type="checkbox" name="events" value="${e.id}"${(u.events || []).includes(e.id) ? ' checked' : ''}>${esc(e.name)} <span class="xs muted">${judgesOf(e.id).length} of ${e.judgesNeeded}</span></label>`).join('')}</div></fieldset>`,
      onOk: v => { const keep = (u.events || []).filter(id => evt(id).status === 'disclosed'), add = v.events.filter(id => !(u.events || []).includes(id)); u.events = keep.concat(v.events); add.forEach(id => notify([u.id], { ev: id, type: 'system', title: 'You were added as a judge', body: evt(id).name, hash: '#/' })); log('Changed judge assignments', u.name, u.events.map(id => evt(id).name).join(', ')); commit('Assignments saved'); } }); }
  };

  defineApp({ role: 'organiser', routes: R.concat(CMS.routes, CMS.forumRoutes), nav, actions });
})();
