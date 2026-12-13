/* Participant prototype: my events, workspace, submission, team, topic change, Q&A, results, profile. */
(function () {
  const R = [], route = (re, fn) => R.push([re, fn]);
  const U = () => me();
  const live = e => e.status === 'live';
  const inWindow = (t, m) => ['open', 'grace'].includes(msState(m)) || (t.lateOk || []).includes(m.id);
  const dis = why => why ? ` aria-disabled="true" data-why="${esc(why)}" title="${esc(why)}"` : '';
  const ctx = p => { const e = evt(p.ev); const t = e && myTeam(e.id, U().id); return { e, t }; };
  const eCr = (e, last) => last ? [['My events', '#/'], [e.name, '#/e/' + e.id], [last]] : [['My events', '#/'], [e.name]];
  const awaitingTeam = (e, t) => ticketsOf(e.id).filter(k => k.team === t.id && ['Awaiting team', 'Open', 'Reopened'].includes(k.status)).length;
  const closedBanner = e => e.status === 'participation_closed' ? `<div class="banner warn"><b>This event is closed for participants.</b> You can view everything your team submitted. Results will be shared by the organiser.</div>`
    : e.status === 'evaluation_closed' ? `<div class="banner warn"><b>Evaluation is complete.</b> Results will be disclosed by the organiser.</div>` : e.status === 'disclosed' ? `<div class="banner info">Results were disclosed. This event is read-only.</div>` : '';

  function nav(p, cur) {
    const u = U(), myMiss = db.teams.filter(t => t.members.includes(u.id) && live(evt(t.ev))).some(t => missing(u, evt(t.ev)).length);
    let h = navItem('#/', 'My events', 'home', cur) + CMS.messagesNav(cur) + CMS.forumNav(cur) + navItem('#/notifications', 'Notifications', 'notifications', cur, unread()) + navItem('#/profile', 'My profile', 'profile', cur, myMiss ? '!' : '') + CMS.surveyNav(cur);
    const { e, t } = p.ev ? ctx(p) : {};
    if (e && t) h += `<div class="lbl">${esc(e.name)}</div>` + navItem('#/e/' + e.id, 'Workspace', 'ws', cur) + navItem(`#/e/${e.id}/team`, e.mode === 'Team' ? 'Team' : 'My entry', 'team', cur) +
      (qaMs(e.id).length || ticketsOf(e.id).some(k => k.team === t.id) ? navItem(`#/e/${e.id}/qa`, 'Q&A', 'qa', cur, awaitingTeam(e, t)) : '') + navItem(`#/e/${e.id}/results`, 'Results', 'results', cur) + navItem(`#/e/${e.id}/help`, 'Rules & help', 'help', cur);
    return h;
  }
  const notIn = e => ({ nav: 'home', crumbs: [['My events', '#/'], [e ? e.name : 'Event']], html: `<div class="tbl">${empty({ icon: 'info', title: 'You are not part of this event', desc: 'Register or join a team from My events.', cta: '<a class="btn o sm" href="#/">Go to My events</a>' })}</div>` });

  /* ================= Home ================= */
  route(/^\/$/, () => {
    const u = U(), mine = db.teams.filter(t => t.members.includes(u.id)), items = [];
    mine.forEach(t => {
      const e = evt(t.ev); if (!live(e) || t.status !== 'active') return;
      const m = msOf(e.id).find(x => x.teamSubmits && inWindow(t, x) && !latest(t, x)) || nextMs(e.id);
      if (m && m.teamSubmits) { const l = latest(t, m), b = blockers(t, m, null);
        items.push({ at: m.deadline, h: `<b>${m.seq} · ${esc(m.name)} due</b><div class="sub">${esc(e.name)} · ${esc(t.name)} · ${l ? 'Submitted v' + l.version + '. You can resubmit until the deadline.' : b.length ? 'Locked: ' + esc(b[0]) : 'Not submitted yet.'}</div>`, when: `<b>${fmt(m.deadline)}</b><div class="sub">${left(m.deadline)}</div>`, btn: `<a class="btn ${l ? 'o' : 'p'} sm" href="#/e/${e.id}/submit/${m.id}">${t.spoc === u.id ? 'Open submission' : 'View submission'}</a>` }); }
      if (e.mode === 'Team' && t.topicStatus === 'change') items.push({ at: '0', h: `<b>Your topic needs a change</b><div class="sub">${esc(e.name)} · ${esc((t.topicFlag || {}).reason || '')}. ${t.spoc === u.id ? 'Send the corrected topic to the organiser by email or Messages.' : 'Your team lead sends the corrected topic to the organiser.'}</div>`, when: '<b>Action needed</b>', btn: `<a class="btn o sm" href="#/e/${e.id}/team">View topic</a>` });
      if (e.mode === 'Team' && !t.topic && t.spoc === u.id) items.push({ at: '0', h: `<b>Add your team's topic</b><div class="sub">${esc(e.name)} · the organiser approves it</div>`, when: '<b>Action needed</b>', btn: `<a class="btn p sm" href="#/e/${e.id}/team">Add topic</a>` });
      ticketsOf(e.id).filter(k => k.team === t.id && ['Awaiting team', 'Open', 'Reopened'].includes(k.status) && msById(k.ms).qa).forEach(k => items.push({ at: '9', h: `<b>${k.id} · ${esc(k.subject)}</b><div class="sub">${esc(e.name)} · question from the organiser · any member can reply</div>`, when: '<b>Awaiting your team</b>', btn: `<a class="btn o sm" href="#/e/${e.id}/qa">Reply</a>` }));
      if (missing(u, e).length) items.push({ at: '0', h: `<b>Complete your profile</b><div class="sub">You are missing ${esc(missing(u, e).join(', '))}. ${esc(t.name)} cannot submit until you add ${missing(u, e).length > 1 ? 'them' : 'it'}.</div>`, when: '<b>Action needed</b>', btn: '<a class="btn p sm" href="#/profile">Complete profile</a>' });
    });
    items.sort((a, b) => a.at.localeCompare(b.at));
    const open = db.events.filter(e => live(e) && e.selfReg && !myTeam(e.id, u.id));
    return {
      nav: 'home', crumbs: [['My events']],
      html: `<div class="ph"><div><h1>My events</h1><p>Competitions you are part of, and events open to join. Signed in with your PlacementHub account.</p></div></div>
      <h2 class="h3" style="margin-bottom:8px">Coming up</h2>
      ${items.length ? `<div class="tbl"><table class="t"><tbody>${items.map(i => `<tr><td style="width:170px">${i.when}</td><td>${i.h}</td><td class="right">${i.btn}</td></tr>`).join('')}</tbody></table></div>` : `<div class="tbl">${empty({ icon: 'check', title: 'Nothing due', desc: 'Upcoming deadlines, questions and reminders appear here.' })}</div>`}
      <h2 class="h3 mt6" style="margin-bottom:8px">My events</h2>
      ${mine.length ? `<div class="tbl"><table class="t"><thead><tr><th>Event</th><th>${'Team'}</th><th>My role</th><th>Progress</th><th>Status</th><th><span class="sr-only">Open</span></th></tr></thead><tbody>${mine.map(t => { const e = evt(t.ev), ms = msOf(e.id), cur = nextMs(e.id); return `<tr><td><a class="lnk" href="#/e/${e.id}">${esc(e.name)}</a><div class="sub">${esc(e.sponsor || '')}</div></td><td>${esc(t.name)}</td><td>${t.spoc === u.id ? 'Team Leader (SPOC)' : 'Member'}</td><td class="xs">${live(e) ? (cur ? cur.seq + ' of ' + ms.length + ' · ' + cur.name : 'Between stages') : e.status === 'disclosed' ? 'Completed' : 'Submissions closed'}</td><td>${t.status !== 'active' ? teamBadge(t.status) : evBadge(e.status)}</td><td class="right"><a class="btn o sm" href="#/e/${e.id}">Open</a></td></tr>`; }).join('')}</tbody></table></div>`
        : `<div class="tbl">${empty({ icon: 'plus', title: 'You are not in any event yet', desc: 'Register for an open event below.' })}</div>`}
      <h2 class="h3 mt6" style="margin-bottom:8px">Open to join</h2>
      ${open.length ? `<div class="grid2">${open.map(e => { const m = msOf(e.id)[0]; return `<div class="card"><div class="row between"><b>${esc(e.name)}</b>${evBadge(e.status)}</div><p class="xs muted mt1">${esc(e.desc)}</p><div class="xs mt2">${e.mode === 'Team' ? `Team of ${e.teamMin} to ${e.teamMax}` : 'Individual entry'} · ${plural(teamsOf(e.id).length, 'entry', 'entries')} so far${m ? ' · closes ' + fmt(msOf(e.id).slice(-1)[0].deadline) : ''}</div><div class="row wrap mt3"><button type="button" class="btn p sm" data-a="${e.mode === 'Team' ? 'createTeam' : 'register'}" data-x="${e.id}">${e.mode === 'Team' ? 'Create a team' : 'Register'}</button>${e.mode === 'Team' ? `<button type="button" class="btn o sm" data-a="joinTeam" data-x="${e.id}">Join with a team code</button>` : ''}</div></div>`; }).join('')}</div>`
        : `<div class="tbl">${empty({ icon: 'info', title: 'No events open for self-registration', desc: 'Events where the organiser lets students register themselves appear here. For other events, your college adds you and you get an email.' })}</div>`}`
    };
  });

  /* ================= Workspace ================= */
  route(/^\/e\/(?<ev>e\d+)$/, p => {
    const { e, t } = ctx(p); if (!e) return null; if (!t) return notIn(e);
    const u = U(), spoc = t.spoc === u.id, g = gaps(t);
    const status = t.status === 'overdue' ? `<div class="alert red" style="margin-bottom:12px"><span class="ico">!</span><div><b>Your team is overdue.</b> You missed a deadline and the 1 day grace period. The organiser will decide whether you can continue.</div></div>`
      : t.status === 'closed' ? `<div class="alert red" style="margin-bottom:12px"><span class="ico">!</span><div><b>Your participation was closed.</b> ${esc(t.closedReason || '')} You keep read-only access.</div></div>`
        : t.status === 'eliminated' ? `<div class="alert info" style="margin-bottom:12px"><span class="ico">i</span><div><b>Your team did not progress past an elimination round.</b> Feedback from judges is on the Results page.</div></div>` : '';
    const gate = g.length && live(e) && t.status === 'active' ? `<div class="alert red" style="margin-bottom:12px"><span class="ico">${ic('lock')}</span><div class="grow"><b>Submissions are locked.</b> ${g.map(x => `${esc(x.u.name)}${x.u.id === u.id ? ' (you)' : ''} is missing ${esc(x.miss.join(', '))}.`).join(' ')} Every member needs a complete profile before the team can submit.</div>${g.some(x => x.u.id === u.id) ? '<a class="btn p sm" href="#/profile">Complete my profile</a>' : `<a class="btn o sm" href="#/e/${e.id}/team">See team status</a>`}</div>` : '';
    const rows = msOf(e.id).map(m => {
      const st = msState(m), l = latest(t, m), d = draftOf(t, m), dc = isPub(m) ? decision(m, t) : '', can = m.teamSubmits && inWindow(t, m) && live(e) && t.status === 'active';
      const prev = msOf(e.id).filter(x => x.seq < m.seq && x.teamSubmits).pop();
      const cur = can && !l;
      let info = '';
      if (m.teamSubmits && (st === 'open' || st === 'grace')) info = `<div class="xs mt1">Due <b>${fmt(m.deadline)} IST</b> · ${left(m.deadline)}</div><div class="xs muted">${st === 'grace' ? '<b>Grace period:</b> the deadline has passed. Submit before ' + fmt(new Date(Date.parse(m.deadline) + DAY).toISOString()) + '.' : 'If you miss it: a 1 day grace period, then the organiser can close your participation.'}</div>`;
      else if (st === 'upcoming') info = `<div class="xs muted mt1">Opens ${fmt(m.opens)}${prev && !latest(t, prev) ? ' · needs ' + prev.seq + ' · ' + prev.name : ''}</div>`;
      else if (!m.teamSubmits) info = `<div class="xs muted mt1">Judges and organiser only · ${fmt(m.opens)} to ${fmt(m.deadline)}</div>`;
      if ((t.lateOk || []).includes(m.id) && !l) info += '<div class="xs mt1"><b>Late submission allowed</b> by the organiser.</div>';
      const sub = l ? `Submitted v${l.version} · ${fmt(l.at)}` : d ? `Draft saved ${fmt(d.at)}` : m.teamSubmits ? 'Not submitted' : '';
      const btn = m.teamSubmits && (can || l || d) ? `<a class="btn ${cur && spoc ? 'p' : 'o'} sm" href="#/e/${e.id}/submit/${m.id}">${spoc && can ? (d ? 'Continue draft' : l ? 'Resubmit' : 'Start submission') : 'View submission'}</a>` : '';
      return `<div class="ms${st === 'upcoming' ? ' lock' : ''}"${cur ? ' style="border-color:hsl(var(--primary))"' : ''}><div class="row between wrap top"><div><span class="row wrap"><span class="mono xs">${m.seq}</span><b>${esc(m.name)}</b>${isFirst(m) ? '<span class="tag">First</span>' : ''}${isLast(m) ? '<span class="tag">Last</span>' : ''}${msBadge(m)}${dc ? decBadge(dc) : ''}</span>${info}<div class="xs muted mt1">${sub}${m.qa ? (sub ? ' · ' : '') + 'Q&A on' : ''}</div></div>${btn}</div></div>`;
    }).join('');
    return {
      nav: 'ws', crumbs: eCr(e), banner: closedBanner(e),
      html: `<div class="ph"><div><div class="row wrap"><h1>${esc(t.name)}</h1>${teamBadge(t.status)}</div><p>${esc(e.name)}${e.mode === 'Team' ? ' · Topic: ' + esc(t.topic || 'not added yet') + ' ' + CMS.topicBadge(t) : ''} · You are ${spoc ? 'the Team Leader (SPOC)' : 'a team member'}</p></div></div>${status}${gate}
        <h2 class="h3" style="margin-bottom:8px">Stages</h2>${rows}
        <div class="grid2 mt4">${CMS.teamSlots(t)}${venueCard(e)}</div>
        ${!spoc && live(e) ? `<p class="note mt3">Only the Team Leader, ${esc(user(t.spoc).name)}, can submit. You can view submissions and reply to Q&amp;A.</p>` : ''}`
    };
  });

  /* ================= Submission ================= */
  route(/^\/e\/(?<ev>e\d+)\/submit\/(?<ms>\w+)$/, p => {
    const { e, t } = ctx(p), m = msById(p.ms); if (!e || !m || m.ev !== e.id) return null; if (!t) return notIn(e);
    const u = U(), spoc = t.spoc === u.id, l = latest(t, m), d = draftOf(t, m), lim = e.limits;
    UI.sub = { ev: e.id, ms: m.id, team: t.id };
    const editWhy = !spoc ? `Only the Team Leader (${user(t.spoc).name}) can upload and submit.` : !live(e) ? 'Submissions are closed for this event.' : t.status !== 'active' ? 'Your team cannot submit right now.' : !inWindow(t, m) ? (msState(m) === 'upcoming' ? m.name + ' opens ' + fmt(m.opens) + '.' : 'The deadline and grace period have passed.') : '';
    const bl = blockers(t, m, u.id), w = d || { files: [], links: [], summary: '' };
    const has = w.files.length + w.links.length + (w.summary || '').length > 0;
    const submitWhy = editWhy || bl[0] || (!has ? 'Add at least one file, link or summary.' : '');
    const nextV = (l ? l.version : 0) + 1, maxV = e.maxVersions || 3, usedV = subs(t, m).length;
    const rubric = judgedStage(m) ? `<div class="card"><h2 class="h3">How this stage is judged</h2><p class="xs muted mt1">${isLast(m) ? 'This is the final stage. ' : ''}${m.presentation === 'live' ? 'Your team presents to a judge in its session slot. ' : ''}Judges score each point from 0 to 10, and the organiser decides the final result. Only your latest version is judged.</p><ul class="xs" style="margin:8px 0 0 18px;padding:0">${rubricOf(e.id).map(c => `<li><b>${esc(c[1])}</b>${c[2] ? ': ' + esc(c[2]) : ''}</li>`).join('')}</ul></div>`
      : `<div class="card"><h2 class="h3">How this stage is reviewed</h2><p class="xs mt1">The organiser reviews this stage${m.gonogo ? ' and decides which teams go on to the next stage' : ''}. Only your latest version is reviewed. Feedback appears on your Results page as soon as the organiser writes it.</p><p class="xs muted mt2">Judges score only the final stage, using the event's judging criteria: ${rubricOf(e.id).map(c => esc(c[1])).join(', ')}.</p></div>`;
    const versions = `<div class="card"><h2 class="h3">Versions</h2><div class="tbl mt2"><table class="t"><tbody>${d && spoc ? `<tr><td class="mono">v${nextV}</td><td class="xs">Draft · ${fmt(d.at)}</td><td class="xs muted">Not submitted</td></tr>` : ''}${subs(t, m).map(s => `<tr><td class="mono">v${s.version}</td><td class="xs">${fmt(s.at)}<div class="sub">${esc(user(s.by).name)} · ${plural(s.files.length, 'file')}, ${plural(s.links.length, 'link')}${s.late ? ' · late' : ''}</div></td><td class="xs"><button type="button" class="ulink xs" data-a="tk" data-x="v${s.id}" aria-expanded="${!!UI.open['v' + s.id]}">${UI.open['v' + s.id] ? 'Hide' : 'View'}</button></td></tr>${UI.open['v' + s.id] ? `<tr><td colspan="3">${viewSub(s)}</td></tr>` : ''}`).join('') || (d && spoc ? '' : '<tr><td class="xs muted">No versions yet.</td></tr>')}</tbody></table></div><p class="xs muted mt2">${usedV} of ${maxV} versions used. Submitted versions cannot be changed or deleted. The latest version is the one judged.</p></div>`;
    if (editWhy) {
      return { nav: 'ws', crumbs: eCr(e, m.seq + ' · ' + m.name), banner: closedBanner(e),
        html: `<div class="ph"><div><h1>${esc(m.name)}</h1><p>${m.seq} of ${msOf(e.id).length} · Due ${fmt(m.deadline)} IST${l ? ' · Submitted v' + l.version : ''}</p></div>${subBadge(t, m)}</div>
        <div class="alert info xs" style="margin-bottom:12px"><span class="ico">i</span><div>${esc(editWhy)} ${spoc ? '' : 'You can view files and versions, and reply to Q&A.'}</div></div>
        <div class="split"><div>${l ? `<h2 class="h3">Latest version · v${l.version} · ${fmt(l.at)} by ${esc(user(l.by).name)}</h2><div class="mt2">${viewSub(l)}</div>` : `<div class="tbl">${empty({ icon: 'upload', title: 'Nothing submitted yet', desc: d ? 'The Team Leader has a draft in progress. Drafts are not visible to judges.' : 'The Team Leader has not started this submission.' })}</div>`}${d && !spoc ? `<p class="note mt3">Draft v${nextV} by ${esc(user(d.by).name)}, last saved ${fmt(d.at)}: ${plural(d.files.length, 'file')}, ${plural(d.links.length, 'link')}.</p>` : ''}</div><div class="col">${versions}${rubric}</div></div>` };
    }
    const errs = (UI.upErr || []).map(x => `<div class="errt">${esc(x)}</div>`).join('');
    const checks = [[spoc, 'You are the Team Leader (SPOC)'], [!gaps(t).length, `All ${t.members.length} member profiles complete (${t.members.length - gaps(t).length} of ${t.members.length})`],
      [!bl.some(x => /^Complete /.test(x)), 'Previous stage completed'], [inWindow(t, m), msState(m) === 'grace' ? 'Within the grace period' : 'Before the deadline'], [usedV < maxV, `Versions left: ${Math.max(0, maxV - usedV)} of ${maxV}`], [has, 'At least one file, link or summary']];
    return {
      nav: 'ws', crumbs: eCr(e, m.seq + ' · ' + m.name),
      html: `<div class="ph"><div><h1>${esc(m.name)}</h1><p>${m.seq} of ${msOf(e.id).length} · Due ${fmt(m.deadline)} IST · ${left(m.deadline)}${d ? ' · Draft saved ' + fmt(d.at) : ''}</p></div>${d ? B('s-pend', 'Draft v' + nextV) : subBadge(t, m)}</div>
      ${m.instructions ? `<p class="note" style="margin-bottom:14px">${esc(m.instructions)}</p>` : ''}
      <div class="split"><div>
        ${(m.uploadNames || []).length ? `<div class="card" style="margin-bottom:12px"><h2 class="h3">What to upload</h2><ul class="xs" style="margin:6px 0 0 18px;padding:0">${m.uploadNames.map(n => `<li>${esc(n)}${w.files.some(f => f.item === n) ? ' · ' + B('s-ok', 'Added') : ''}</li>`).join('')}</ul><p class="xs muted mt1">Choose which item each file is. This stage is still one submission.</p></div>` : ''}
        ${m.accepts.includes('Files') ? `<h2 class="h3">Files</h2><div class="dz mt2" id="dz"><b>Drop files here</b> or <button type="button" class="btn o sm" data-a="pick">${ic('upload')} Browse files</button><div class="xs muted mt1">Any format: documents, spreadsheets, PDF, PowerPoint and more · up to ${lim.files} files · ${lim.fileMB} MB each</div><input type="file" id="fpick" multiple hidden></div>${errs}
          <div class="col mt2">${w.files.map((f, i) => `<div class="file"><span class="ft">${esc(ext(f.name))}</span><span class="grow">${esc(f.name)}<div class="xxs muted">${size(f.size)} · uploaded</div></span>${(m.uploadNames || []).length ? `<label class="sr-only" for="fi-${i}">Which item is ${esc(f.name)}</label><select class="in sm" id="fi-${i}" data-ch="fileItem" data-x="${i}" style="max-width:180px"><option value="">Which item?</option>${m.uploadNames.map(n => `<option${f.item === n ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>` : ''}<button type="button" class="btn ic" data-a="rmFile" data-x="${i}" aria-label="Remove ${esc(f.name)}">${ic('x')}</button></div>`).join('')}</div>
          <div class="xs muted mt1">${w.files.length} of ${lim.files} files · ${size(w.files.reduce((n, f) => n + f.size, 0))} used</div>` : ''}
        ${m.accepts.includes('Links') || m.accepts.includes('Files') ? `<h2 class="h3 mt4">Links</h2><p class="xs muted mt1">Use a link instead of a file when the file is too large or in a format that cannot be uploaded, or to share extra material: customer interviews on YouTube, survey results or recordings on Google Drive, a demo or a shared document.</p><div class="col mt2">${w.links.map((x, i) => `<div class="file"><span class="ft">URL</span><span class="grow" style="overflow-wrap:anywhere">${esc(x.url)}<div class="xxs muted">${esc(x.label || 'No label')} · checked ${fmt(x.checked)} · reachable</div></span><button type="button" class="btn ic" data-a="rmLink" data-x="${i}" aria-label="Remove link ${esc(x.label || x.url)}">${ic('x')}</button></div>`).join('')}
          <div class="row wrap"><label class="sr-only" for="lnkUrl">Link URL</label><input class="in grow" id="lnkUrl" placeholder="Paste a link (https://)" style="min-width:220px"><label class="sr-only" for="lnkLbl">Link label</label><input class="in" id="lnkLbl" placeholder="Label (optional)" style="width:180px"><button type="button" class="btn o sm" data-a="addLink">${ic('link')} Add link</button></div></div>
          <div class="xs muted mt1">${w.links.length} of ${lim.links} links · make sure anyone with the link can view it</div>` : ''}
        ${m.accepts.includes('Text') ? `<h2 class="h3 mt4"><label for="sumTxt">Summary</label></h2><textarea class="in mt2" id="sumTxt" maxlength="2000" rows="4" data-ch="sumSave" placeholder="A short summary of this version">${esc(w.summary)}</textarea><div class="xs muted mt1">${(w.summary || '').length} of 2,000 characters · saved when you leave the box</div>` : ''}
        <div class="row between wrap mt4" style="border-top:1px solid hsl(var(--border));padding-top:10px"><span class="xs muted">Drafts save automatically and are not visible to judges.</span><span class="row"><button type="button" class="btn o" data-a="saveDraft">Save draft</button><button type="button" class="btn p" data-a="submitVer"${dis(submitWhy)}>Submit version ${nextV} of ${maxV}</button></span></div>
        ${submitWhy ? `<div class="errt right">Can't submit yet: ${esc(submitWhy)}</div>` : ''}
      </div><div class="col"><div class="card"><h2 class="h3">Before you submit</h2><ul class="col g2 xs mt2" style="list-style:none;padding:0;margin:8px 0 0">${checks.map(c => `<li class="row">${c[0] ? B('s-ok', 'Done') : B('s-red', 'Missing')}<span>${esc(c[1])}</span></li>`).join('')}</ul></div>${versions}${rubric}</div></div>`,
      after: () => {
        const inp = $('#fpick'), dz = $('#dz');
        if (inp) inp.addEventListener('change', () => { addFiles([...inp.files]); inp.value = ''; });
        if (dz) { ['dragenter', 'dragover'].forEach(n => dz.addEventListener(n, ev => { ev.preventDefault(); dz.classList.add('over'); })); ['dragleave', 'drop'].forEach(n => dz.addEventListener(n, ev => { ev.preventDefault(); dz.classList.remove('over'); })); dz.addEventListener('drop', ev => addFiles([...ev.dataTransfer.files])); }
        const li = $('#lnkUrl'); if (li) li.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); A.addLink(); } });
      }
    };
  });
  const viewSub = s => `<div class="col g2">${s.files.map(f => `<div class="file"><span class="ft">${esc(ext(f.name))}</span><span class="grow">${esc(f.name)}<div class="xxs muted">${f.item ? esc(f.item) + ' · ' : ''}${size(f.size)}</div></span><button type="button" class="btn o sm" data-a="download" data-x="${esc(f.name)}">Download</button></div>`).join('')}${s.links.map(x => `<div class="file"><span class="ft">URL</span><span class="grow" style="overflow-wrap:anywhere">${esc(x.label || x.url)}<div class="xxs muted">${esc(x.url)}</div></span><button type="button" class="btn o sm" data-a="download" data-x="${esc(x.url)}">Open link</button></div>`).join('')}${s.summary ? `<div class="note">${esc(s.summary)}</div>` : ''}${!s.files.length && !s.links.length && !s.summary ? '<div class="xs muted">Empty version.</div>' : ''}</div>`;
  function ensureDraft() {
    const c = UI.sub, t = team(c.team), m = msById(c.ms); let d = draftOf(t, m);
    if (!d) { const l = latest(t, m); d = { id: nid('s'), team: t.id, ms: m.id, version: (l ? l.version : 0) + 1, status: 'draft', at: stamp(), by: me().id, files: l ? l.files.slice() : [], links: l ? l.links.slice() : [], summary: l ? l.summary : '' }; db.submissions.push(d); }
    return d;
  }
  function addFiles(list) {
    if (!list.length) return;
    const e = evt(UI.sub.ev), lim = e.limits, d = ensureDraft(), errs = []; let n = 0;
    list.forEach(f => {
      if (d.files.length >= lim.files) errs.push(`${f.name}: you can add up to ${lim.files} files.`);
      else if (f.size > lim.fileMB * 1048576) errs.push(`${f.name} is ${size(f.size)}, larger than the ${lim.fileMB} MB limit. Upload it to Google Drive or YouTube and add the link below instead.`);
      else if (d.files.some(x => x.name === f.name)) errs.push(`${f.name} is already in this version.`);
      else { d.files.push({ name: f.name, size: f.size || 1024 }); n++; }
    });
    d.at = stamp(); UI.upErr = errs;
    commit(n ? `${plural(n, 'file')} added. Draft saved.` + (errs.length ? ` ${plural(errs.length, 'file')} could not be added.` : '') : 'No files were added.');
  }

  /* ================= Team ================= */
  route(/^\/e\/(?<ev>e\d+)\/team$/, p => {
    const { e, t } = ctx(p); if (!e) return null; if (!t) return notIn(e);
    const u = U(), spoc = t.spoc === u.id, canEdit = live(e) && t.status === 'active', g = gaps(t);
    const full = t.members.length >= e.teamMax;
    return {
      nav: 'team', crumbs: eCr(e, e.mode === 'Team' ? 'Team' : 'My entry'), banner: closedBanner(e),
      html: `<div class="ph"><div><h1>${e.mode === 'Team' ? esc(t.name) : 'My entry'}</h1><p>${e.mode === 'Team' ? `${t.members.length} of ${e.teamMax} members · minimum ${e.teamMin} · ` : ''}Each participant can be in only one team in this event (D02).</p></div>${e.mode === 'Team' && spoc ? `<button type="button" class="btn o" data-a="invite"${dis(!canEdit ? 'Team changes are closed.' : full ? `The team is full (${e.teamMax} members).` : '')}>${ic('plus')} Add member</button>` : ''}</div>
      <div class="row xs"><span class="b">Team profile completeness</span><div class="progress grow" style="max-width:240px"><i style="width:${Math.round((t.members.length - g.length) / t.members.length * 100)}%"></i></div><span>${t.members.length - g.length} of ${plural(t.members.length, 'member')} complete</span></div>
      <div class="tbl mt3"><table class="t"><thead><tr><th>Member</th><th>Role</th><th>Profile</th><th>Missing mandatory fields</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>${t.members.map(id => { const x = user(id), mi = missing(x, e); return `<tr><td><span class="row"><span class="av sm" aria-hidden="true">${esc(initials(x.name))}</span>${esc(x.name)}${id === u.id ? ' (you)' : ''}</span></td><td>${t.spoc === id ? 'Team Leader (SPOC)' : 'Member'}</td><td>${mi.length ? B('s-red', 'Incomplete') : B('s-ok', 'Complete')}</td><td class="xs${mi.length ? '' : ' muted'}">${mi.length ? esc(mi.join(', ')) : 'None'}</td><td><div class="acts">${mi.length && id !== u.id ? `<button type="button" class="btn o sm" data-a="nudge" data-x="${id}">Send reminder</button>` : ''}${mi.length && id === u.id ? '<a class="btn p sm" href="#/profile">Complete profile</a>' : ''}${spoc && canEdit && id !== u.id && e.mode === 'Team' ? `<button type="button" class="btn g sm" data-a="makeSpoc" data-x="${id}">Make SPOC</button><button type="button" class="btn g sm" data-a="removeMember" data-x="${id}">Remove</button>` : ''}</div></td></tr>`; }).join('')}</tbody></table></div>
      <p class="note mt3">The team can submit only when every member has filled in all mandatory profile fields. Optional fields do not count.</p>
      ${e.mode === 'Team' ? (t.spoc === u.id ? `<p class="note mt2">As team lead you talk to the organiser in <a class="ulink" href="#/messages">Messages</a>. Each message is also emailed via ${CMS.MAIL} to the rest of the team.</p>` : `<p class="note mt2">Your team lead, ${esc(user(t.spoc).name)}, talks to the organiser for the team. You receive a copy of every message by email.</p>`) : ''}
      ${e.mode === 'Team' ? `<h2 class="h3 mt6">Topic</h2><div class="card mt2"><div class="row between wrap"><div><div class="m">${esc(t.topic || 'No topic yet')}</div><div class="xs muted mt1">The organiser approves every topic. The team name cannot be changed.</div></div><span class="row">${CMS.topicBadge(t)}${!t.topic && spoc && canEdit ? '<button type="button" class="btn p sm" data-a="setTopic">Add topic</button>' : ''}</span></div>
        ${t.topicStatus === 'change' && t.topicFlag ? `<div class="alert red xs mt3"><span class="ico">!</span><div><b>The organiser asked for a new topic.</b> Reason: ${esc(t.topicFlag.reason)}. ${spoc ? `Send the corrected topic to the organiser by email or in <a class="ulink" href="#/messages">Messages</a>. The organiser enters it here.` : `Your team lead, ${esc(user(t.spoc).name)}, sends the corrected topic to the organiser.`}</div></div>` : t.topicStatus === 'pending' && t.topic ? '<p class="xs muted mt2">Waiting for the organiser to approve this topic. You can keep working on the stages.</p>' : ''}</div>
        ${t.history.length ? `<div class="tbl mt2"><table class="t"><thead><tr><th>When</th><th>Topic</th><th>What happened</th></tr></thead><tbody>${t.history.slice().reverse().map(h => `<tr><td class="xs">${fmt(h.at)}</td><td class="xs">${esc(h.to || '')}</td><td class="xs">${esc(CMS.topicHist(h))}</td></tr>`).join('')}</tbody></table></div>` : ''}
        ${e.selfReg && spoc ? `<div class="card mt4"><h2 class="h3">Team code</h2><p class="xs mt1">Share this code with your teammates. They sign in, choose <b>Join with a team code</b> on My events and enter it.</p><div class="row mt2"><span class="mono b" style="font-size:18px;letter-spacing:.08em">${esc(t.code)}</span><button type="button" class="btn o sm" data-a="copyCode" data-x="${esc(t.code)}">Copy code</button></div></div>` : ''}
        ${!spoc && canEdit ? '<button type="button" class="btn dg sm mt4" data-a="leaveTeam">Leave team</button>' : ''}` : ''}`
    };
  });

  /* ================= Q&A ================= */
  route(/^\/e\/(?<ev>e\d+)\/qa$/, p => {
    const { e, t } = ctx(p); if (!e) return null; if (!t) return notIn(e);
    const f = UI.tab.pqa || 'all', all = ticketsOf(e.id).filter(k => k.team === t.id);
    const list = all.filter(k => f === 'all' || (f === 'wait' ? ['Awaiting team', 'Open', 'Reopened'].includes(k.status) : k.status === 'Resolved'));
    const canReply = k => live(e) && ['active', 'overdue'].includes(t.status) && msById(k.ms).qa;
    return {
      nav: 'qa', crumbs: eCr(e, 'Q&A'), banner: closedBanner(e),
      html: `<div class="ph"><div><h1>Questions from the organiser</h1><p>The organiser opens questions for your team (D05). Anyone in the team can reply (D03). Q&amp;A is only available where the organiser has turned it on.</p></div></div>
      <div class="tabs" role="tablist">${[['all', 'All ' + all.length], ['wait', 'Awaiting your team ' + awaitingTeam(e, t)], ['done', 'Resolved ' + all.filter(k => k.status === 'Resolved').length]].map(([k, l]) => `<button type="button" role="tab" class="tab${f === k ? ' on' : ''}" aria-selected="${f === k}" data-a="setTab" data-x="pqa|${k}">${l}</button>`).join('')}</div>
      ${ticketList(list, { canReply, readOnlyNote: k => !live(e) ? 'Replies are closed because the event is closed for participants.' : !msById(k.ms).qa ? 'Q&A is closed for ' + msById(k.ms).name + '. The ticket is read-only.' : 'Your team can no longer reply.', emptyTitle: 'No questions yet', emptyDesc: 'When the organiser asks your team a question, it appears here and you get a notification.' })}
      <p class="note mt3">There is no "Ask a question" button because only the organiser opens tickets. For questions about the rules, see <a class="ulink" href="#/e/${e.id}/help">Rules &amp; help</a>.</p>`
    };
  });

  /* ================= Rules & help (rules written by the organiser, fixed help text, contact) ================= */
  route(/^\/e\/(?<ev>e\d+)\/help$/, p => {
    const { e, t } = ctx(p); if (!e) return null; if (!t) return notIn(e);
    const c = e.contact || {}, org = user(e.organiser), stages = msOf(e.id).filter(m => m.teamSubmits || isLast(m));
    const FAQ = [['How do we submit?', 'Only the Team Leader submits. Add files, links or a short summary, then submit a version. Members can see every version.'],
      ['How many versions can we submit?', `Up to ${e.maxVersions || 3} per stage, until the deadline. The latest version is the one reviewed.`],
      ['What if a file cannot be uploaded?', 'If a file is too large or in a format that cannot be uploaded, upload it to Google Drive or YouTube and add the link instead.'],
      ['What if we miss a deadline?', 'There is a 1 day grace period. After that the organiser decides whether your team can continue.'],
      ['Why is submitting locked?', 'Every member must complete the mandatory fields of their profile. The Team page shows who is missing what.'],
      ['Who reviews our work?', 'The organiser reviews the earlier stages. Judges score the final stage. Feedback appears on the Results page as soon as it is written.'],
      ['How do we ask a question?', 'The Team Leader messages the organiser in Messages; a copy is emailed to the rest of the team. The organiser may also open a Q&A ticket for your team.']];
    return {
      nav: 'help', crumbs: eCr(e, 'Rules & help'), banner: closedBanner(e),
      html: `<div class="ph"><div><h1>Rules &amp; help</h1><p>${esc(e.name)}</p></div></div>
      <div class="split"><div>
        <div class="card"><h2 class="h3">Event rules</h2>${(e.rules || []).length ? `<ol class="xs" style="margin:8px 0 0 18px;padding:0">${e.rules.map(r => `<li class="mt2"><b>${esc(r.title)}</b><div style="white-space:pre-wrap">${esc(r.text)}</div></li>`).join('')}</ol>` : '<p class="xs muted mt2">The organiser has not added rules for this event yet.</p>'}</div>
        <div class="card mt3"><h2 class="h3">Key dates (IST)</h2><div class="tbl mt2"><table class="t"><tbody>${stages.map(m => `<tr><td class="xs"><b>${m.seq} · ${esc(m.name)}</b></td><td class="xs">${fmt(m.opens)} to ${fmt(m.deadline)}</td></tr>`).join('')}</tbody></table></div></div>
        <div class="card mt3"><h2 class="h3">Help</h2>${FAQ.map(q => `<details class="mt2"><summary class="xs b" style="cursor:pointer">${esc(q[0])}</summary><p class="xs mt1">${esc(q[1])}</p></details>`).join('')}</div></div>
      <div class="col"><div class="card"><h2 class="h3">Contact</h2><div class="m mt2">${esc(c.name || org.name)}</div><div class="xs muted">Organiser</div>
        <div class="xs mt2"><a class="ulink" href="mailto:${esc(c.email || org.email)}">${esc(c.email || org.email)}</a></div>${c.phone ? `<div class="xs mt1">${esc(c.phone)}</div>` : ''}${c.hours ? `<div class="xs muted mt1">${esc(c.hours)}</div>` : ''}
        ${t.spoc === U().id ? '<a class="btn o sm mt3" href="#/messages">Message the organiser</a>' : `<p class="xs muted mt3">Your Team Leader, ${esc(user(t.spoc).name)}, messages the organiser for the team.</p>`}</div>${venueCard(e)}</div></div>`
    };
  });

  /* ================= Results ================= */
  route(/^\/e\/(?<ev>e\d+)\/results$/, p => {
    const { e, t } = ctx(p); if (!e) return null; if (!t) return notIn(e);
    const shown = msOf(e.id).filter(m => isPub(m) || e.status === 'disclosed');
    // External feedback is shown as soon as a judge submits it, whatever the outcome
    const fb = msOf(e.id).flatMap(m => { let n = 0; return evalsFor(m, t).filter(v => v.status === 'submitted').map(v => ({ m, v, who: v.org ? 'Organiser' : 'Judge ' + (++n) })); });
    const fbShown = fb.filter(x => x.v.external || x.v.docs.some(d => d.vis === 'External'));
    if (!shown.length && !fbShown.length) return { nav: 'results', crumbs: eCr(e, 'Results'), banner: closedBanner(e), html: `<div class="ph"><div><h1>Results</h1></div></div><div class="tbl">${empty({ icon: 'clock', title: 'No feedback or results yet', desc: 'Feedback from the organiser (earlier stages) and judges (final stage) appears here as soon as it is saved. Go / No-Go results appear when the organiser publishes them.' })}</div>` };
    return {
      nav: 'results', crumbs: eCr(e, 'Results'), banner: closedBanner(e),
      html: `<div class="ph"><div><h1>Results</h1><p>${esc(t.name)} · ${esc(e.name)}</p></div><span class="row">${CMS.FEAT('certificates') && e.status === 'disclosed' ? `<button type="button" class="btn p" data-a="cert" data-x="${e.id}">Download certificate</button>` : ''}<button type="button" class="btn o" data-a="download" data-x="feedback.pdf">Download feedback (PDF)</button></span></div>
      ${e.status === 'disclosed' ? CMS.prizeCard(e, t) : ''}
      ${shown.length ? '' : '<p class="xs muted" style="margin-bottom:8px">No results published yet. Feedback from judges is below.</p>'}<div class="tbl"${shown.length ? '' : ' hidden'}><table class="t"><thead><tr><th>Stage</th><th>Outcome</th>${e.status === 'disclosed' && e.showScores ? '<th>Average score</th>' : ''}<th>Reviewed by</th></tr></thead><tbody>${shown.map(m => { const ev = evalsFor(m, t).filter(v => v.status === 'submitted' && !v.org), a = avg(ev.map(evalScore).filter(x => x != null)); return `<tr><td>${m.seq} · ${esc(m.name)}</td><td>${decBadge(decision(m, t)) || '<span class="xs muted">No decision for this stage</span>'}</td>${e.status === 'disclosed' && e.showScores ? `<td class="tnum">${a == null ? '–' : a.toFixed(1) + ' / 10'}</td>` : ''}<td class="xs">${judgedStage(m) ? plural(ev.length, 'judge') : 'Organiser'}</td></tr>`; }).join('')}</tbody></table></div>
      <h2 class="h3 mt6" style="margin-bottom:8px">Feedback</h2>
      ${fbShown.map(x => `<div class="card mt2"><div class="xs muted">${x.who} · ${x.m.seq} · ${esc(x.m.name)}</div><div class="xs mt1">${esc(x.v.external)}</div>${x.v.docs.filter(d => d.vis === 'External').map(d => `<div class="file mt2"><span class="ft">${esc(ext(d.name))}</span><span class="grow">${esc(d.name)}</span><button type="button" class="btn o sm" data-a="download" data-x="${esc(d.name)}">Download</button></div>`).join('')}</div>`).join('') || '<div class="xs muted">No external feedback yet.</div>'}
      <p class="note mt3">The organiser reviews the earlier stages and judges score the final stage. Feedback appears as soon as it is saved, whatever your result. Only feedback meant for your team is shown; judge names are hidden.</p>`
    };
  });

  /* ================= Profile (all PlacementHub student profile fields) ================= */
  const PTABS = [['about', 'About', ['About']], ['contact', 'Contact', ['Contact']], ['academics', 'Academics', ['Academics']], ['skills', 'Skills', ['Skills']], ['projects', 'Projects', ['Projects']],
    ['internships', 'Internships', ['Internships']], ['other', 'Other work', ['Other work']], ['activities', 'Activities', ['Activities']], ['links', 'Links', ['Links']], ['documents', 'Documents', ['Documents']], ['preferences', 'Preferences', ['Preferences']]];
  const ACT_FIELDS = [['title', 'Title', true], ['org', 'Organisation'], ['period', 'Period (e.g. Jun to Aug 2026)'], ['description', 'Description', false, 'textarea']];
  const LISTS = {
    projects: { one: 'project', fields: [['title', 'Project title', true], ['start', 'Start date', false, 'date'], ['end', 'End date', false, 'date'], ['description', 'Description', false, 'textarea'], ['tech', 'Tech stack (comma separated)'], ['url', 'Project link', false, 'url'], ['github', 'GitHub link', false, 'url']] },
    internships: { one: 'internship', fields: [['title', 'Role', true], ['org', 'Organisation', true], ['period', 'Period (e.g. Jun to Aug 2026)'], ['description', 'What you did and the outcome', false, 'textarea']] },
    other_work: { one: 'entry', fields: [['title', 'Work (freelance, research, part-time)', true], ['org', 'Organisation or client'], ['period', 'Period'], ['description', 'Description', false, 'textarea']] },
    responsibilities: { one: 'position', fields: ACT_FIELDS }, accomplishments: { one: 'accomplishment', fields: ACT_FIELDS }, volunteering: { one: 'entry', fields: ACT_FIELDS }, extracurriculars: { one: 'activity', fields: ACT_FIELDS },
    other_links: { one: 'link', fields: [['kind', 'Type', true, 'select', ['Website', 'Project / portfolio', 'Other']], ['title', 'Title'], ['url', 'Link', true, 'url']] },
    cvs: { one: 'CV', fields: [['label', 'CV label (up to 20 characters)', true], ['file', 'File (PDF or Word)', true, 'file']] }
  };
  const EDU = [['graduation', 'Graduation'], ['diploma', 'Diploma'], ['twelfth', 'Class XII'], ['tenth', 'Class X']];
  const profReq = (u, k) => { const evs = db.teams.filter(t => t.members.includes(u.id)).map(t => evt(t.ev)).filter(live); return evs.length ? evs.some(e => e.attrReq[k]) : ['full_name', 'email', 'college', 'branch', 'batch', 'roll', 'phone'].includes(k); };
  const tabMissing = (u, groups) => db.attrs.filter(a => groups.includes(a.group) && profReq(u, a.key) && !filled(u.profile, a.key));
  const tabHasData = (u, groups) => db.attrs.some(a => groups.includes(a.group) && !a.lock && a.key !== 'relocate' && filled(u.profile, a.key));
  function scalarField(u, a) {
    const v = u.profile[a.key], req = profReq(u, a.key), base = { value: v == null ? '' : v, req, opt: !req };
    if (a.lock) return F(a.label, 'p_' + a.key, Object.assign(base, { ro: true, help: 'From your college roster. Message the organiser if it is wrong.' }));
    const T = {
      gender: { type: 'select', options: [['', 'Choose'], 'Female', 'Male', 'Prefer not to say'] }, bio: { type: 'textarea', rows: 4, ph: 'A short professional summary' },
      comm_email: { type: 'email', help: 'Where you get alerts. Defaults to your college email.' }, personal_email: { type: 'email' }, phone: { type: 'tel', ph: '10-digit mobile number', attrs: 'inputmode="numeric"' }, alt_phone: { type: 'tel', ph: '10-digit mobile number', attrs: 'inputmode="numeric"' },
      addr_pin: { ph: '6 digits', attrs: 'inputmode="numeric" maxlength="6"' }, grad_year: { type: 'number', attrs: 'min="2000" max="2040"' }, batch: { type: 'number', attrs: 'min="2000" max="2040"', help: 'The year you joined.' },
      semester: { type: 'select', options: [['', 'Choose']].concat(Array.from({ length: 10 }, (_, i) => String(i + 1))) }, cgpa: { type: 'number', attrs: 'min="0" max="10" step="0.01"', help: 'Out of 10.' },
      tenth: { type: 'number', attrs: 'min="0" max="100" step="0.1"' }, twelfth: { type: 'number', attrs: 'min="0" max="100" step="0.1"' }, diploma: { type: 'number', attrs: 'min="0" max="100" step="0.1"', help: 'Leave empty if not applicable.' },
      backlogs_active: { type: 'number', attrs: 'min="0" max="50"' }, backlogs_total: { type: 'number', attrs: 'min="0" max="50"' },
      linkedin: { type: 'url', ph: 'https://linkedin.com/in/…' }, github: { type: 'url', ph: 'https://github.com/…' }, portfolio: { type: 'url', ph: 'https://' },
      salary_min: { type: 'number', attrs: 'min="0" step="10000"' }, salary_max: { type: 'number', attrs: 'min="0" step="10000"' }, locations: { ph: 'e.g. Pune, Bengaluru', help: 'Separate with commas.' },
      skills: { type: 'textarea', rows: 3, ph: 'e.g. Java, Python, Financial modelling', help: 'Separate skills with commas.' }
    }[a.key] || {};
    if (a.key === 'photo') return `<div class="fld"><span class="lbl">${esc(a.label)}${req ? ' <span class="req">*</span>' : ' <span class="xs muted">(optional)</span>'}</span><div class="row"><span class="av" aria-hidden="true">${esc(initials(u.name))}</span><span class="xs">${v ? esc(v) : 'No photo yet'}</span></div><label class="lbl mt2" for="p_photo_f">Upload a photo</label><input class="in" type="file" id="p_photo_f" accept="image/*"></div>`;
    if (a.key === 'relocate') return `<div class="fld"><span class="lbl">${esc(a.label)}</span><label class="chk"><input type="checkbox" name="p_relocate"${v !== false ? ' checked' : ''}> Yes, I am willing to relocate</label></div>`;
    return F(a.label, 'p_' + a.key, Object.assign(base, T));
  }
  function listSection(u, key, title) {
    const L = LISTS[key], rows = u.profile[key] || [], a = db.attrs.find(x => x.key === key), req = a && profReq(u, key);
    const line = r => key === 'cvs' ? `<b>${esc(r.label)}</b><div class="xxs muted">${esc(r.file)} · added ${esc(fmtD(r.at))}</div>` : key === 'other_links' ? `<b>${esc(r.title || r.kind)}</b><div class="xxs muted" style="overflow-wrap:anywhere">${esc(r.kind)} · ${esc(r.url)}</div>`
      : `<b>${esc(r.title)}</b><div class="xxs muted">${esc([r.org, r.period || [r.start && fmtD(r.start), r.end && fmtD(r.end)].filter(Boolean).join(' to '), r.tech].filter(Boolean).join(' · '))}</div>${r.description ? `<div class="xs mt1">${esc(r.description)}</div>` : ''}`;
    return `<div class="card mt3"><div class="row between wrap"><h3 class="h3">${esc(title)}${req ? ' <span class="req">*</span>' : ''}</h3><button type="button" class="btn o sm" data-a="profAdd" data-x="${key}"${key === 'cvs' && rows.length >= 5 ? ' aria-disabled="true" data-why="You can keep up to 5 CVs. Remove one first."' : ''}>${ic('plus')} Add ${esc(L.one)}</button></div>
      ${rows.length ? `<div class="col g2 mt2">${rows.map((r, i) => `<div class="file"><span class="grow">${line(r)}</span><button type="button" class="btn g sm" data-a="profEdit" data-x="${key}|${i}"${key === 'cvs' ? ' hidden' : ''}>Edit</button><button type="button" class="btn g sm" data-a="profDel" data-x="${key}|${i}" aria-label="Remove ${esc(r.title || r.label || L.one)}">Remove</button></div>`).join('')}</div>`
        : `<p class="xs muted mt2">Nothing added yet.${req ? ' At least one entry is mandatory for your events.' : ''}</p>`}</div>`;
  }
  route(/^\/profile$/, () => {
    const u = U(), cur = UI.tab.prof && PTABS.concat([['consent']]).some(t => t[0] === UI.tab.prof) ? UI.tab.prof : 'about';
    const miss = db.attrs.filter(a => profReq(u, a.key) && !filled(u.profile, a.key));
    const tabs = PTABS.concat(CMS.FEAT('consent') ? [['consent', 'Consent', []]] : []);
    const done = PTABS.filter(t => tabHasData(u, t[2])).length;
    const g = (PTABS.find(t => t[0] === cur) || [0, 0, []])[2], scal = db.attrs.filter(a => g.includes(a.group) && !a.list);
    const saveBar = `<div class="row between wrap mt3" style="border-top:1px solid hsl(var(--border));padding-top:10px"><span class="xs muted">${cur === 'about' || cur === 'academics' || cur === 'skills' || cur === 'links' ? 'Shared with judges: name, college, branch, batch, skills, links and about me. Contact details stay with the organiser.' : 'Visible to the organiser only.'}</span><button type="submit" class="btn p">Save ${esc((PTABS.find(t => t[0] === cur) || ['', 'profile'])[1].toLowerCase())}</button></div>`;
    let body = '';
    if (cur === 'consent') body = `<form id="pf" class="card" novalidate><h2 class="h2">Consent</h2><p class="xs muted mt1">The organiser asks before naming you in public posts. You can change this at any time.</p><div class="col mt3"><label class="chk"><input type="checkbox" id="cs_posts"${(u.consent || {}).posts ? ' checked' : ''}> I agree to be named in the event's LinkedIn and Instagram posts</label><label class="chk"><input type="checkbox" id="cs_photos"${(u.consent || {}).photos ? ' checked' : ''}> I agree that photos of me from the event can be used</label></div><div class="row mt3" style="justify-content:flex-end"><button type="submit" class="btn p">Save consent</button></div></form>`;
    else if (['projects', 'internships', 'other', 'documents'].includes(cur)) body = listSection(u, { projects: 'projects', internships: 'internships', other: 'other_work', documents: 'cvs' }[cur], { projects: 'Projects', internships: 'Internships', other: 'Other work (freelance, research, part-time)', documents: 'Résumé / CV' }[cur]);
    else if (cur === 'activities') body = [['responsibilities', 'Positions of responsibility'], ['accomplishments', 'Accomplishments'], ['volunteering', 'Volunteering'], ['extracurriculars', 'Extra-curricular activities']].map(([k, t]) => listSection(u, k, t)).join('');
    else {
      const edu = cur === 'academics' ? `<h3 class="h3 mt4">Education details</h3><div class="tbl mt2"><table class="t"><thead><tr><th>Level</th><th>Institution</th><th>Board / university</th><th>Year</th><th>Notes</th></tr></thead><tbody>${EDU.map(([k, l]) => { const r = (u.profile.education || {})[k] || {}; return `<tr><td class="xs b">${l}</td>${['institution', 'board', 'year', 'notes'].map(f => `<td><label class="sr-only" for="edu_${k}_${f}">${l} ${f}</label><input class="in sm" style="width:100%" id="edu_${k}_${f}" name="edu_${k}_${f}" value="${esc(r[f] || '')}"${f === 'year' ? ' inputmode="numeric" maxlength="4"' : ''}></td>`).join('')}</tr>`; }).join('')}</tbody></table></div>` : '';
      const extra = cur === 'links' ? listSection(u, 'other_links', 'Other links') : '';
      const chips = cur === 'skills' && u.profile.skills ? `<div class="row wrap g2 mb2" style="margin-bottom:10px">${String(u.profile.skills).split(',').map(x => x.trim()).filter(Boolean).map(x => `<span class="chip">${esc(x)}</span>`).join('')}</div>` : '';
      body = `<form id="pf" class="card" novalidate>${chips}<div class="grid3">${scal.map(a => scalarField(u, a)).join('')}</div>${edu}${saveBar}</form>${extra}`;
    }
    return {
      nav: 'profile', crumbs: [['My profile']],
      banner: miss.length ? `<div class="banner red">Your profile is missing ${plural(miss.length, 'mandatory field')}: ${esc(miss.map(a => a.label).join(', '))}. Your team cannot submit until you add ${miss.length > 1 ? 'them' : 'it'}.</div>` : '',
      html: `<div class="ph"><div><h1>My profile</h1><p>The same fields as your PlacementHub profile. The two systems are separate: changes here are not sent to PlacementHub. The organiser exports profiles from here and imports them into PlacementHub. Fields marked <span class="req">*</span> are mandatory for the events you are in (D07).</p></div><span class="xs muted">${done} of ${PTABS.length} sections have information</span></div>
        <div class="tabs" role="tablist" aria-label="Profile sections">${tabs.map(([k, l, gr]) => { const m = gr.length ? tabMissing(u, gr).length : 0; return `<button type="button" role="tab" class="tab${k === cur ? ' on' : ''}" aria-selected="${k === cur}" data-a="setTab" data-x="prof|${k}">${l}${m ? ' <span class="badge s-red" aria-label="' + m + ' missing">' + m + '</span>' : ''}</button>`; }).join('')}</div>
        ${body}`,
      after: () => { const f = $('#pf'); if (f) f.addEventListener('submit', ev => { ev.preventDefault(); saveProfile(cur); }); }
    };
  });
  // Notify teammates when a save unlocks a team's submission
  function profileChanged(u, before, msg) {
    const myTeams = db.teams.filter(t => t.members.includes(u.id) && live(evt(t.ev)));
    const unlocked = myTeams.filter(t => before.includes(t.id) && !gaps(t).length);
    unlocked.forEach(t => notify(t.members.filter(x => x !== u.id), { ev: t.ev, type: 'profile', title: 'All member profiles are complete', body: `${u.name} completed their profile. ${t.name} can now submit.`, hash: '#/e/' + t.ev }));
    log('Updated profile', u.name, msg || '');
    commit(unlocked.length ? `${msg ? msg + '. ' : 'Profile saved. '}${unlocked.map(t => t.name).join(', ')} can now submit.` : (msg || 'Profile saved'));
  }
  const blockedTeams = u => db.teams.filter(t => t.members.includes(u.id) && live(evt(t.ev)) && gaps(t).length).map(t => t.id);
  function saveProfile(tab) {
    const f = $('#pf'), u = U(); $$('[data-err]', f).forEach(n => n.remove()); $$('.err', f).forEach(n => n.classList.remove('err'));
    if (tab === 'consent') { u.consent = { posts: $('#cs_posts').checked, photos: $('#cs_photos').checked, at: stamp() }; log('Updated consent', u.name, ''); commit('Consent saved'); return; }
    const g = PTABS.find(t => t[0] === tab)[2], v = {};
    db.attrs.filter(a => g.includes(a.group) && !a.list && !a.lock).forEach(a => {
      if (a.key === 'photo') { const fi = $('#p_photo_f'); v.photo = fi && fi.files[0] ? fi.files[0].name : u.profile.photo || ''; return; }
      if (a.key === 'relocate') { v.relocate = $('[name=p_relocate]', f).checked; return; }
      const el = $(`[name=p_${a.key}]`, f); if (el) v[a.key] = el.value.trim();
    });
    let ok = true; const bad = (k, m) => { fieldError(f, 'p_' + k, m); ok = false; };
    const mobile = x => /^[6-9]\d{9}$/.test(x.replace(/[\s-]/g, '').replace(/^\+?91/, '')), mailOk = x => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x), url = x => /^https:\/\/\S+\.\S+/.test(x), num = (x, lo, hi) => x === '' || (!isNaN(+x) && +x >= lo && +x <= hi);
    ['comm_email', 'personal_email'].forEach(k => { if (v[k] && !mailOk(v[k])) bad(k, 'Enter a valid email address.'); });
    ['phone', 'alt_phone'].forEach(k => { if (v[k] && !mobile(v[k])) bad(k, 'Enter a 10-digit mobile number.'); });
    if (v.addr_pin && !/^\d{6}$/.test(v.addr_pin)) bad('addr_pin', 'Enter a 6-digit pincode.');
    if (!num(v.cgpa || '', 0, 10)) bad('cgpa', 'CGPA is out of 10.');
    ['tenth', 'twelfth', 'diploma'].forEach(k => { if (!num(v[k] || '', 0, 100)) bad(k, 'Enter a percentage from 0 to 100.'); });
    ['grad_year', 'batch'].forEach(k => { if (v[k] && !/^(19|20)\d\d$/.test(v[k])) bad(k, 'Enter a 4-digit year.'); });
    if (v.batch && v.grad_year && +v.grad_year < +v.batch) bad('grad_year', 'Graduation must be after the joining year.');
    ['backlogs_active', 'backlogs_total'].forEach(k => { if (!num(v[k] || '', 0, 50)) bad(k, 'Enter a whole number.'); });
    if (v.backlogs_active && v.backlogs_total && +v.backlogs_total < +v.backlogs_active) bad('backlogs_total', 'Total backlogs cannot be fewer than active backlogs.');
    ['linkedin', 'github', 'portfolio'].forEach(k => { if (v[k] && !url(v[k])) bad(k, 'Enter a full link starting with https://'); });
    if (v.salary_min && v.salary_max && +v.salary_max < +v.salary_min) bad('salary_max', 'The maximum must be at least the minimum.');
    if (tab === 'academics') EDU.forEach(([k]) => { const y = $(`[name=edu_${k}_year]`, f).value.trim(); if (y && !/^(19|20)\d\d$/.test(y)) { fieldError(f, `edu_${k}_year`, 'Year'); ok = false; } });
    if (!ok) { toast('Fix the highlighted fields.'); const b = $('.err', f); if (b) b.focus(); return; }
    const before = blockedTeams(u);
    Object.assign(u.profile, v);
    if (tab === 'academics') { u.profile.education = u.profile.education || {}; EDU.forEach(([k]) => { u.profile.education[k] = {}; ['institution', 'board', 'year', 'notes'].forEach(x => { u.profile.education[k][x] = $(`[name=edu_${k}_${x}]`, f).value.trim(); }); }); }
    profileChanged(u, before, (PTABS.find(t => t[0] === tab) || ['', 'Profile'])[1] + ' saved');
  }
  function listDialog(key, idx) {
    const u = U(), L = LISTS[key], rows = u.profile[key] = u.profile[key] || [], r = idx == null ? {} : rows[idx];
    modal({ title: (idx == null ? 'Add ' : 'Edit ') + L.one, ok: idx == null ? 'Add ' + L.one : 'Save ' + L.one,
      body: L.fields.map(([k, l, req, type, opts]) => type === 'file' ? `<div class="fld"><label class="lbl" for="lf_${k}">${esc(l)} <span class="req">*</span></label><input class="in" type="file" id="lf_${k}" name="${k}" accept=".pdf,.doc,.docx"><div class="help">Up to 5 MB. Stored on AWS S3.</div></div>`
        : F(l, k, { req, opt: !req, value: r[k] || '', type: type === 'textarea' ? 'textarea' : type === 'select' ? 'select' : type || 'text', options: opts, rows: 3, attrs: key === 'cvs' && k === 'label' ? 'maxlength="20"' : '' })).join(''),
      onOk: (v, f) => {
        let ok = true;
        L.fields.forEach(([k, l, req, type]) => {
          if (type === 'file') { const fi = $(`#lf_${k}`, f); if (!fi.files[0]) { fieldError(f, k, 'Choose a file.'); ok = false; } else if (fi.files[0].size > 5 * 1048576) { fieldError(f, k, 'The file is larger than 5 MB.'); ok = false; } else v[k] = fi.files[0].name; return; }
          if (req && !v[k]) { fieldError(f, k, 'This is required.'); ok = false; }
          if (type === 'url' && v[k] && !/^https:\/\/\S+\.\S+/.test(v[k])) { fieldError(f, k, 'Enter a full link starting with https://'); ok = false; }
        });
        if (v.start && v.end && v.end < v.start) { fieldError(f, 'end', 'The end date must be after the start date.'); ok = false; }
        if (key === 'cvs' && v.label && v.label.length > 20) { fieldError(f, 'label', 'Use 20 characters or fewer.'); ok = false; }
        if (!ok) return false;
        const before = blockedTeams(u), entry = Object.assign({}, r, v); if (key === 'cvs') entry.at = stamp().slice(0, 10);
        if (idx == null) rows.push(entry); else rows[idx] = entry;
        profileChanged(u, before, (idx == null ? 'Added ' : 'Updated ') + L.one);
      } });
  }

  /* ================= Actions ================= */
  const actions = {
    profAdd: x => listDialog(x),
    profEdit: x => { const [k, i] = x.split('|'); listDialog(k, +i); },
    profDel: x => { const [k, i] = x.split('|'), u = U(), rows = u.profile[k], r = rows[+i], L = LISTS[k];
      confirmBox({ title: `Remove this ${L.one}?`, sub: esc(r.title || r.label || r.url || ''), ok: 'Remove', danger: true, onOk: () => withUndo(() => { rows.splice(+i, 1); log('Removed profile entry', u.name, L.one); }, `${L.one[0].toUpperCase() + L.one.slice(1)} removed`) }); },
    pick: () => { const i = $('#fpick'); if (i) i.click(); },
    rmFile: x => { const d = ensureDraft(); const f = d.files.splice(+x, 1)[0]; d.at = stamp(); UI.upErr = []; commit(f.name + ' removed. Draft saved.'); },
    rmLink: x => { const d = ensureDraft(); d.links.splice(+x, 1); d.at = stamp(); commit('Link removed. Draft saved.'); },
    addLink: () => {
      const url = $('#lnkUrl').value.trim(), label = $('#lnkLbl').value.trim(), e = evt(UI.sub.ev);
      if (!/^https:\/\/[^\s/]+\.[^\s]+/i.test(url)) { toast('Enter a full link that starts with https://'); $('#lnkUrl').focus(); return; }
      const d = ensureDraft();
      if (d.links.length >= e.limits.links) { toast(`You can add up to ${e.limits.links} links.`); return; }
      if (d.links.some(l => l.url === url)) { toast('This link is already in the submission.'); return; }
      d.links.push({ url, label, checked: stamp(), ok: true }); d.at = stamp(); commit('Link added and checked. Draft saved.');
    },
    sumSave: (x, el) => { const d = ensureDraft(); d.summary = el.value.trim(); d.at = stamp(); save(); render(); },
    saveDraft: () => { const d = ensureDraft(), s = $('#sumTxt'); if (s) d.summary = s.value.trim(); d.at = stamp(); commit('Draft saved'); },
    submitVer: () => {
      const c = UI.sub, t = team(c.team), m = msById(c.ms), e = evt(c.ev), d = ensureDraft(), s = $('#sumTxt');
      if (s) d.summary = s.value.trim();
      const bl = blockers(t, m, me().id);
      if (bl.length) { save(); return alertBox("This version can't be submitted yet", bl.map(esc).join('<br>')); }
      if (!d.files.length && !d.links.length && !d.summary) { save(); return alertBox('Nothing to submit', 'Add at least one file, link or summary.'); }
      const l = latest(t, m), v = (l ? l.version : 0) + 1;
      confirmBox({ title: `Submit version ${v} of ${e.maxVersions || 3}?`, sub: `${esc(m.name)} · ${esc(t.name)}. Submitted versions cannot be changed. ${v < (e.maxVersions || 3) ? `You can submit ${plural((e.maxVersions || 3) - v, 'more version')} until the deadline. The latest one is judged.` : 'This is your last version for this stage.'}`, ok: `Submit version ${v}`,
        body: `<div class="tbl"><table class="t"><tbody><tr><td class="xs">Files</td><td class="right b tnum">${d.files.length}</td></tr><tr><td class="xs">Links</td><td class="right b tnum">${d.links.length}</td></tr><tr><td class="xs">Summary</td><td class="right xs">${d.summary ? plural(d.summary.length, 'character') : 'None'}</td></tr></tbody></table></div>`,
        onOk: () => {
          d.status = 'submitted'; d.version = v; d.at = stamp(); d.by = me().id; if (msState(m) === 'completed') d.late = true;
          notify(t.members.filter(x => x !== me().id), { ev: e.id, type: 'result', title: `Version ${v} submitted`, body: `${t.name} · ${m.seq} · ${m.name}. Submitted by ${me().name}.`, hash: '#/e/' + e.id });
          notify([e.organiser], { ev: e.id, type: 'system', title: `${t.name} submitted milestone ${m.seq}`, body: `Version ${v} · ${plural(d.files.length, 'file')}, ${plural(d.links.length, 'link')}.`, hash: `#/e/${e.id}/team/${t.id}` });
          log('Submitted version ' + v, `${t.name} · Milestone ${m.seq}`, `${plural(d.files.length, 'file')}, ${plural(d.links.length, 'link')}`, e.id);
          UI.upErr = []; save(); location.hash = '#/e/' + e.id; toast(`Version ${v} submitted. Your team and the organiser were notified.`);
        } });
    },
    fileItem: (x, el) => { const d = ensureDraft(), i = +x; d.files[i] = Object.assign({}, d.files[i], { item: el.value }); d.at = stamp(); commit(el.value ? `Marked as ${el.value}` : 'Label removed'); },
    download: x => toast(`Downloading ${x}. Files are served from AWS S3 with a short-lived link.`),
    register: x => { const e = evt(x), u = U();
      if (myTeam(e.id, u.id)) return alertBox('Already registered', 'You already have an entry in this event.');
      confirmBox({ title: `Register for ${e.name}?`, sub: 'Individual entry. You are the SPOC of your own entry and can submit once your profile is complete.', ok: 'Register',
        onOk: () => { const t = { id: 't' + (++db.seq.team), ev: e.id, name: u.name, spoc: u.id, members: [u.id], topic: 'Not set', status: 'active', topicStatus: 'approved', topicFlag: null, selfReg: true, history: [], created: stamp() }; t.code = teamCode(t);
          t.history.push({ at: t.created, from: '', to: t.topic, reqBy: u.id, appliedBy: '', state: 'initial' }); db.teams.push(t);
          notify([u.id], { ev: e.id, type: 'system', title: 'Registration confirmed', body: e.name + '. You can now submit.', hash: '#/e/' + e.id });
          log('Registered', u.name, 'Individual entry', e.id); save(); location.hash = '#/e/' + e.id; toast('Registered for ' + e.name); } }); },
    createTeam: x => { const e = evt(x), u = U();
      modal({ title: `Create a team for ${e.name}`, sub: `You become the Team Leader (SPOC). Teams have ${e.teamMin} to ${e.teamMax} members.`, ok: 'Create team', body: F('Team name', 'name', { req: true, attrs: 'maxlength="40"', help: 'The team name cannot be changed later.' }) + F('Topic', 'topic', { req: true, attrs: 'maxlength="120"', help: 'The organiser approves it. If it needs a change, you are told why by email.' }),
        onOk: (v, f) => { let ok = true; if (!v.name) { fieldError(f, 'name', 'Enter a team name.'); ok = false; } else if (teamsOf(e.id).some(t => t.name.toLowerCase() === v.name.toLowerCase())) { fieldError(f, 'name', 'Another team in this event already uses this name.'); ok = false; } if (!v.topic) { fieldError(f, 'topic', 'Enter your topic.'); ok = false; } if (!ok) return false;
          const other = myTeam(e.id, u.id); if (other) { fieldError(f, 'name', `You are already in ${other.name} for this event.`); return false; }
          const t = { id: 't' + (++db.seq.team), ev: e.id, name: v.name, spoc: u.id, members: [u.id], topic: v.topic, status: 'active', topicStatus: 'pending', topicFlag: null, selfReg: true, history: [], created: stamp() }; t.code = teamCode(t);
          t.history.push({ at: t.created, from: '', to: v.topic, reqBy: u.id, appliedBy: '', state: 'initial' }); db.teams.push(t);
          notify([e.organiser], { ev: e.id, type: 'topic', title: `New team ${v.name}: topic awaiting approval`, body: v.topic, hash: `#/e/${e.id}/team/${t.id}` });
          log('Created team', v.name, 'Self-registration · code ' + t.code, e.id); save(); location.hash = `#/e/${e.id}/team`; toast(`Team created. Share the code ${t.code} so teammates can join.`); } }); },
    joinTeam: x => { const e = evt(x), u = U();
      modal({ title: `Join a team in ${e.name}`, sub: 'Ask your team lead for the team code.', ok: 'Join team', body: F('Team code', 'code', { req: true, ph: 'ABC-DEF', attrs: 'maxlength="7" autocapitalize="characters" autocomplete="off"' }),
        onOk: (v, f) => { const k = v.code.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (k.length !== 6) { fieldError(f, 'code', 'Enter the 6-character code, for example ABC-DEF.'); return false; }
          const t = teamsOf(e.id).find(y => y.code.replace('-', '') === k); if (!t) { fieldError(f, 'code', 'No team in this event has this code. Check it with your team lead.'); return false; }
          const other = myTeam(e.id, u.id); if (other) { fieldError(f, 'code', `You are already in ${other.name} for this event. A student can be in only one team per event.`); return false; }
          if (t.status !== 'active') { fieldError(f, 'code', `${t.name} can no longer take members.`); return false; }
          if (t.members.length >= e.teamMax) { fieldError(f, 'code', `${t.name} is full (${e.teamMax} members).`); return false; }
          t.members.push(u.id); notify([t.spoc], { ev: e.id, type: 'system', title: `${u.name} joined ${t.name}`, body: `${e.name} · joined with the team code`, hash: '#/e/' + e.id + '/team' });
          log('Joined team with code', `${u.name} → ${t.name}`, '', e.id); save(); location.hash = `#/e/${e.id}/team`; toast(`You joined ${t.name}.`); } }); },
    copyCode: x => { (navigator.clipboard ? navigator.clipboard.writeText(x) : Promise.reject()).then(() => toast('Team code copied'), () => toast('Copy is not available here. Note the code: ' + x)); },
    setTopic: () => { const e = evt(UI.lastEv()), t = myTeam(e.id, U().id);
      modal({ title: `Add the topic for ${t.name}`, sub: 'The organiser approves it.', ok: 'Send for approval', body: F('Topic', 'topic', { req: true, attrs: 'maxlength="120"' }),
        onOk: (v, f) => { if (!v.topic) { fieldError(f, 'topic', 'Enter your topic.'); return false; } t.topic = v.topic; t.topicStatus = 'pending'; t.history.push({ at: stamp(), from: '', to: v.topic, reqBy: U().id, appliedBy: '', state: 'initial' });
          notify([e.organiser], { ev: e.id, type: 'topic', title: `${t.name}: topic awaiting approval`, body: v.topic, hash: `#/e/${e.id}/team/${t.id}` }); log('Added topic', t.name, v.topic, e.id); commit('Topic sent to the organiser for approval'); } }); },
    invite: () => { const e = evt(UI.lastEv()), t = myTeam(e.id, U().id);
      const pool = db.users.filter(x => x.role === 'participant' && !t.members.includes(x.id)).sort((a, b) => a.name.localeCompare(b.name));
      modal({ title: 'Add a member', sub: `${esc(t.name)} has ${e.teamMax - t.members.length} open ${e.teamMax - t.members.length === 1 ? 'place' : 'places'}. In the product the student accepts an invite; here they are added straight away.`, ok: 'Add member',
        body: F('Student', 'uid', { type: 'select', req: true, options: [['', 'Choose a student']].concat(pool.map(x => [x.id, `${x.name} · ${x.email}`])), help: 'Students from the PlacementHub master list of your college.' }),
        onOk: (v, f) => { if (!v.uid) { fieldError(f, 'uid', 'Choose a student.'); return false; }
          const x = user(v.uid), other = myTeam(e.id, x.id);
          if (other) { fieldError(f, 'uid', `${x.name} is already in team ${other.name} for this event. A participant can only be in one team per event.`); return false; }
          if (t.members.length >= e.teamMax) { fieldError(f, 'uid', 'The team is full.'); return false; }
          t.members.push(x.id);
          notify([x.id], { ev: e.id, type: 'system', title: `You joined ${t.name}`, body: `${e.name}. Complete your profile so the team can submit.`, hash: '#/e/' + e.id });
          log('Added team member', `${x.name} → ${t.name}`, '', e.id);
          const mi = missing(x, e); commit(`${x.name} added.` + (mi.length ? ` They are missing ${mi.join(', ')}, so submission is locked until they add ${mi.length > 1 ? 'them' : 'it'}.` : ''));
        } }); },
    nudge: x => { const e = evt(UI.lastEv()), t = myTeam(e.id, U().id), m = user(x);
      notify([x], { ev: e.id, type: 'profile', title: 'Complete your profile to unlock submission', body: `${U().name} reminded you. You are missing ${missing(m, e).join(', ')}.`, hash: '#/profile' }); log('Sent profile reminder', m.name, t.name, e.id); commit('Reminder sent to ' + m.name); },
    makeSpoc: x => { const e = evt(UI.lastEv()), t = myTeam(e.id, U().id), m = user(x);
      confirmBox({ title: `Make ${m.name} the Team Leader?`, sub: 'Only the Team Leader (SPOC) can submit and message the organiser. You become a member.', ok: 'Transfer SPOC role',
        onOk: () => { t.spoc = x; notify(t.members, { ev: e.id, type: 'system', title: `${m.name} is now the Team Leader`, body: t.name, hash: '#/e/' + e.id + '/team' }); log('Transferred SPOC role', t.name, 'To ' + m.name, e.id); commit(m.name + ' is now the Team Leader'); } }); },
    removeMember: x => { const e = evt(UI.lastEv()), t = myTeam(e.id, U().id), m = user(x);
      confirmBox({ title: `Remove ${m.name} from ${t.name}?`, sub: 'They lose access to the team workspace. Submitted versions stay as they are.', ok: 'Remove member', danger: true,
        onOk: () => withUndo(() => { t.members = t.members.filter(y => y !== x); notify([x], { ev: e.id, type: 'system', title: `You were removed from ${t.name}`, body: e.name, hash: '#/' }); log('Removed team member', `${m.name} from ${t.name}`, '', e.id); }, m.name + ' removed') }); },
    leaveTeam: () => { const e = evt(UI.lastEv()), t = myTeam(e.id, U().id);
      confirmBox({ title: `Leave ${t.name}?`, sub: 'You lose access to the team workspace for this event. The Team Leader can add you again.', ok: 'Leave team', danger: true,
        onOk: () => { t.members = t.members.filter(y => y !== U().id); notify([t.spoc], { ev: e.id, type: 'system', title: `${U().name} left ${t.name}`, body: e.name, hash: '#/e/' + e.id + '/team' }); log('Left team', t.name, U().name, e.id); save(); location.hash = '#/'; toast('You left ' + t.name); } }); },
  };
  UI.lastEv = () => (location.hash.match(/#\/e\/(e\d+)/) || [])[1];

  defineApp({ role: 'participant', routes: R.concat([[/^\/notifications$/, notifPage]], CMS.routes, CMS.forumRoutes), nav, actions, menu: () => '<a class="mi" role="menuitem" href="#/profile">My profile</a>' });
})();
