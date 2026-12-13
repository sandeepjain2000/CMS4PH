/* Faculty prototype: view linked events, teams, Q&A and results (read-only), add venues and verify the college address.
   When the organiser gives a faculty member a judge role for an event, they use the judge screens (judge.html) like any judge. */
(function () {
  const R = [], route = (re, fn) => R.push([re, fn]);
  const U = () => me();
  const mine = () => db.events.filter(e => e.faculty.includes(U().id) && e.status !== 'draft');

  function nav(p, cur) {
    let h = navItem('#/dashboard', 'Dashboard', 'dashboard', cur) + navItem('#/', 'My events', 'home', cur, mine().length) + ((U().judging || []).length ? navItem('judge.html#/', 'Judging', 'queue', cur) : '') + CMS.messagesNav(cur) + CMS.forumNav(cur) + navItem('#/notifications', 'Notifications', 'notifications', cur, unread()) + CMS.surveyNav(cur);
    const e = p.ev && evt(p.ev);
    if (e) h += `<div class="lbl">${esc(e.name)}</div>` + ['overview', 'teams', 'qa', 'results'].map(k => { const l = { overview: 'Overview', teams: 'Teams', qa: 'Q&A', results: 'Results' }[k], on = (UI.tab['f' + e.id] || 'overview') === k && cur === 'ev'; return `<a class="it${on ? ' on' : ''}" href="#/e/${e.id}" data-a="setTab" data-x="f${e.id}|${k}" data-tip="${l}"${on ? ' aria-current="page"' : ''}>${ic({ overview: 'activity', teams: 'users', qa: 'helpq', results: 'award' }[k])}<span class="nl">${l}</span></a>`; }).join('');
    return h;
  }

  route(/^\/$/, () => ({
    nav: 'home', crumbs: [['My events']],
    html: `<div class="ph"><div><h1>My events</h1><p>Events you are linked to as faculty. You can still visit events after they close.</p></div></div>
      <div class="grid2" style="margin-bottom:16px">${(U().judging || []).length ? `<div class="card"><h2 class="h3">You also judge</h2><p class="xs mt1">The organiser gave you a judge role for ${U().judging.map(id => esc(evt(id).name)).join(', ')}. You score the final stage like any judge.</p><a class="btn p sm mt3" href="judge.html#/">Open the review queue</a></div>` : ''}</div>` +
      table('fac', {
        noun: 'events', key: r => r.id, name: r => r.name, rows: mine(), search: r => r.name, sort: 'name',
        empty: { icon: 'info', title: 'You are not linked to any event yet', desc: 'The organiser links faculty to events.' },
        cols: [
          { key: 'name', label: 'Event', sort: r => r.name, render: r => `<a class="lnk" href="#/e/${r.id}">${esc(r.name)}</a><div class="sub">Organiser ${esc(user(r.organiser).name)}</div>` },
          { key: 'status', label: 'Status', sort: r => LIFE.indexOf(r.status), render: r => evBadge(r.status) },
          { key: 'n', label: 'Entries', sort: r => teamsOf(r.id).length, render: r => `<span class="tnum">${teamsOf(r.id).length}</span>` },
          { key: 'next', label: 'Next deadline', render: r => { const m = nextMs(r.id); return m ? `${esc(m.name)} · ${fmt(m.deadline)}<div class="sub">${left(m.deadline)}</div>` : '<span class="xs muted">None</span>'; } },
          { key: 'act', label: '', render: r => `<div class="acts"><a class="btn o sm" href="#/e/${r.id}">Open</a></div>` }]
      })
  }));

  /* ================= Dashboard: the teams of my college (faculty guide view) ================= */
  route(/^\/dashboard$/, () => {
    const u = U(), col = u.college || '', c = collegeByName(col);
    if (!col) return { nav: 'dashboard', crumbs: [['Dashboard']], html: `<div class="ph"><div><h1>Dashboard</h1></div></div><div class="tbl">${empty({ icon: 'info', title: 'No college linked to your account', desc: 'Ask the organiser to add you as a faculty guide of your college.' })}</div>` };
    const fromCol = id => user(id).profile && user(id).profile.college === col;
    const rows = db.events.filter(e => e.status !== 'draft').flatMap(e => teamsOf(e.id).filter(t => t.members.some(fromCol)).map(t => ({ e, t, mine: t.members.filter(fromCol) })));
    const live = rows.filter(r => ['live', 'participation_closed'].includes(r.e.status));
    const students = [...new Set(live.flatMap(r => r.mine))];
    const inc = live.flatMap(r => r.mine.map(id => ({ r, u: user(id), miss: missing(user(id), r.e) }))).filter(x => x.miss.length && x.r.t.status === 'active');
    const sub = live.filter(r => { const m = nextMs(r.e.id); return m && r.t.status === 'active'; }), subOk = sub.filter(r => latest(r.t, nextMs(r.e.id)));
    const odd = live.filter(r => ['overdue', 'closed'].includes(r.t.status) || r.t.topicStatus === 'change');
    const lastDec = (e, t) => { const m = msOf(e.id).filter(x => (isPub(x) || e.status === 'disclosed') && decision(x, t)).pop(); return m ? decBadge(decision(m, t)) + `<div class="sub">${esc(m.name)}</div>` : '<span class="xs muted">None yet</span>'; };
    const curCell = (e, t) => { const m = nextMs(e.id); if (!m) return `<span class="xs muted">${e.status === 'disclosed' ? 'Completed' : 'Nothing open'}</span>`; return `${subBadge(t, m)}<div class="sub">${esc(m.name)} · due ${fmt(m.deadline)}</div>`; };
    return {
      nav: 'dashboard', crumbs: [['Dashboard']],
      html: `<div class="ph"><div><h1>Dashboard</h1><p>Teams with students from ${esc(col)}, across all events. You can follow them; the organiser and the teams make the changes.</p></div></div>
      <div class="grid4"><div class="kpi"><div class="v">${live.length}</div><div class="l">Teams in running events</div></div><div class="kpi"><div class="v">${students.length}</div><div class="l">Students from your college</div></div>
        <div class="kpi"><div class="v">${subOk.length}<span class="xs muted"> / ${sub.length}</span></div><div class="l">Submitted the open stage</div></div><div class="kpi"><div class="v">${inc.length}</div><div class="l">Students with an incomplete profile</div></div></div>
      <div class="split mt4"><div>
        <h2 class="h3" style="margin-bottom:8px">Your college's teams</h2>
        ${rows.length ? table('fdash', {
          noun: 'teams', key: r => r.t.id, name: r => r.t.name, rows, search: r => r.t.name + ' ' + r.e.name + ' ' + r.t.members.map(id => user(id).name).join(' '), ph: 'Search team, event or student', sort: 'ev',
          filters: [{ key: 'ev', label: 'Event', options: [...new Set(rows.map(r => r.e.name))], get: r => r.e.name }, { key: 'st', label: 'Status', options: ['Active', 'Overdue', 'Closed (delay)', 'Eliminated (No-Go)'], get: r => ({ active: 'Active', overdue: 'Overdue', closed: 'Closed (delay)', eliminated: 'Eliminated (No-Go)' })[r.t.status] }],
          cols: [
            { key: 'ev', label: 'Event', sort: r => LIFE.indexOf(r.e.status) + r.e.name, render: r => `${r.e.faculty.includes(u.id) ? `<a class="lnk" href="#/e/${r.e.id}">${esc(r.e.name)}</a>` : `<b>${esc(r.e.name)}</b>`}<div class="sub">${EVS[r.e.status][1]}</div>` },
            { key: 'team', label: 'Team', sort: r => r.t.name, render: r => `<b>${esc(r.t.name)}</b><div class="sub">${esc(r.t.topic || 'No topic yet')}</div>` },
            { key: 'mem', label: 'Your students', render: r => `<span class="xs">${r.mine.map(id => esc(user(id).name) + (r.t.spoc === id ? ' (lead)' : '')).join(', ')}</span><div class="sub">${r.mine.length} of ${r.t.members.length} members</div>` },
            { key: 'prof', label: 'Profiles', sort: r => gaps(r.t).length, render: r => { const g = r.mine.filter(id => missing(user(id), r.e).length).length; return B(g ? 's-warn' : 's-ok', (r.mine.length - g) + ' of ' + r.mine.length + ' complete'); } },
            { key: 'cur', label: 'Open stage', render: r => curCell(r.e, r.t) },
            { key: 'dec', label: 'Latest result', render: r => lastDec(r.e, r.t) },
            { key: 'status', label: 'Status', sort: r => r.t.status, render: r => teamBadge(r.t.status) }]
        }) : `<div class="tbl">${empty({ icon: 'users', title: 'No teams from your college yet', desc: 'Teams appear here when students from your college register for an event.' })}</div>`}</div>
      <div class="col">${CMS.collegeCard(u)}
        <div class="card"><h2 class="h3">Worth a word with the students</h2>${inc.length || odd.length ? `<div class="col g2 mt2">${inc.slice(0, 8).map(x => `<div class="xs"><b>${esc(x.u.name)}</b> (${esc(x.r.t.name)}) is missing ${esc(x.miss.join(', '))}. The team cannot submit until it is added.</div>`).join('')}${odd.map(r => `<div class="xs"><b>${esc(r.t.name)}</b>: ${r.t.topicStatus === 'change' ? 'the organiser asked for a new topic' : r.t.status === 'overdue' ? 'missed a deadline (overdue)' : 'participation closed by the organiser'}.</div>`).join('')}</div>` : '<p class="xs muted mt2">Nothing to follow up. Every team from your college is on track.</p>'}
          <p class="note mt3">Remind students yourself, or message the organiser. Faculty do not change teams or submissions.</p></div></div></div>`
    };
  });

  route(/^\/e\/(?<ev>e\d+)$/, p => {
    const e = evt(p.ev); if (!e || !e.faculty.includes(U().id)) return null;
    const tab = UI.tab['f' + e.id] || 'overview', teams = teamsOf(e.id), act = teams.filter(t => t.status === 'active'), m = nextMs(e.id);
    const tabs = `<div class="tabs" role="tablist">${[['overview', 'Overview'], ['teams', 'Teams ' + teams.length], ['qa', 'Q&A ' + ticketsOf(e.id).length], ['results', 'Results']].map(([k, l]) => `<button type="button" role="tab" class="tab${tab === k ? ' on' : ''}" aria-selected="${tab === k}" data-a="setTab" data-x="f${e.id}|${k}">${l}</button>`).join('')}</div>`;
    let body = '';
    if (tab === 'overview') body = `<div class="split"><div><div class="grid3"><div class="kpi"><div class="v">${act.length}</div><div class="l">Active of ${plural(teams.length, 'entry', 'entries')}</div></div><div class="kpi"><div class="v">${m ? act.filter(t => latest(t, m)).length : 0}</div><div class="l">${m ? 'Submitted ' + esc(m.name) : 'Nothing open for submission'}</div></div><div class="kpi"><div class="v">${ticketsOf(e.id).length}</div><div class="l">Q&amp;A tickets</div></div></div>
      <h2 class="h3 mt4" style="margin-bottom:8px">Stages</h2>${msOf(e.id).map(x => `<div class="ms"><div class="row between wrap"><span class="row"><span class="mono xs">${x.seq}</span><b>${esc(x.name)}</b>${msBadge(x)}</span><span class="xs muted">${fmt(x.opens)} to ${fmt(x.deadline)}${x.qa ? ' · Q&A on' : ''}</span></div></div>`).join('')}</div>
      <div class="card"><h2 class="h3">Your access in this event</h2><div class="tbl mt2"><table class="t"><tbody>${[['View teams, submissions and results', 1], ['Read Q&A threads', 1], ['Reply in Q&A', 0], ['Judge the final stage', (U().judging || []).includes(e.id)], ['See internal judge feedback', (U().judging || []).includes(e.id)]].map(([l, ok]) => `<tr><td class="xs">${l}</td><td>${ok ? B('s-ok', 'Allowed') : B('s-pend', 'Not allowed')}</td></tr>`).join('')}</tbody></table></div><p class="xs muted mt2">Set by the organiser for each event. Faculty stay read-only in Q&amp;A.</p></div>
      <div class="card mt3"><div class="row between wrap"><h2 class="h3">Judging</h2>${(U().judging || []).includes(e.id) ? B('s-ok', 'Judge role given') : B('s-pend', 'No judge role')}</div><p class="xs mt1">${(U().judging || []).includes(e.id) ? 'The organiser gave you a judge role for this event. Enter your scores for the final stage in the review queue, like any judge.' : 'The organiser can give you a judge role for this event. You would then score the final stage like any judge.'}</p>
        ${(U().judging || []).includes(e.id) ? '<a class="btn p sm mt2" href="judge.html#/">Open the review queue</a>' : ''}</div></div>
      <div class="grid2 mt4">${venueCard(e, { edit: true, why: ['evaluation_closed', 'disclosed'].includes(e.status) ? 'The event is closed.' : '' })}${CMS.liveStages(e.id).length ? `<div class="card"><h2 class="h3">Sessions with judges</h2>${CMS.liveStages(e.id).map(m => { const sl = CMS.slotsOf(m.id); return `<div class="xs muted mt2">${esc(CMS.stageLabel(m))}</div>${sl.length ? `<div class="col g2 mt1">${sl.map(x => CMS.slotLine(x, { showTeam: true })).join('')}</div>` : '<div class="xs mt1">Not scheduled yet.</div>'}`; }).join('')}</div>` : ''}</div>`;
    if (tab === 'teams') body = table('ft-' + e.id, {
      noun: e.mode === 'Team' ? 'teams' : 'entrants', key: r => r.id, name: r => r.name, rows: teams, search: r => r.name + ' ' + r.topic, sort: 'name',
      filters: [{ key: 'st', label: 'Status', options: ['Active', 'Overdue', 'Closed (delay)', 'Eliminated (No-Go)'], get: r => ({ active: 'Active', overdue: 'Overdue', closed: 'Closed (delay)', eliminated: 'Eliminated (No-Go)' })[r.status] }],
      cols: [{ key: 'name', label: 'Team', sort: r => r.name, render: r => `<b>${esc(r.name)}</b><div class="sub">${esc(r.topic)}</div>` }, { key: 'spoc', label: 'SPOC', render: r => esc(user(r.spoc).name) }, { key: 'm', label: 'Members', render: r => r.members.length }]
        .concat(msOf(e.id).filter(x => x.teamSubmits).map(x => ({ key: x.id, label: x.seq + ' · ' + x.name, render: r => subBadge(r, x) })))
        .concat([{ key: 'status', label: 'Status', sort: r => r.status, render: r => teamBadge(r.status) }])
    });
    if (tab === 'qa') body = ticketList(ticketsOf(e.id), { showTeam: true, readOnlyNote: () => 'Faculty have view access to Q&A. Only the organiser opens tickets.', emptyTitle: 'No Q&A tickets', emptyDesc: 'Tickets appear here when the organiser asks teams questions.' });
    if (tab === 'results') { const ms = msOf(e.id).filter(x => isPub(x) || e.status === 'disclosed');
      body = ms.length ? `<div class="tbl"><div class="tscroll"><table class="t"><thead><tr><th>Team</th>${ms.map(x => `<th>${x.seq} · ${esc(x.name)}</th>`).join('')}</tr></thead><tbody>${teams.map(t => `<tr><td>${esc(t.name)}</td>${ms.map(x => `<td>${decBadge(decision(x, t)) || '<span class="xs muted">None</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`
        : `<div class="tbl">${empty({ icon: 'clock', title: 'No published results yet', desc: 'Results appear when the organiser publishes or discloses them.' })}</div>`; }
    return {
      nav: 'ev', crumbs: [['My events', '#/'], [e.name]],
      banner: e.status !== 'live' ? `<div class="banner ${e.status === 'participation_closed' ? 'warn' : 'info'}">${EVS[e.status][1]}. You can still view this event.</div>` : '',
      html: `<div class="ph"><div><div class="row wrap"><h1>${esc(e.name)}</h1>${evBadge(e.status)}</div><p>Faculty: ${e.faculty.map(f => esc(user(f).name)).join(', ')} · Organiser ${esc(user(e.organiser).name)}</p></div>${CMS.FEAT('exports') ? `<button type="button" class="btn o" data-a="fExport" data-x="${e.id}">Export</button>` : ''}</div>${tabs}${body}`
    };
  });

  defineApp({ role: 'faculty', routes: R.concat([[/^\/notifications$/, notifPage]], CMS.routes, CMS.forumRoutes), nav, actions: { colVerify: x => { const c = db.colleges.find(y => y.id === x); confirmBox({ title: 'Confirm the college details?', sub: `${esc(c.address)}, ${esc(c.city)} ${esc(c.pin)}. Check the map pin too.`, ok: 'The details are correct', onOk: () => { Object.assign(c, { verifiedBy: me().id, verifiedAt: stamp() }); log('Confirmed college details', c.name, ''); commit('Details confirmed. Thank you.'); } }); },
    colFix: x => CMS.collegeDialog(db.colleges.find(y => y.id === x), true),
    fExport: x => toast(`Export of ${evt(x).name} is being prepared. You will be notified when it is ready.`) } });
})();
