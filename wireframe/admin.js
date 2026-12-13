/* Platform admin prototype: judge accounts, audit log, all events, platform settings. */
(function () {
  const R = [], route = (re, fn) => R.push([re, fn]);
  const JS = { active: ['s-ok', 'Active'], invited: ['s-warn', 'Invited'], disabled: ['s-pend', 'Disabled'] };
  const judges = () => db.users.filter(u => u.role === 'judge');
  const inDays = d => ist(NOW + d * DAY);

  function nav(p, cur) {
    return navItem('#/', 'Judge accounts', 'judges', cur, judges().filter(u => u.status === 'invited').length) + navItem('#/audit', 'Audit log', 'audit', cur) + navItem('#/events', 'All events', 'events', cur) + navItem('#/colleges', 'Colleges', 'colleges', cur, db.colleges.filter(c => !c.verifiedBy).length, 'house') +
      navItem('#/settings', 'Platform settings', 'settings', cur) + navItem('#/notifications', 'Notifications', 'notifications', cur, unread());
  }

  route(/^\/$/, () => ({
    nav: 'judges', crumbs: [['Judge accounts']],
    html: `<div class="ph"><div><h1>Judge accounts</h1><p>Judges cannot register themselves. Create an account here and the judge gets a one-time link to set a password.</p></div><button type="button" class="btn p" data-a="newJudge">${ic('plus')} Create judge</button></div>` +
      table('judges', {
        noun: 'judges', key: r => r.id, name: r => r.name, rows: judges(), search: r => r.name + ' ' + r.email + ' ' + (r.org || ''), ph: 'Search name, email or organisation', sort: 'name',
        filters: [{ key: 'st', label: 'Status', options: ['Active', 'Invited', 'Disabled'], get: r => JS[r.status][1] }, { key: 'ev', label: 'Event', options: db.events.map(e => e.name), match: (r, v) => (r.events || []).some(id => evt(id).name === v) }],
        bulk: [{ label: 'Resend set-password link', run: (ids, done) => { const inv = ids.map(user).filter(u => u.status === 'invited'); done(); if (!inv.length) return alertBox('No invited judges selected', 'Only judges who have not signed in yet need a new link.'); inv.forEach(resend); commit(`New link sent to ${plural(inv.length, 'judge')}`); } },
          { label: 'Disable', danger: true, run: (ids, done) => { const list = ids.map(user).filter(u => u.status !== 'disabled'); confirmBox({ title: `Disable ${plural(list.length, 'judge account')}?`, sub: 'They are signed out and cannot sign in. Their past evaluations are kept.', ok: 'Disable', danger: true, onOk: () => { done(); withUndo(() => list.forEach(u => { u.status = 'disabled'; log('Disabled judge account', u.name, ''); }), plural(list.length, 'account') + ' disabled'); } }); } }],
        cols: [
          { key: 'name', label: 'Judge', sort: r => r.name.replace(/^Dr\.\s*/, ''), render: r => `<b>${esc(r.name)}</b><div class="sub">${esc(r.email)}</div>` },
          { key: 'org', label: 'Organisation', sort: r => r.org || '', render: r => `<span class="xs">${esc(r.org || '')}</span>` },
          { key: 'events', label: 'Events', render: r => `<span class="xs">${(r.events || []).map(id => esc(evt(id).name)).join(', ') || 'None'}</span>` },
          { key: 'st', label: 'Status', sort: r => r.status, render: r => B(JS[r.status][0], JS[r.status][1]) + (r.status === 'invited' && r.linkExp ? `<div class="sub">Link expires ${fmt(r.linkExp)}</div>` : '') },
          { key: 'last', label: 'Last sign-in', sort: r => r.lastIn || '', render: r => `<span class="xs">${r.lastIn ? fmt(r.lastIn) : 'Never'}</span>` },
          { key: 'act', label: '', render: r => `<div class="acts">${r.status === 'invited' ? `<button type="button" class="btn o sm" data-a="resend" data-x="${r.id}">Resend link</button>` : ''}<button type="button" class="btn g sm" data-a="assign" data-x="${r.id}">Assign events</button>${r.status === 'disabled' ? `<button type="button" class="btn g sm" data-a="enable" data-x="${r.id}">Enable</button>` : `<button type="button" class="btn g sm" data-a="disable" data-x="${r.id}">Disable</button>`}</div>` }]
      })
  }));

  route(/^\/audit$/, () => {
    const acts = [...new Set(db.audit.map(a => a.action))].sort();
    return {
      nav: 'audit', crumbs: [['Audit log']],
      html: `<div class="ph"><div><h1>Audit log</h1><p>A permanent record of important actions across all roles, including the ones you make in this prototype. Entries cannot be edited or deleted.</p></div><button type="button" class="btn o" data-a="exportAudit">Export</button></div>` +
        table('audit', {
          noun: 'entries', noun1: 'entry', key: r => r.id, rows: db.audit, search: r => r.action + ' ' + r.obj + ' ' + r.note + ' ' + user(r.who).name, ph: 'Search actor, action or object', sort: 'at', dir: 'desc',
          filters: [{ key: 'act', label: 'Action', options: acts, get: r => r.action }, { key: 'ev', label: 'Event', options: db.events.map(e => e.name), get: r => r.ev ? evt(r.ev).name : '' }],
          cols: [
            { key: 'at', label: 'When', sort: r => r.at, render: r => `<span class="xs" style="white-space:nowrap">${fmt(r.at)}</span>` },
            { key: 'who', label: 'Actor', sort: r => user(r.who).name, render: r => { const u = user(r.who); return `<span class="xs">${esc(u.name)}<div class="sub">${esc(ROLE_TITLE[u.role] || 'System')}</div></span>`; } },
            { key: 'action', label: 'Action', sort: r => r.action, render: r => `<span class="xs">${esc(r.action)}</span>` },
            { key: 'obj', label: 'Object', render: r => `<span class="xs">${esc(r.obj)}</span>` },
            { key: 'ev', label: 'Event', render: r => `<span class="xs">${r.ev ? esc(evt(r.ev).name) : 'Platform'}</span>` },
            { key: 'note', label: 'Notes', render: r => `<span class="xs">${esc(r.note)}</span>` }]
        })
    };
  });

  route(/^\/events$/, () => ({
    nav: 'events', crumbs: [['All events']],
    html: `<div class="ph"><div><h1>All events</h1><p>Every event on the platform. Organisers manage their own events.</p></div></div>` +
      table('aev', {
        noun: 'events', key: r => r.id, rows: db.events, search: r => r.name, sort: 'name',
        cols: [{ key: 'name', label: 'Event', sort: r => r.name, render: r => `<b>${esc(r.name)}</b>` }, { key: 'st', label: 'Status', sort: r => LIFE.indexOf(r.status), render: r => evBadge(r.status) }, { key: 'org', label: 'Organiser', render: r => esc(user(r.organiser).name) },
          { key: 'n', label: 'Entries', sort: r => teamsOf(r.id).length, render: r => `<span class="tnum">${teamsOf(r.id).length}</span>` }, { key: 'j', label: 'Judges', render: r => `<span class="xs">${judgesOf(r.id).map(u => esc(u.name)).join(', ') || 'None'}</span>` }]
      })
  }));

  route(/^\/colleges$/, () => CMS.collegesPage('admin'));
  route(/^\/settings$/, () => {
    const I = db.integrations, sw = (k, l) => `<div class="row between" style="padding:8px 0;border-bottom:1px solid hsl(var(--border))"><span class="xs">${l}</span><button type="button" class="sw${I[k] ? ' on' : ''}" role="switch" aria-checked="${!!I[k]}" aria-label="${esc(l)}" data-a="integ" data-x="${k}"></button></div>`;
    return {
      nav: 'settings', crumbs: [['Platform settings']],
      html: `<div class="ph"><div><h1>Platform settings</h1><p>Apply to all workspaces. The Competition Management System is an independent application that works with PlacementHub (D01).</p></div></div>
      <div class="grid2"><section class="card"><div class="row between"><h2 class="h3">PlacementHub</h2>${B('s-ok', 'Connected')}</div><p class="xs muted mt1">Production · placementhub.in · last sync ${fmt(new Date(NOW).toISOString())}</p><div class="mt2">${sw('sso', 'Sign in with a PlacementHub account')}${sw('profile', 'Pull student profile attributes')}${sw('deeplink', 'Show "Open in Competitions" on PlacementHub hackathon listings')}${sw('results', 'Send final results to the student record')}</div></section>
      <section class="card"><div class="row between"><h2 class="h3">File storage</h2>${B('s-ok', 'AWS S3')}</div><p class="xs muted mt1">ap-south-1 · private bucket · encrypted at rest (D08)</p><div class="col g2 xs mt3"><span>Default max file size: 25 MB</span><span>Default files per submission: 10</span><span>Default links per submission: 10</span><span>Virus scan on upload: on</span><span>Download links valid for: 15 minutes</span></div><p class="note mt3">Event organisers can change limits per event. The upload screen enforces them; a server-side check is recommended in the SaaS review.</p></section>
      <section class="card"><div class="row between"><h2 class="h3">AI provider</h2>${B('s-ok', 'Connected')}</div><p class="xs muted mt1">Used only on demand by organisers. The API key is stored on the server and never sent to browsers.</p>
        <div class="fld mt3"><label class="lbl" for="aiProv">Provider</label><select class="in" id="aiProv" data-ch="aiProv">${['NVIDIA NIM', 'OpenAI', 'Azure OpenAI', 'Amazon Bedrock'].map(x => `<option${x === I.aiProvider ? ' selected' : ''}>${x}</option>`).join('')}</select></div>
        <div class="fld"><label class="lbl" for="aiKey">API key</label><input class="in" id="aiKey" type="password" value="nvapi-••••••••••••3f9a" readonly><div class="help">Shown masked. Replacing the key is done in the server secrets store.</div></div>
        ${sw('aiSum', 'Document summaries (organiser generates on demand)')}${sw('aiPost', 'LinkedIn post drafts (organiser generates on demand)')}</section>
      <section class="card"><div class="row between"><h2 class="h3">Email service</h2>${B('s-ok', 'ZeptoMail')}</div><p class="xs muted mt1">ZeptoMail (shared with PlacementHub) · sender competitions@placementhub.in. Used for announcements, message copies to team members, and sign-in links.</p><div class="xs mt3">${plural(db.notifs.length, 'system event')} raised so far in this demo. Each one is also sent by email when the template is on.</div></section>
      <section class="card"><h2 class="h3">Policies</h2><div class="col g2 xs mt2"><span>Grace period after a missed deadline: <b>1 day</b> (D06)</span><span>Topic: <b>approved by the organiser</b>; team names never change (D04)</span><span>Versions per stage: <b>3</b>, the latest is judged</span><span>Teams per participant per event: <b>1</b> (D02)</span><span>Who opens Q&amp;A tickets: <b>Organiser</b> (D05)</span><span>Who can reply in Q&amp;A: <b>Any team member</b> (D03)</span><span>Closure: <b>participants first, then judges and organiser; organiser discloses</b> (D09)</span></div></section></div>`
    };
  });

  function resend(u) { u.linkExp = inDays(5); notify([me().id], { ev: null, type: 'system', title: 'Judge credentials sent to ' + u.name, body: 'New one-time link. It expires ' + fmt(u.linkExp) + '.', hash: '#/' }); log('Resent set-password link', u.name, 'Expires ' + fmt(u.linkExp)); }
  const evChecks = (sel) => `<fieldset style="border:0;padding:0;margin:0 0 14px"><legend class="lbl">Assign to events</legend><div class="col g2">${db.events.map(e => `<label class="chk"><input type="checkbox" name="events" value="${e.id}"${(sel || []).includes(e.id) ? ' checked' : ''}>${esc(e.name)} <span class="xs muted">${EVS[e.status][1]}</span></label>`).join('')}</div></fieldset>`;
  const actions = {
    newJudge: () => modal({ title: 'Create judge', sub: 'The judge gets an email with a one-time link to set a password. You never see or send the password.', ok: 'Create and send link', sheet: true,
      body: `<div class="grid2">${F('First name', 'first', { req: true })}${F('Last name', 'last', { req: true })}</div>${F('Email', 'email', { type: 'email', req: true, help: 'Checked against existing accounts, including PlacementHub users.' })}${F('Organisation', 'org', { opt: true })}${evChecks([])}${F('Link expires after', 'exp', { type: 'select', options: [['3', '3 days'], ['5', '5 days'], ['7', '7 days']], value: '5' })}<label class="chk"><input type="checkbox" name="mfa"> Require two-step verification</label>`,
      onOk: (v, f) => { let ok = true; if (!v.first) { fieldError(f, 'first', 'Enter a first name.'); ok = false; } if (!v.last) { fieldError(f, 'last', 'Enter a last name.'); ok = false; }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) { fieldError(f, 'email', 'Enter a valid email address.'); ok = false; }
        else { const ex = db.users.find(u => u.email.toLowerCase() === v.email.toLowerCase()); if (ex) { fieldError(f, 'email', `${ex.name} already uses this email as ${ROLE_TITLE[ex.role].toLowerCase()}.`); ok = false; } }
        if (!ok) return false;
        const u = { id: nid('u-j'), name: v.first + ' ' + v.last, role: 'judge', email: v.email, org: v.org || 'Independent', status: 'invited', events: v.events, lastIn: null, linkExp: inDays(+v.exp), mfa: v.mfa };
        db.users.push(u); log('Created judge account', u.name, 'Set-password link emailed');
        v.events.forEach(id => notify([evt(id).organiser], { ev: id, type: 'system', title: `${u.name} was assigned as a judge`, body: evt(id).name + '. They have not signed in yet.', hash: '#/e/' + id + '/evaluation' }));
        commit(`Judge account created. A one-time link was emailed to ${u.email}.`); } }),
    resend: x => { const u = user(x); resend(u); commit('New link sent to ' + u.name); },
    assign: x => { const u = user(x); modal({ title: `Assign events to ${u.name}`, ok: 'Save assignments', body: evChecks(u.events),
      onOk: v => { u.events = v.events; log('Changed judge assignments', u.name, v.events.map(id => evt(id).name).join(', ') || 'None'); commit('Assignments saved'); } }); },
    disable: x => { const u = user(x); confirmBox({ title: `Disable ${u.name}?`, sub: 'They are signed out and cannot sign in. Their past evaluations are kept and stay attributed to them.', ok: 'Disable account', danger: true, onOk: () => withUndo(() => { u.status = 'disabled'; log('Disabled judge account', u.name, ''); }, u.name + ' disabled') }); },
    enable: x => { const u = user(x); u.status = u.lastIn ? 'active' : 'invited'; log('Enabled judge account', u.name, ''); commit(u.name + ' enabled'); },
    exportAudit: () => { log('Exported audit log', 'Audit log', 'CSV'); commit('Audit log export prepared. Exports of personal data are logged.'); },
    aiProv: (x, el) => { db.integrations.aiProvider = el.value; log('Changed AI provider', el.value, ''); commit('AI provider set to ' + el.value); },
    colAdd: () => CMS.collegeDialog(),
    colEdit: x => CMS.collegeDialog(db.colleges.find(c => c.id === x)),
    integ: x => { db.integrations[x] = !db.integrations[x]; log('Changed PlacementHub integration', x, db.integrations[x] ? 'On' : 'Off'); commit('Integration setting saved'); }
  };

  defineApp({ role: 'admin', routes: R.concat([[/^\/notifications$/, notifPage]]), nav, actions });
})();
