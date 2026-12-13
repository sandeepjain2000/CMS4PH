/* Sponsor prototype: sponsored events, progress, teams and topics (read-only), results, judge sessions, messages with the organiser.
   Sponsors are external stakeholders: stages are shown by title and sequence number, never as "milestones". */
(function () {
  const R = [], route = (re, fn) => R.push([re, fn]);
  const U = () => me();
  const mine = () => (U().events || []).map(evt).filter(e => e && e.status !== 'draft');
  const last = e => msOf(e.id).slice(-1)[0];
  const winners = e => { const m = last(e); return m ? teamsOf(e.id).filter(t => ['Winner', 'Runner-up', 'Finalist'].includes(decision(m, t))).sort((a, b) => RESULTS.indexOf(decision(m, a)) - RESULTS.indexOf(decision(m, b))) : []; };

  function nav(p, cur) {
    let h = navItem('#/', 'Sponsored events', 'home', cur, mine().length) + CMS.messagesNav(cur) + navItem('#/notifications', 'Notifications', 'notifications', cur, unread()) + CMS.surveyNav(cur);
    const e = p.ev && evt(p.ev);
    if (e) h += `<div class="lbl">${esc(e.name)}</div>` + navItem('#/e/' + e.id, 'Overview', 'ev', cur);
    return h;
  }

  route(/^\/$/, () => ({
    nav: 'home', crumbs: [['Sponsored events']],
    html: `<div class="ph"><div><h1>Sponsored events</h1><p>Signed in for ${esc(U().org)}. You see the events you sponsor: progress, teams and their topics, and results.</p></div></div>` +
      table('sp', {
        noun: 'events', key: r => r.id, rows: mine(), search: r => r.name, sort: 'name', empty: { icon: 'info', title: 'No sponsored events yet', desc: 'Events appear here once the organiser links you as the sponsor.' },
        cols: [
          { key: 'name', label: 'Event', sort: r => r.name, render: r => `<a class="lnk" href="#/e/${r.id}">${esc(r.name)}</a><div class="sub">Organiser ${esc(user(r.organiser).name)}</div>` },
          { key: 'st', label: 'Status', sort: r => LIFE.indexOf(r.status), render: r => evBadge(r.status) },
          { key: 'n', label: 'Entries', sort: r => teamsOf(r.id).length, render: r => `<span class="tnum">${teamsOf(r.id).length}</span>` },
          
          { key: 'act', label: '', render: r => `<div class="acts"><a class="btn o sm" href="#/e/${r.id}">Open</a></div>` }]
      })
  }));

  route(/^\/e\/(?<ev>e\d+)$/, p => {
    const e = evt(p.ev); if (!e || !(U().events || []).includes(e.id)) return null;
    const teams = teamsOf(e.id), act = teams.filter(t => t.status === 'active'), w = winners(e), live = e.status === 'live';
    const stages = msOf(e.id).map(m => { const st = msState(m), pub = isPub(m) && m.gonogo, go = pub ? teams.filter(t => decision(m, t) === 'Go').length : 0;
      return `<div class="ms"><div class="row between wrap"><span class="row"><span class="mono xs">${m.seq}</span><b>${esc(m.name)}</b>${msBadge(m)}</span><span class="xs muted">${fmt(m.opens)} to ${fmt(m.deadline)}${pub ? ` · ${go} teams progressed` : ''}${m.teamSubmits && st !== 'upcoming' ? ` · ${teams.filter(t => latest(t, m)).length} submitted` : ''}</span></div></div>`; }).join('');
    return {
      nav: 'ev', crumbs: [['Sponsored events', '#/'], [e.name]],
      banner: e.status !== 'live' ? `<div class="banner info">${EVS[e.status][1]}. You can still view this event.</div>` : '',
      html: `<div class="ph"><div><div class="row wrap"><h1>${esc(e.name)}</h1>${evBadge(e.status)}</div><p>Sponsored by ${esc(e.sponsor)} · Organiser ${esc(user(e.organiser).name)}</p></div><a class="btn o" href="#/messages">Message the organiser</a></div>
      <div class="grid3"><div class="kpi"><div class="v">${act.length}</div><div class="l">Active of ${plural(teams.length, 'entry', 'entries')}</div></div><div class="kpi"><div class="v">${judgesOf(e.id).length}</div><div class="l">Judges</div></div><div class="kpi"><div class="v">${e.prizes.enabled ? inr(Object.values(e.prizes.amounts).reduce((a, b) => a + b, 0)) : '–'}</div><div class="l">Total prize money</div></div></div>
      <div class="split mt4"><div>
        <h2 class="h3" style="margin-bottom:8px">Teams and topics</h2>
        ${teams.length ? `<div class="tbl"><table class="t"><thead><tr><th>Team</th><th>Topic</th><th>Status</th></tr></thead><tbody>${teams.map(t => `<tr><td><b>${esc(t.name)}</b></td><td class="xs">${esc(t.topic || 'No topic yet')}</td><td>${teamBadge(t.status)}</td></tr>`).join('')}</tbody></table></div><p class="note mt2">The organiser approves topics. If you think a topic is outside the scope, message the organiser.</p>` : '<p class="xs muted">No teams yet.</p>'}
        <h2 class="h3 mt6" style="margin-bottom:8px">Stages</h2>${stages}
        ${e.status === 'disclosed' && w.length ? `<h2 class="h3 mt6" style="margin-bottom:8px">Winners</h2><div class="tbl"><table class="t"><tbody>${w.map(t => `<tr><td>${decBadge(decision(last(e), t))}</td><td><b>${esc(t.name)}</b><div class="sub">${esc(t.topic)}</div></td><td class="right tnum">${e.prizes.enabled && e.prizes.amounts[decision(last(e), t)] ? inr(e.prizes.amounts[decision(last(e), t)]) : ''}</td></tr>`).join('')}</tbody></table></div>` : ''}
      </div><div class="col">${venueCard(e)}${CMS.liveStages(e.id).map(m => { const sl = CMS.slotsOf(m.id); return sl.length ? `<div class="card"><h2 class="h3">Sessions with judges · ${esc(m.name)}</h2><div class="col g2 mt2">${sl.map(x => CMS.slotLine(x, { showTeam: true })).join('')}</div></div>` : ''; }).join('')}</div></div>`
    };
  });

  const actions = {
  };

  defineApp({ role: 'sponsor', routes: R.concat([[/^\/notifications$/, notifPage]], CMS.routes), nav, actions });
})();
