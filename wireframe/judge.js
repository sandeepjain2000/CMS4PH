/* Judge prototype: review queue and evaluation (scores, Go / No-Go, internal and external feedback, documents). */
(function () {
  const R = [], route = (re, fn) => R.push([re, fn]);
  const U = () => me();
  const dis = why => why ? ` aria-disabled="true" data-why="${esc(why)}" title="${esc(why)}"` : '';
  const myEvents = () => judgeEvs(U()).map(evt).filter(e => e && e.status !== 'draft');
  const canJudge = (e, m) => finalsStarted(m) && ['live', 'participation_closed'].includes(e.status);
  const lockWhy = (e, m) => canJudge(e, m) ? '' : !finalsStarted(m) && !['evaluation_closed', 'disclosed'].includes(e.status) ? 'The organiser has not started the finals yet. Your teams appear here when they do, and you are emailed.' : e.status === 'participation_closed' ? 'The event is closed for participants. Only the final stage accepts inputs now.' : ['evaluation_closed', 'disclosed'].includes(e.status) ? 'Evaluation is closed. Everything is read-only.' : m.name + ' has not opened yet.';
  // a judge sees only the teams given to them (session slot or organiser's mapping), and only after the finals start
  const entries = (e, m) => !finalsStarted(m) ? [] : (m.teamSubmits ? teamsOf(e.id).filter(t => latest(t, m)) : teamsOf(e.id).filter(t => t.status === 'active')).filter(t => finalJudge(m, t) === U().id);
  const mine = (m, t) => db.evals.find(v => v.ms === m.id && v.team === t.id && v.judge === U().id);
  function evStatus(m, t) { const v = mine(m, t); if (!v) return B('s-pend', 'Not started'); if (v.status === 'recused') return B('s-pend', 'Recused'); return v.status === 'submitted' ? B('s-ok', 'Submitted') : B('s-pend', 'Draft'); }
  const tabsFor = () => myEvents().flatMap(e => msOf(e.id).filter(m => judgedStage(m) && (entries(e, m).length || !finalsStarted(m))).map(m => ({ e, m })));

  function nav(p, cur) {
    const fac = U().role === 'faculty', nOpen = fac ? 0 : db.events.filter(e => e.status === 'live' && judgesOf(e.id).length < (e.judgesNeeded || 1) && !judgeEvs(U()).includes(e.id)).length;
    let h = navItem('#/', 'Review queue', 'queue', cur) + navItem('#/sessions', 'Sessions', 'avail', cur) + (fac ? '' : navItem('#/open', 'Open judging places', 'open', cur, nOpen)) + (fac ? '' : CMS.messagesNav(cur)) +
      navItem('#/notifications', 'Notifications', 'notifications', cur, unread()) + (fac ? navItem('faculty.html#/', 'Back to faculty view', 'home', cur) : CMS.surveyNav(cur));
    h += '<div class="lbl">My events</div>' + myEvents().map(e => `<a class="it" href="#/" data-a="jumpEvent" data-x="${e.id}" data-tip="${esc(e.name)}">${ic('trophy')}<span class="nl">${esc(e.name)}</span></a>`).join('');
    return h;
  }

  route(/^\/$/, () => {
    const tabs = tabsFor();
    if (!tabs.length) return { nav: 'queue', crumbs: [['Review queue']], html: `<div class="ph"><div><h1>Review queue</h1></div></div><div class="tbl">${empty({ icon: 'clock', title: 'Nothing assigned yet', desc: 'Judges score the final stage of an event. Entries appear here when that stage opens. Earlier stages are reviewed by the organiser.' })}</div>` };
    let cur = UI.tab.jq; if (!tabs.some(x => x.m.id === cur)) cur = (tabs.find(x => canJudge(x.e, x.m)) || tabs[0]).m.id;
    const { e, m } = tabs.find(x => x.m.id === cur), list = entries(e, m), done = list.filter(t => (mine(m, t) || {}).status === 'submitted').length, why = lockWhy(e, m);
    return {
      nav: 'queue', crumbs: [['Review queue']],
      html: `<div class="ph"><div><h1>Review queue</h1><p>The teams given to you for the final stage. You see and rate only these teams' submissions. Earlier stages are reviewed by the organiser. Your inputs are independent: you cannot see other judges' scores until you submit yours.</p></div></div>
      <div class="tabs" role="tablist">${tabs.map(x => `<button type="button" role="tab" class="tab${x.m.id === cur ? ' on' : ''}" aria-selected="${x.m.id === cur}" data-a="setTab" data-x="jq|${x.m.id}">${esc(x.e.name)} · M${x.m.seq} ${entries(x.e, x.m).length}</button>`).join('')}</div>
      ${why ? `<div class="alert info xs" style="margin-bottom:12px"><span class="ico">${ic('lock')}</span><div>${esc(why)} You can still view entries and your evaluations.</div></div>` : `<div class="alert warn" style="margin-bottom:12px"><span class="ico">${ic('clock')}</span><div><b>${done} of ${plural(list.length, 'entry', 'entries')} evaluated</b> for ${m.seq} · ${esc(m.name)}.${e.status === 'participation_closed' ? ' The event is closed for participants: this final stage is the only one open for inputs.' : ''}</div></div>`}` +
        table('jq-' + m.id, {
          noun: 'entries', noun1: 'entry', key: r => r.id, name: r => r.name, rows: list, search: r => r.name, ph: 'Search team', sort: 'name',
          filters: [{ key: 'my', label: 'My evaluation', options: ['Not started', 'Draft', 'Submitted', 'Recused'], get: r => { const v = mine(m, r); return !v ? 'Not started' : v.status === 'submitted' ? 'Submitted' : v.status === 'recused' ? 'Recused' : 'Draft'; } }],
          cols: [
            { key: 'name', label: e.mode === 'Team' ? 'Team' : 'Entrant', sort: r => r.name.toLowerCase(), render: r => `<b>${esc(r.name)}</b><div class="sub">${esc(r.topic)}</div>` },
            { key: 'ver', label: 'Latest version', render: r => { const l = latest(r, m); return l ? `<span class="mono">v${l.version}</span> <span class="xs muted">${fmt(l.at)}${l.late ? ' · late' : ''}</span>` : '<span class="xs muted">Judges-only stage</span>'; } },
            { key: 'files', label: 'Files and links', render: r => { const l = latest(r, m); return l ? `<span class="xs">${plural(l.files.length, 'file')}, ${plural(l.links.length, 'link')}</span>` : ''; } },
            { key: 'qa', label: 'Q&A', render: r => `<span class="tnum xs">${ticketsOf(e.id).filter(k => k.team === r.id && k.ms === m.id).length}</span>` },
            { key: 'my', label: 'My evaluation', sort: r => (mine(m, r) || { status: 'a' }).status, render: r => { const v = mine(m, r), l = latest(r, m); return evStatus(m, r) + (v && l && v.status === 'submitted' && l.at > v.at ? ' <span class="badge s-warn">Updated since you scored</span>' : ''); } },
            { key: 'act', label: '', render: r => { const v = mine(m, r); return `<div class="acts"><a class="btn ${!why && (!v || v.status === 'draft') ? 'p' : 'o'} sm" href="#/e/${e.id}/${m.id}/${r.id}">${why ? 'View' : !v ? 'Evaluate' : v.status === 'draft' ? 'Continue' : 'Review'}</a></div>`; } }]
        })
    };
  });

  route(/^\/e\/(?<ev>e\d+)\/(?<ms>\w+)\/(?<t>t\d+)$/, p => {
    const e = evt(p.ev), m = msById(p.ms), t = team(p.t); if (!e || !m || !t || !judgeEvs(U()).includes(e.id) || !judgedStage(m) || finalJudge(m, t) !== U().id || !finalsStarted(m)) return null;
    UI.jctx = { ev: e.id, ms: m.id, team: t.id };
    const why = lockWhy(e, m), v = mine(m, t) || { scores: {}, rec: '', internal: '', external: '', docs: [], status: '' }, ro = !!why || v.status === 'recused';
    const vs = m.teamSubmits ? subs(t, m) : msOf(e.id).filter(x => x.teamSubmits).flatMap(x => subs(t, x).slice(0, 1));
    let vi = UI.tab['jv' + t.id + m.id]; if (!vs.some(s => s.id === vi)) vi = vs[0] && vs[0].id; const s = vs.find(x => x.id === vi);
    const list = entries(e, m), idx = list.indexOf(t), prev = list[idx - 1], next = list[idx + 1];
    const others = evalsFor(m, t).filter(x => x.judge !== U().id && x.status === 'submitted');
    const vis = ['full_name', 'college', 'branch', 'batch', 'linkedin', 'github', 'bio'];
    const scoreIn = c => `<tr><td class="xs"><label for="c_${c[0]}">${esc(c[1])}</label>${c[2] ? `<div class="sub">${esc(c[2])}</div>` : ''}</td><td class="right"><input class="in sm" type="number" min="0" max="10" step="1" id="c_${c[0]}" name="c_${c[0]}" value="${esc(v.scores[c[0]] == null ? '' : v.scores[c[0]])}"${ro ? ' disabled' : ''} style="width:76px;text-align:center"></td></tr>`;
    return {
      nav: 'queue', crumbs: [['Review queue', '#/'], [e.name + ' · M' + m.seq, '#/'], [t.name]],
      banner: e.status === 'participation_closed' ? `<div class="banner warn"><b>Closed for participants.</b> You can add inputs to the final stage only, until the organiser closes evaluation.</div>` : '',
      html: `<div class="ph"><div><h1>${esc(t.name)}</h1><p>${m.seq} · ${esc(m.name)} · Topic: ${esc(t.topic)}</p></div><div class="row"><span class="xs muted">Entry ${idx + 1} of ${list.length}</span>${prev ? `<a class="btn o sm" href="#/e/${e.id}/${m.id}/${prev.id}">‹ Previous</a>` : ''}${next ? `<a class="btn o sm" href="#/e/${e.id}/${m.id}/${next.id}">Next ›</a>` : ''}${!ro ? '<button type="button" class="btn g sm" data-a="conflict">Declare conflict</button>' : ''}</div></div>
      ${why ? `<div class="alert info xs" style="margin-bottom:12px"><span class="ico">${ic('lock')}</span><div>${esc(why)}</div></div>` : ''}${v.status === 'recused' ? `<div class="alert info xs" style="margin-bottom:12px"><span class="ico">i</span><div>You declared a conflict for this entry: ${esc(v.internal)}</div></div>` : ''}
      <div class="split jsplit"><div>
        <div class="row wrap"><h2 class="h3">${m.teamSubmits ? 'Submission' : 'Earlier submissions'}</h2>${vs.length > 1 ? `<label class="sr-only" for="jver">Version</label><select class="in sm" id="jver" data-ch="jver" data-x="${t.id}${m.id}">${vs.map(x => `<option value="${x.id}"${x.id === vi ? ' selected' : ''}>${m.teamSubmits ? 'v' + x.version : msById(x.ms).name + ' v' + x.version} · ${fmt(x.at)}</option>`).join('')}</select>` : ''}</div>
        ${s ? `<div class="col mt2">${s.files.map(f => `<div class="file"><span class="ft">${esc(ext(f.name))}</span><span class="grow">${esc(f.name)}<div class="xxs muted">${f.item ? esc(f.item) + ' · ' : ''}${size(f.size)} · virus scan clean${/pdf$/i.test(f.name) ? ' · preview available' : ''}</div></span><button type="button" class="btn o sm" data-a="dl" data-x="${esc(f.name)}">${/pdf$/i.test(f.name) ? 'Preview' : 'Download'}</button></div>`).join('')}${s.links.map(l => `<div class="file"><span class="ft">URL</span><span class="grow" style="overflow-wrap:anywhere">${esc(l.label || l.url)}<div class="xxs muted">${esc(l.url)} · checked ${fmt(l.checked)} · reachable</div></span><button type="button" class="btn o sm" data-a="dl" data-x="${esc(l.url)}">Open link ↗</button></div>`).join('')}${s.summary ? `<div class="card"><div class="xs muted">Team summary</div><div class="xs mt1">${esc(s.summary)}</div></div>` : ''}</div>` : '<div class="xs muted mt2">No submission.</div>'}
        <h2 class="h3 mt4">Team</h2><div class="tbl mt2"><table class="t"><tbody>${t.members.map(id => { const x = user(id); return `<tr><td>${esc(x.name)}${t.spoc === id ? ' <span class="xs muted">SPOC</span>' : ''}</td><td class="xs">${esc(x.profile.branch)} · ${esc(x.profile.batch)}</td><td class="xs">${x.profile.linkedin ? 'LinkedIn' : ''}</td></tr>`; }).join('')}</tbody></table></div><p class="xs muted mt1">You see only profile fields marked visible to judges (${vis.length} fields).</p>
        <h2 class="h3 mt4">Q&amp;A on ${esc(m.name)}</h2>${ticketList(ticketsOf(e.id).filter(k => k.team === t.id && k.ms === m.id), { readOnlyNote: () => 'Judges can read Q&A. Only the organiser opens tickets and replies.', emptyTitle: 'No Q&A tickets', emptyDesc: m.qa ? 'The organiser has not opened a ticket for this team.' : 'Q&A is closed for ' + m.name + '.' })}
      </div>
      <form class="card" id="jf" novalidate><h2 class="h3">Your evaluation</h2><div class="xs muted">${v.status === 'submitted' ? 'Submitted ' + fmt(v.at) + (ro ? '' : '. You can update it until evaluation closes.') : v.status === 'draft' ? 'Draft saved ' + fmt(v.at) : 'Not started'}</div>
        <div class="tbl mt3"><table class="t"><thead><tr><th>Criterion</th><th class="right">Score (0 to 10)</th></tr></thead><tbody>${rubricOf(e.id).map(scoreIn).join('')}</tbody></table></div>
        ${m.gonogo ? `<fieldset class="fld mt3" style="border:0;padding:0;margin:12px 0"><legend class="lbl">Go / No-Go recommendation <span class="req">*</span></legend><div class="row g4">${['Go', 'No-Go'].map(o => `<label class="chk"><input type="radio" name="rec" value="${o}"${v.rec === o ? ' checked' : ''}${ro ? ' disabled' : ''}>${o}</label>`).join('')}</div><div class="help">The organiser makes the final decision.</div></fieldset>` : ''}
        <div class="mt3">${F('Internal feedback (organiser, admins and judges only)', 'internal', { type: 'textarea', value: v.internal, dis: ro, opt: true })}${F('External feedback (shown to the team as soon as you submit)', 'external', { type: 'textarea', value: v.status === 'recused' ? '' : v.external, dis: ro, opt: true })}</div>
        <div class="lbl">Documents</div>${v.docs.map((d, i) => `<div class="file mb2" style="margin-bottom:6px"><span class="ft">${esc(ext(d.name))}</span><span class="grow xs">${esc(d.name)}</span><label class="sr-only" for="dv${i}">Visibility of ${esc(d.name)}</label><select class="in sm" id="dv${i}" data-ch="docVis" data-x="${i}"${ro ? ' disabled' : ''}><option${d.vis === 'Internal' ? ' selected' : ''}>Internal</option><option${d.vis === 'External' ? ' selected' : ''}>External</option></select>${ro ? '' : `<button type="button" class="btn ic" data-a="rmDoc" data-x="${i}" aria-label="Remove ${esc(d.name)}">${ic('x')}</button>`}</div>`).join('') || '<div class="xs muted">No documents.</div>'}
        ${ro ? '' : `<button type="button" class="btn o sm mt2" data-a="addDoc">${ic('upload')} Add document</button><input type="file" id="jpick" multiple hidden>`}
        ${ro ? '' : `<div class="row between mt4" style="border-top:1px solid hsl(var(--border));padding-top:10px"><button type="button" class="btn o" data-a="jSave" data-x="draft">Save draft</button><button type="button" class="btn p" data-a="jSave" data-x="submit">${v.status === 'submitted' ? 'Update evaluation' : 'Submit evaluation'}</button></div>`}
        <h3 class="h3 mt4">Other judges</h3>${v.status === 'submitted' ? (others.length ? others.map(o => `<div class="xs mt1">${esc(user(o.judge).name)}: <b class="tnum">${(evalScore(o) || 0).toFixed(1)}</b>${o.rec ? ' · ' + o.rec : ''}</div>`).join('') : '<div class="xs muted mt1">No other submitted evaluations yet.</div>') : '<div class="xs muted mt1">Hidden until you submit your own evaluation, so scores stay independent.</div>'}
      </form></div>`,
      after: () => { const i = $('#jpick'); if (i) i.addEventListener('change', () => { const ev = ensure(); [...i.files].forEach(f => ev.docs.push({ name: f.name, vis: 'Internal' })); ev.at = stamp(); commit(plural(i.files.length, 'document') + ' added as internal. Change visibility if the team should see it.'); }); }
    };
  });
  function ensure() {
    const c = UI.jctx; let v = db.evals.find(x => x.ms === c.ms && x.team === c.team && x.judge === U().id);
    if (!v) { v = { id: nid('v'), judge: U().id, team: c.team, ms: c.ms, scores: {}, rec: '', internal: '', external: '', docs: [], status: 'draft', at: stamp() }; db.evals.push(v); }
    return v;
  }
  function readForm(v) { const f = $('#jf'); rubricOf(UI.jctx.ev).forEach(c => { const x = $(`[name=c_${c[0]}]`, f).value; v.scores[c[0]] = x === '' ? '' : Number(x); }); const r = $('[name=rec]:checked', f); v.rec = r ? r.value : v.rec; v.internal = $('[name=internal]', f).value.trim(); v.external = $('[name=external]', f).value.trim(); }

  const actions = {
    jumpEvent: x => { const tab = tabsFor().filter(y => y.e.id === x); if (tab.length) UI.tab.jq = (tab.find(y => canJudge(y.e, y.m)) || tab[0]).m.id; location.hash = '#/'; render(true); },
    jver: (x, el) => { UI.tab['jv' + x] = el.value; render(); },
    dl: x => toast(`Opening ${x}. Files are served from AWS S3 with a short-lived link.`),
    addDoc: () => $('#jpick').click(),
    rmDoc: x => { const v = ensure(); readForm(v); v.docs.splice(+x, 1); v.at = stamp(); commit('Document removed'); },
    docVis: (x, el) => { const v = ensure(); readForm(v); v.docs[+x].vis = el.value; v.at = stamp(); commit(`Visibility set to ${el.value}`); },
    jSave: x => {
      const f = $('#jf'), c = UI.jctx, m = msById(c.ms), t = team(c.team), e = evt(c.ev);
      $$('[data-err]', f).forEach(n => n.remove()); $$('.err', f).forEach(n => n.classList.remove('err'));
      const R2 = rubricOf(c.ev), vals = R2.map(k => $(`[name=c_${k[0]}]`, f).value);
      let ok = true;
      R2.forEach((k, i) => { const n = vals[i]; if (n !== '' && !(Number.isInteger(+n) && +n >= 0 && +n <= 10)) { fieldError(f, 'c_' + k[0], 'Use a whole number from 0 to 10.'); ok = false; } else if (x === 'submit' && n === '') { fieldError(f, 'c_' + k[0], 'Score this criterion.'); ok = false; } });
      if (x === 'submit' && m.gonogo && !$('[name=rec]:checked', f)) { fieldError(f, 'rec', 'Choose Go or No-Go.'); ok = false; }
      if (!ok) { toast(x === 'submit' ? 'Complete the highlighted fields to submit.' : 'Fix the highlighted scores.'); const b = $('.err', f); if (b) b.focus(); return; }
      const v = ensure(), was = v.status; readForm(v); v.at = stamp();
      if (x === 'submit') { v.status = 'submitted'; log(was === 'submitted' ? 'Updated evaluation' : 'Submitted evaluation', `${t.name} · M${m.seq}`, 'Score ' + evalScore(v).toFixed(1) + (v.rec ? ' · ' + v.rec : ''), e.id); commit(was === 'submitted' ? 'Evaluation updated' : 'Evaluation submitted. Other judges\' scores are now visible to you.'); }
      else { if (was !== 'submitted') v.status = 'draft'; commit('Draft saved'); }
    },
    conflict: () => { const c = UI.jctx, t = team(c.team), e = evt(c.ev), m = msById(c.ms);
      modal({ title: `Declare a conflict for ${t.name}?`, sub: 'You will not evaluate this entry. The organiser is told so they can reassign it.', ok: 'Declare conflict', danger: true, body: F('Reason', 'reason', { type: 'textarea', req: true, ph: 'For example: I mentored a member of this team' }),
        onOk: (v, f) => { if (!v.reason) { fieldError(f, 'reason', 'Give a reason.'); return false; } const x = ensure(); x.status = 'recused'; x.internal = v.reason; x.at = stamp();
          notify([e.organiser], { ev: e.id, type: 'system', title: `${U().name} declared a conflict`, body: `${t.name} · ${m.seq} · ${m.name}. Reason: ${v.reason}`, hash: `#/e/${e.id}/evaluation` }); log('Declared conflict of interest', `${t.name} · M${m.seq}`, v.reason, e.id); commit('Conflict declared. The organiser was notified.'); } }); }
  };

  route(/^\/(sessions|availability)$/, () => CMS.judgeAvailability());
  route(/^\/open$/, () => {
    const u = U(), open = db.events.filter(e => e.status === 'live' && judgesOf(e.id).length < (e.judgesNeeded || 1) && !judgeEvs(u).includes(e.id));
    const hist = db.events.filter(e => judgeEvs(u).includes(e.id));
    return {
      nav: 'open', crumbs: [['Open judging places']],
      html: `<div class="ph"><div><h1>Open judging places</h1><p>Events that still need a judge. Pick one and it is added to your review queue; the organiser is told straight away.</p></div></div>
      ${open.length ? `<div class="tbl"><table class="t"><thead><tr><th>Event</th><th>Format</th><th>Dates</th><th>Places</th><th><span class="sr-only">Action</span></th></tr></thead><tbody>${open.map(e => `<tr><td><b>${esc(e.name)}</b><div class="sub">${esc(e.desc)}</div></td><td class="xs">${e.mode === 'Team' ? 'Teams' : 'Individual entries'} · ${plural(msOf(e.id).length, 'stage')} · ${plural(teamsOf(e.id).length, 'entry', 'entries')}</td><td class="xs">${fmtD(e.start)} to ${fmtD(e.end)}</td><td>${B('s-warn', (e.judgesNeeded - judgesOf(e.id).length) + ' of ' + e.judgesNeeded + ' open')}</td><td class="right"><button type="button" class="btn p sm" data-a="joinEvent" data-x="${e.id}">Judge this event</button></td></tr>`).join('')}</tbody></table></div>`
        : `<div class="tbl">${empty({ icon: 'check', title: 'No open places right now', desc: 'When an event needs a judge it appears here, and you get a notification.' })}</div>`}
      <h2 class="h3 mt6" style="margin-bottom:8px">My judging history</h2>
      ${hist.length ? `<div class="tbl"><table class="t"><thead><tr><th>Event</th><th>Status</th></tr></thead><tbody>${hist.map(e => `<tr><td>${esc(e.name)}</td><td>${evBadge(e.status)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="xs muted">None yet.</p>'}`
    };
  });
  actions.joinEvent = x => { const e = evt(x), u = U(); confirmBox({ title: `Judge ${e.name}?`, sub: 'The event is added to your review queue and the organiser is notified.', ok: 'Judge this event',
    onOk: () => { if (judgesOf(e.id).length >= e.judgesNeeded) { alertBox('This place has just been filled', 'Another judge took the last place.'); return; } u.events = (u.events || []).concat(e.id);
      notify([e.organiser], { ev: e.id, type: 'system', title: `${u.name} joined as a judge`, body: `${e.name} · ${judgesOf(e.id).length} of ${e.judgesNeeded} judges assigned.`, hash: '#/judges' }); log('Joined as judge', e.name, 'Picked an open place', e.id); commit('You are now a judge for ' + e.name); } }); };
  defineApp({ role: 'judge', routes: R.concat([[/^\/notifications$/, notifPage]], CMS.routes), nav, actions });
})();
