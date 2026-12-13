/* Demo data for the prototype. Fictional people. "Today" is Wed 9 Dec 2026, 10:30 IST.
   makeSeed() builds a fresh copy; core.js stores it in localStorage so every role sees the same data. */
window.SEED_VERSION = 23;
window.makeSeed = function () {
  let s = 20261209;
  const rnd = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const pick = a => a[Math.floor(rnd() * a.length)];
  const T = x => x.replace(' ', 'T') + ':00+05:30';
  const slug = x => x.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const MB = x => Math.round(x * 1048576);
  const db = { v: window.SEED_VERSION, tick: 0, seq: { n: 1000, ticket: 6, ev: 5, team: 0 },
    users: [], events: [], milestones: [], payouts: {}, teams: [], submissions: [], evals: [], decisions: {}, published: {}, tickets: [], notifs: [], audit: [], reminded: {},
    integrations: { sso: true, profile: true, deeplink: true, results: false } };
  let n = 0; const nid = p => p + (++n);

  /* Student profile = the PlacementHub student profile, field for field (sections as in PlacementHub).
     Each attribute can be made mandatory per event (D07). list: true = a repeating section (at least one entry when mandatory). */
  db.attrs = [
    { key: 'full_name', label: 'Full name', group: 'About', lock: true },
    { key: 'photo', label: 'Profile photo', group: 'About' },
    { key: 'gender', label: 'Gender', group: 'About' },
    { key: 'bio', label: 'About me', group: 'About' },
    { key: 'skills', label: 'Skills', group: 'Skills' },
    { key: 'comm_email', label: 'Communication email', group: 'Contact' },
    { key: 'email', label: 'College email', group: 'Contact', lock: true },
    { key: 'personal_email', label: 'Personal email', group: 'Contact' },
    { key: 'phone', label: 'Primary mobile', group: 'Contact' },
    { key: 'alt_phone', label: 'Other mobile', group: 'Contact' },
    { key: 'addr_line1', label: 'Address', group: 'Contact' },
    { key: 'addr_city', label: 'City', group: 'Contact' },
    { key: 'addr_state', label: 'State', group: 'Contact' },
    { key: 'addr_pin', label: 'Pincode', group: 'Contact' },
    { key: 'college', label: 'College', group: 'Academics', lock: true },
    { key: 'degree', label: 'Degree / programme', group: 'Academics' },
    { key: 'department', label: 'Department', group: 'Academics' },
    { key: 'branch', label: 'Branch / specialisation', group: 'Academics' },
    { key: 'roll', label: 'Roll number / PRN', group: 'Academics' },
    { key: 'batch', label: 'Batch (joining year)', group: 'Academics' },
    { key: 'grad_year', label: 'Graduation year', group: 'Academics' },
    { key: 'semester', label: 'Current semester', group: 'Academics' },
    { key: 'cgpa', label: 'CGPA', group: 'Academics' },
    { key: 'tenth', label: 'Class X %', group: 'Academics' },
    { key: 'twelfth', label: 'Class XII %', group: 'Academics' },
    { key: 'diploma', label: 'Diploma %', group: 'Academics' },
    { key: 'backlogs_active', label: 'Active backlogs', group: 'Academics' },
    { key: 'backlogs_total', label: 'Total backlogs (history)', group: 'Academics' },
    { key: 'education', label: 'Education details (institution, board, year)', group: 'Academics', list: true },
    { key: 'projects', label: 'Projects', group: 'Projects', list: true },
    { key: 'internships', label: 'Internships', group: 'Internships', list: true },
    { key: 'other_work', label: 'Other work (freelance, research, part-time)', group: 'Other work', list: true },
    { key: 'responsibilities', label: 'Positions of responsibility', group: 'Activities', list: true },
    { key: 'accomplishments', label: 'Accomplishments', group: 'Activities', list: true },
    { key: 'volunteering', label: 'Volunteering', group: 'Activities', list: true },
    { key: 'extracurriculars', label: 'Extra-curricular activities', group: 'Activities', list: true },
    { key: 'linkedin', label: 'LinkedIn', group: 'Links' },
    { key: 'github', label: 'GitHub', group: 'Links' },
    { key: 'portfolio', label: 'Portfolio / website', group: 'Links' },
    { key: 'other_links', label: 'Other links', group: 'Links', list: true },
    { key: 'cvs', label: 'Résumé / CV', group: 'Documents', list: true },
    { key: 'salary_min', label: 'Expected salary, minimum (INR a year)', group: 'Preferences' },
    { key: 'salary_max', label: 'Expected salary, maximum (INR a year)', group: 'Preferences' },
    { key: 'locations', label: 'Preferred locations', group: 'Preferences' },
    { key: 'relocate', label: 'Willing to relocate', group: 'Preferences' }];
  const defReq = { full_name: true, email: true, college: true, branch: true, batch: true, roll: true, phone: true };

  /* ---------- people ---------- */
  const mail = x => x.toLowerCase().replace(/^(dr|prof)\.\s*/, '').replace(/[^a-z ]/g, '').trim().replace(/\s+/g, '.');
  function U(id, name, role, extra) { const u = Object.assign({ id, name, role, email: mail(name) + '@westbridge.edu' }, extra || {}); db.users.push(u); return u; }
  U('u-kavita', 'Kavita Menon', 'organiser');
  U('u-sandeep', 'Sandeep Jain', 'admin', { email: 'sandeep.jain@placementhub.in' });
  U('u-arvind', 'Dr. Arvind Kulkarni', 'judge', { org: 'Westbridge Institute of Technology', status: 'active', events: ['e1', 'e3'], lastIn: T('2026-12-09 09:12') });
  U('u-priya', 'Priya Deshmukh', 'judge', { email: 'priya.d@northwind.example', org: 'Northwind Capital', status: 'active', events: ['e1'], lastIn: T('2026-12-08 17:40') });
  U('u-sanjay', 'Sanjay Gupta', 'judge', { email: 'sanjay.gupta@example.com', org: 'Independent', status: 'invited', events: ['e1', 'e3'], lastIn: null, linkExp: T('2026-12-13 12:15') });
  U('u-lakshmi', 'Dr. Lakshmi Rao', 'judge', { email: 'l.rao@verdant.example', org: 'Verdant Energy', status: 'active', events: ['e3', 'e4'], lastIn: T('2026-12-03 15:00') });
  U('u-vikram', 'Vikram Chopra', 'judge', { email: 'v.chopra@metrolabs.example', org: 'Metro Labs', status: 'disabled', events: ['e4'], lastIn: T('2026-12-01 11:00') });
  U('u-meera', 'Prof. Meera Nair', 'faculty', { events: ['e1', 'e3', 'e4'], college: 'Westbridge Institute of Technology' });
  U('u-rahul', 'Prof. Rahul Bose', 'faculty', { events: ['e1', 'e2', 'e4'], college: 'Northfield College of Engineering' });
  U('u-anita', 'Anita Desai', 'sponsor', { email: 'anita.desai@northwind.example', org: 'Northwind Capital', events: ['e1'] });

  const FIRST = ['Vikram', 'Ananya', 'Karan', 'Meera', 'Arjun', 'Divya', 'Rahul', 'Sneha', 'Pooja', 'Tanvi', 'Nikhil', 'Aditi', 'Siddharth', 'Kavya', 'Manav', 'Riya', 'Yash', 'Zoya', 'Harsh', 'Pranav', 'Simran', 'Dev', 'Ritika', 'Omkar', 'Lakshmi', 'Isha', 'Aarav', 'Naina', 'Rehan', 'Tara', 'Varun', 'Mehul', 'Gauri', 'Arnav', 'Pallavi'];
  const LAST = ['Sharma', 'Iyer', 'Patel', 'Reddy', 'Nair', 'Gupta', 'Singh', 'Khan', 'Joshi', 'Mehta', 'Das', 'Bose', 'Rao', 'Kapoor', 'Menon', 'Shetty', 'Pillai', 'Chopra', 'Bhat', 'Kulkarni', 'Saxena', 'Agarwal'];
  const BR = ['Computer Science', 'Electronics', 'Mechanical', 'Information Technology', 'Civil', 'Management'];
  const used = new Set();
  let roll = 11;
  const COLLEGES = ['Westbridge Institute of Technology', 'Westbridge Institute of Technology', 'Northfield College of Engineering', 'Riverside School of Management'];
  // Extra profile values come from a name-based generator so the main random sequence (teams, scores) is unchanged.
  const hv = (str, k) => { let h = 2166136261; for (const ch of str + '|' + k) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
  const CITY = [['Pune', 'Maharashtra', '4110'], ['Mumbai', 'Maharashtra', '4000'], ['Nashik', 'Maharashtra', '4220'], ['Bengaluru', 'Karnataka', '5600'], ['Indore', 'Madhya Pradesh', '4520']];
  const DEG = { 'Computer Science': ['B.Tech', 'Computer Engineering'], Electronics: ['B.Tech', 'Electronics & Telecommunication'], Mechanical: ['B.Tech', 'Mechanical Engineering'], 'Information Technology': ['B.Tech', 'Information Technology'], Civil: ['B.Tech', 'Civil Engineering'], Management: ['MBA', 'Management Studies'] };
  function P(name, o) {
    o = o || {}; used.add(name);
    const prof = { full_name: name, email: mail(name) + '@westbridge.edu', college: o.college || pick(COLLEGES), branch: o.branch || pick(BR), batch: o.batch || pick(['2026', '2027', '2027', '2028']),
      roll: 'WIT2027-' + String(roll++).padStart(3, '0'), phone: '9' + String(Math.floor(rnd() * 1e9)).padStart(9, '0'), linkedin: '', github: '', skills: '', bio: '' };
    const r = k => hv(name, k), city = CITY[Math.floor(r('city') * CITY.length)], dg = DEG[prof.branch] || ['B.Tech', prof.branch];
    Object.assign(prof, {
      photo: '', gender: r('g') < 0.5 ? 'Female' : 'Male', comm_email: prof.email, personal_email: '', alt_phone: '',
      addr_line1: (1 + Math.floor(r('a') * 200)) + ', ' + ['MG Road', 'Station Road', 'Park Street', 'College Road', 'Lake View'][Math.floor(r('s') * 5)], addr_city: city[0], addr_state: city[1], addr_pin: city[2] + String(10 + Math.floor(r('p') * 89)),
      degree: dg[0], department: dg[1], grad_year: prof.batch, semester: String(5 + Math.floor(r('sem') * 3)),
      cgpa: (6.5 + r('cg') * 3).toFixed(2), tenth: (70 + r('x') * 28).toFixed(1), twelfth: (65 + r('xii') * 30).toFixed(1), diploma: '', backlogs_active: '0', backlogs_total: r('b') < 0.15 ? '1' : '0',
      education: { graduation: { institution: prof.college, board: 'Savitribai Phule Pune University', year: '', notes: '' }, twelfth: { institution: 'City Junior College', board: 'Maharashtra State Board', year: String(+prof.batch), notes: '' }, tenth: { institution: 'St. Mary\'s High School', board: 'CBSE', year: String(+prof.batch - 2), notes: '' }, diploma: { institution: '', board: '', year: '', notes: '' } },
      projects: [], internships: [], other_work: [], responsibilities: [], accomplishments: [], volunteering: [], extracurriculars: [], portfolio: '', other_links: [], cvs: [],
      salary_min: '', salary_max: '', locations: '', relocate: true });
    prof.batch = String(+prof.grad_year - (dg[0] === 'MBA' ? 2 : 4)); // PlacementHub batch = joining year
    prof.education.graduation.year = prof.grad_year; prof.education.twelfth.year = prof.batch; prof.education.tenth.year = String(+prof.batch - 2);
    return U('u-' + slug(name), name, 'participant', { profile: Object.assign(prof, o.prof || {}) });
  }
  function person() { let x; do { x = pick(FIRST) + ' ' + pick(LAST); } while (used.has(x)); return P(x); }
  const rohan = P('Rohan Sharma', { college: 'Westbridge Institute of Technology', branch: 'Computer Science', batch: '2027', prof: {
    phone: '', gender: 'Male', personal_email: 'rohan.sharma.dev@example.com', linkedin: 'https://linkedin.com/in/rohan-sharma-wit', github: 'https://github.com/rohan-sharma-wit',
    skills: 'Product management, Python, SQL, Financial modelling', bio: 'Final-year computer engineering student interested in fintech for small businesses.', grad_year: '2027', semester: '7', cgpa: '8.42', tenth: '91.4', twelfth: '88.2',
    addr_line1: '14, Lake View Apartments, Baner Road', addr_city: 'Pune', addr_state: 'Maharashtra', addr_pin: '411045',
    projects: [{ title: 'Invoice risk scorer', start: '2026-01-10', end: '2026-04-30', description: 'Scores unpaid MSME invoices for early-payment risk using payment history.', tech: 'Python, scikit-learn, Postgres', url: '', github: 'https://github.com/rohan-sharma-wit/invoice-risk' },
      { title: 'Campus canteen pre-order app', start: '2025-07-01', end: '2025-10-15', description: 'Order-ahead app used by about 400 students.', tech: 'React Native, Firebase', url: '', github: '' }],
    internships: [{ title: 'Product intern', org: 'Northwind Capital', period: 'May to Jul 2026', description: 'Worked on onboarding for small-business lending.' }],
    responsibilities: [{ title: 'Secretary, Entrepreneurship Cell', org: 'Westbridge Institute of Technology', period: '2025 to 2026', description: 'Ran a 12-week founder programme.' }],
    accomplishments: [{ title: 'Runner-up, Smart Mobility Hackathon', org: 'Metro Labs', period: '2026', description: '' }],
    cvs: [{ label: 'Product CV', file: 'rohan-sharma-product-cv.pdf', at: '2026-11-02' }],
    salary_min: '800000', salary_max: '1400000', locations: 'Pune, Bengaluru, Mumbai', relocate: true } });
  const neha = P('Neha Iyer', { college: 'Westbridge Institute of Technology', branch: 'Management', batch: '2027', prof: { skills: 'Market research, Excel' } });
  const aman = P('Aman Verma', { college: 'Westbridge Institute of Technology', branch: 'Electronics', batch: '2027', prof: { skills: 'Embedded systems, Python' } });
  const farhan = P('Farhan Khan');
  ['Ishaan Malhotra', 'Sara Thomas', 'Kabir Sethi', 'Diya Menon'].forEach(x => P(x)); // students not in any team yet

  /* ---------- events & milestones ---------- */
  const E = o => db.events.push(Object.assign({ organiser: 'u-kavita', attrReq: Object.assign({}, defReq), limits: { fileMB: 25, files: 10, links: 10 }, showScores: true, closure: [], topicChange: true, venues: [], prizes: { enabled: false, amounts: { Winner: 0, 'Runner-up': 0, Finalist: 0 } } }, o));
  E({ id: 'e1', name: 'Business Plan Competition 2026', status: 'live', mode: 'Team', teamMin: 2, teamMax: 4, capacity: 300, sponsor: 'Northwind Capital', faculty: ['u-meera', 'u-rahul'], start: '2026-11-01', end: '2026-12-28', topicCutoff: T('2026-12-11 18:00'), completion: 'Organiser / sponsor',
    desc: 'Four-stage business plan competition with a Go / No-Go after the business plan brief and ticket Q&A during the presentation and evaluator Q&A stages.' });
  E({ id: 'e2', name: 'AI for Civic Problems Challenge', status: 'live', mode: 'Individual', teamMin: 1, teamMax: 1, capacity: 10000, sponsor: 'PlacementHub', faculty: ['u-rahul'], start: '2026-11-25', end: '2026-12-20', topicCutoff: '', topicChange: false, completion: 'PlacementHub',
    desc: 'Open challenge on traffic, transport, water and pollution. Share a ChatGPT problem-solving discussion link and a short summary. No presentation deck.' });
  E({ id: 'e3', name: 'Green Campus Ideathon', status: 'participation_closed', mode: 'Team', teamMin: 2, teamMax: 3, capacity: 60, sponsor: 'Verdant Energy', faculty: ['u-meera'], start: '2026-10-05', end: '2026-12-14', topicCutoff: T('2026-10-20 18:00'), completion: 'Organiser / sponsor',
    desc: 'Sustainability ideas for campus operations.', closure: [{ stage: 'participation_closed', by: 'u-kavita', at: T('2026-12-08 18:05'), note: 'All teams submitted their pitch. Judging continues until 14 Dec.' }] });
  E({ id: 'e4', name: 'Smart Mobility Hackathon', status: 'disclosed', mode: 'Team', teamMin: 3, teamMax: 5, capacity: 40, sponsor: 'Metro Labs', faculty: ['u-rahul', 'u-meera'], start: '2026-09-01', end: '2026-11-30', topicCutoff: T('2026-09-15 18:00'), completion: 'Organiser / sponsor',
    desc: 'Completed hackathon on urban mobility.', closure: [
      { stage: 'participation_closed', by: 'u-kavita', at: T('2026-11-26 10:00'), note: 'Final pitches received.' },
      { stage: 'evaluation_closed', by: 'u-kavita', at: T('2026-11-30 17:00'), note: 'All judges signed off.' },
      { stage: 'disclosed', by: 'u-kavita', at: T('2026-12-02 11:00'), note: 'Results and external feedback released.' }] });
  E({ id: 'e5', name: 'Women in Tech Case Study', status: 'draft', mode: 'Team', teamMin: 2, teamMax: 4, capacity: 120, sponsor: '', faculty: [], start: '', end: '', topicCutoff: '', completion: 'Organiser / sponsor', desc: 'Case study competition. Draft.' });

  const M = (id, ev, seq, name, opens, deadline, o) => db.milestones.push(Object.assign({ id, ev, seq, name, opens: T(opens), deadline: T(deadline), qa: false, gonogo: false, teamSubmits: true, accepts: ['Files', 'Links', 'Text'], instructions: '' }, o || {}));
  M('e1m1', 'e1', 1, 'Business plan brief', '2026-11-01 09:00', '2026-11-30 18:00', { gonogo: true, instructions: 'Upload a 4 to 6 page business plan brief (PDF or Word) and any supporting data.' });
  M('e1m2', 'e1', 2, 'Presentation deck & supporting files', '2026-12-01 09:00', '2026-12-12 18:00', { qa: true, instructions: 'Upload the final deck (PowerPoint or PDF) and supporting spreadsheets. Add links to demos or shared documents.' });
  M('e1m3', 'e1', 3, 'Evaluator Q&A', '2026-12-15 09:00', '2026-12-20 18:00', { qa: true, accepts: ['Text'], instructions: 'Answer the evaluator questions and add a short written response.' });
  M('e1m4', 'e1', 4, 'Final evaluation & sign-off', '2026-12-22 09:00', '2026-12-28 18:00', { teamSubmits: false, accepts: ['Files', 'Text'], presentation: 'live', slotMin: 20, sessionFor: 'A 1-hour discussion with the team about its final business plan: questions on the financials and the pilot plan, then a 10-minute pitch.' });
  M('e2m1', 'e2', 1, 'Problem-solving discussion & summary', '2026-11-25 09:00', '2026-12-20 23:59', { qa: true, accepts: ['Links', 'Text'], instructions: 'Share the link to your ChatGPT problem-solving discussion and a short summary.' });
  M('e3m1', 'e3', 1, 'Idea pitch', '2026-10-05 09:00', '2026-10-25 18:00', { gonogo: true });
  M('e3m2', 'e3', 2, 'Final evaluation', '2026-11-01 09:00', '2026-12-14 18:00', { teamSubmits: false, accepts: ['Files', 'Text'] });
  M('e4m1', 'e4', 1, 'Prototype demo', '2026-09-01 09:00', '2026-10-20 18:00', { gonogo: true, qa: true });
  M('e4m2', 'e4', 2, 'Final pitch & sign-off', '2026-11-01 09:00', '2026-11-25 18:00', { presentation: 'live', slotMin: 20, sessionFor: 'Final pitch and discussion: a 20-minute demo of the prototype, then questions from the judge.' });

  /* ---------- teams ---------- */
  const TOPICS = ['AI-assisted invoice financing for MSMEs', 'Cold-chain logistics for rural pharmacies', 'Campus food-waste marketplace', 'Subscription e-bike rentals for tier-2 cities', 'Skill-passport for gig workers', 'Hyperlocal solar micro-leasing', 'Tele-physio for senior citizens', 'Reverse logistics for refurbished phones', 'Water-tanker demand pooling', 'Vernacular edtech for ITI students', 'Smart parking for hospitals', 'Bus arrival prediction for depots'];
  function TM(ev, name, members, o) {
    const t = Object.assign({ id: 't' + (++db.seq.team), ev, name, spoc: members[0].id, members: members.map(m => m.id), topic: pick(TOPICS), status: 'active', topicStatus: 'approved', topicFlag: null, history: [], created: T('2026-11-0' + (2 + Math.floor(rnd() * 6)) + ' 11:20') }, o || {});
    t.history.push({ at: t.created, from: '', to: t.topic, reqBy: t.spoc, appliedBy: '', state: 'initial' });
    db.teams.push(t); return t;
  }
  const files1 = t => [{ name: slug(t.name) + '-business-brief.pdf', size: MB(1.4 + rnd() * 3) }, { name: 'market-research.xlsx', size: MB(0.3 + rnd()) }];
  const files2 = (t, v) => [{ name: slug(t.name) + '-deck-v' + v + '.pptx', size: MB(8 + rnd() * 8) }, { name: 'deck-v' + v + '-export.pdf', size: MB(4 + rnd() * 3) }, { name: 'financial-model.xlsx', size: MB(0.6 + rnd()) }];
  const gpt = () => ({ url: 'https://chatgpt.com/share/' + Math.floor(rnd() * 1e8).toString(16) + '-' + Math.floor(rnd() * 1e8).toString(16), label: 'Problem-solving discussion', checked: T('2026-12-08 21:10'), ok: true });
  function SUB(t, ms, version, status, at, files, links, summary) { db.submissions.push({ id: nid('s'), team: t.id, ms, version, status, at: T(at), by: t.spoc, files, links: links || [], summary: summary || '' }); }
  const day = (a, b) => String(a + Math.floor(rnd() * (b - a + 1))).padStart(2, '0');
  const hm = () => String(9 + Math.floor(rnd() * 12)).padStart(2, '0') + ':' + pick(['05', '20', '35', '50']);
  const INT = ['Numbers look optimistic. Ask about churn assumptions.', 'Strong founder-market fit. Check the pricing logic.', 'Weak competitor analysis. Probe in Q&A.', 'Clear problem statement. Execution plan is thin.'];
  const EXT = ['Clear problem and good early evidence. Tighten the revenue assumptions.', 'Good structure. Add a comparison with existing alternatives.', 'The pilot plan is convincing. Show the cost of acquiring customers.', 'Interesting idea. The financial model needs more detail.'];
  const CR = ['problem', 'model', 'fin', 'pres'];
  // judge 'ORG' = the event organiser reviewing an earlier stage: feedback and a decision, no rubric scores (one review per team)
  function EV(judge, t, ms, score, rec, status, at) {
    const sc = {}; CR.forEach(k => sc[k] = Math.max(0, Math.min(10, Math.round(score + (rnd() * 2 - 1)))));
    const v = { id: nid('v'), judge, team: t.id, ms, scores: sc, rec: rec || '', internal: pick(INT), external: pick(EXT), docs: [], status, at: T(at) };
    if (judge === 'ORG') { v.judge = db.events.find(e => e.id === t.ev).organiser; v.org = true; v.scores = {}; v.rec = ''; if (db.evals.some(x => x.ms === ms && x.team === t.id && x.org)) return; }
    db.evals.push(v);
  }
  const dec = (ev, ms, t, o) => db.decisions[ev + '|' + ms + '|' + t.id] = o;

  // e1
  const N1 = ['Quantum Ledger', 'Zero Gravity', 'Pixel Pioneers', 'Urban Loop', 'Green Sprint', 'Bluebird Labs', 'Nimbus Works', 'Terra Forge', 'Orbit Eight', 'Kinetic Minds', 'Lumen Labs', 'Paper Planes', 'Delta Drift', 'Cobalt Crew', 'Ember Stack', 'Harbor Lights', 'Ivy Circuit', 'Kite Runners', 'Lattice', 'Lotus Logic', 'Mango Metrics', 'Northstar', 'Riverbend', 'Solstice'];
  const special = { 'Zero Gravity': { status: 'overdue' }, 'Pixel Pioneers': { status: 'overdue' }, 'Bluebird Labs': { status: 'closed', closedReason: 'Missed the business plan brief and the grace period' }, 'Kite Runners': { status: 'eliminated' }, 'Paper Planes': { status: 'eliminated' }, 'Delta Drift': { status: 'eliminated' } };
  const e1 = {};
  N1.forEach(name => {
    let mem;
    if (name === 'Quantum Ledger') mem = [rohan, neha, aman];
    else if (name === 'Cobalt Crew') mem = [farhan, person(), person()];
    else mem = Array.from({ length: 2 + Math.floor(rnd() * 3) }, person);
    e1[name] = TM('e1', name, mem, special[name]);
  });
  const ql = e1['Quantum Ledger']; ql.topic = 'AI-assisted invoice financing for MSMEs'; ql.history[0].to = ql.topic; ql.created = T('2026-11-02 10:05'); ql.history[0].at = ql.created;
  e1['Urban Loop'].topic = 'Hyperlocal solar micro-leasing'; e1['Urban Loop'].history[0].to = 'Hyperlocal solar micro-leasing';
  // Organiser flagged Urban Loop's topic as needing a change (outside the event's scope); the team sends a corrected topic by email
  e1['Urban Loop'].topicStatus = 'change'; e1['Urban Loop'].topicFlag = { reason: 'The topic is a hardware product idea. This competition is for business plans, so please send a topic framed as a business (customer, market and revenue model).', by: 'u-kavita', at: T('2026-12-08 14:10') };
  e1['Urban Loop'].history.push({ at: T('2026-12-08 14:10'), from: '', to: e1['Urban Loop'].topic, reqBy: 'u-kavita', appliedBy: 'u-kavita', state: 'flagged', note: e1['Urban Loop'].topicFlag.reason });
  ['Solstice', 'Northstar'].forEach(n => { e1[n].topicStatus = 'pending'; });
  const cc = e1['Cobalt Crew']; cc.history.push({ at: T('2026-11-18 10:00'), from: '', to: cc.topic, reqBy: 'u-kavita', appliedBy: 'u-kavita', state: 'flagged', note: 'Outside the scope: please frame it as a business for gig workers.' }, { at: T('2026-11-20 12:00'), from: cc.topic, to: 'Skill-passport for gig workers', reqBy: cc.spoc, appliedBy: 'u-kavita', state: 'corrected' }); cc.topic = 'Skill-passport for gig workers';
  const lastOf = t => db.users.find(u => u.id === t.members[t.members.length - 1]);
  lastOf(e1['Ember Stack']).profile.phone = '';
  lastOf(e1['Harbor Lights']).profile.roll = '';

  let i = 0;
  Object.values(e1).forEach(t => {
    if (t.status === 'overdue' || t.status === 'closed') return;
    if (t === ql) { SUB(t, 'e1m1', 1, 'submitted', '2026-11-25 20:40', files1(t), [gpt()], 'Business plan brief for invoice financing.'); SUB(t, 'e1m1', 2, 'submitted', '2026-11-30 16:42', files1(t).concat([{ name: 'pilot-city-survey.pdf', size: MB(0.8) }]), [gpt()], 'Added the pilot city survey.'); }
    else SUB(t, 'e1m1', 1, 'submitted', '2026-11-' + day(20, 30) + ' ' + hm(), files1(t), rnd() > .5 ? [gpt()] : [], 'Business plan brief.');
    const elim = t.status === 'eliminated';
    dec('e1', 'e1m1', t, elim ? 'No-Go' : 'Go');
    EV('ORG', t, 'e1m1', elim ? 4 : 6 + rnd() * 2.5, elim ? 'No-Go' : 'Go', 'submitted', '2026-11-30 21:00');
    EV('ORG', t, 'e1m1', elim ? 4.5 : 6 + rnd() * 2.5, elim ? 'No-Go' : 'Go', 'submitted', '2026-11-30 22:10');
    if (elim) return;
    if (t === ql) {
      SUB(t, 'e1m2', 1, 'submitted', '2026-12-06 19:10', files2(t, 1), [Object.assign(gpt(), { label: 'Market sizing discussion' })], 'Final deck with the pilot-city go-to-market and a 3-year financial model.');
      SUB(t, 'e1m2', 2, 'draft', '2026-12-08 21:14', files2(t, 2), [Object.assign(gpt(), { label: 'Market sizing discussion' }), { url: 'https://www.youtube.com/watch?v=dQ3v7Ledger', label: 'Demo walkthrough (unlisted)', checked: T('2026-12-08 21:12'), ok: true }], 'Version 2 adds the pilot partner letter and updated unit economics (see Q-003).');
      return;
    }
    const k = i++ % 3;
    if (k === 1) {
      SUB(t, 'e1m2', 1, 'submitted', '2026-12-' + day(3, 8) + ' ' + hm(), files2(t, 1), rnd() > .4 ? [gpt()] : [], 'Presentation deck and supporting files.');
      if (i < 12) EV('ORG', t, 'e1m2', 6 + rnd() * 3, '', 'submitted', '2026-12-08 18:00');
      if (i % 2) EV('ORG', t, 'e1m2', 6 + rnd() * 3, '', 'submitted', '2026-12-08 20:00');
    } else if (k === 2) SUB(t, 'e1m2', 1, 'draft', '2026-12-07 ' + hm(), files2(t, 1).slice(0, 1), [], '');
  });
  db.published['e1|e1m1'] = T('2026-12-01 09:30');

  // e2 (individual)
  for (let j = 0; j < 18; j++) {
    const p = person(); const t = TM('e2', p.name, [p], { topic: pick(['Traffic congestion at school gates', 'Bus bunching on city routes', 'Water supply scheduling in wards', 'Construction dust and air quality', 'Shared auto routes for last mile']) });
    if (j < 11) SUB(t, 'e2m1', 1, 'submitted', '2026-12-' + day(1, 8) + ' ' + hm(), [], [gpt()], 'Summary of the problem framing, options considered and the recommended approach.');
  }

  // e3 (closed for participants)
  const N3 = ['Green Loop', 'Solar Sprouts', 'Compost Crew', 'Rain Harvest', 'Bike Share Co', 'Zero Plastic', 'Leaf Ledger', 'Water Wise'];
  N3.forEach((name, j) => {
    const t = TM('e3', name, name === 'Green Loop' ? [rohan, person(), person()] : Array.from({ length: 2 + Math.floor(rnd() * 2) }, person), { created: T('2026-10-06 10:00') });
    if (name === 'Green Loop') { t.topic = 'Campus food-waste marketplace'; t.history[0].to = t.topic; }
    t.history[0].at = t.created;
    SUB(t, 'e3m1', 1, 'submitted', '2026-10-' + day(18, 24) + ' ' + hm(), [{ name: slug(name) + '-pitch.pdf', size: MB(2 + rnd() * 3) }, { name: 'impact-estimate.xlsx', size: MB(0.4) }], [], 'Idea pitch.');
    dec('e3', 'e3m1', t, 'Go');
    EV('ORG', t, 'e3m1', 6 + rnd() * 3, 'Go', 'submitted', '2026-10-27 18:00');
    EV('ORG', t, 'e3m1', 6 + rnd() * 3, 'Go', 'submitted', '2026-10-27 19:00');
    if (j > 0 && j < 6) EV('u-lakshmi', t, 'e3m2', 6 + rnd() * 3, '', 'submitted', '2026-12-08 12:00');
    if (j > 0 && j < 4) EV('u-arvind', t, 'e3m2', 6 + rnd() * 3, '', 'submitted', '2026-12-08 16:00');
    if (j === 4) EV('u-arvind', t, 'e3m2', 7, '', 'draft', '2026-12-08 17:00');
  });
  db.published['e3|e3m1'] = T('2026-10-28 10:00');

  // e4 (results disclosed)
  const N4 = ['Metro Minds', 'Transit Lab', 'Route Radar', 'Park Smart', 'Fare Flow', 'Lane Logic'];
  const OUT = { 'Route Radar': 'Winner', 'Metro Minds': 'Runner-up', 'Transit Lab': 'Finalist' };
  N4.forEach(name => {
    const t = TM('e4', name, name === 'Metro Minds' ? [rohan, person(), person()] : Array.from({ length: 3 + Math.floor(rnd() * 2) }, person), { created: T('2026-09-03 10:00') });
    t.topic = { 'Metro Minds': 'Bus arrival prediction for depots', 'Transit Lab': 'Shared e-rickshaw routing for metro last mile', 'Route Radar': 'Real-time crowding alerts for city buses', 'Park Smart': 'Smart parking for hospitals', 'Fare Flow': 'One QR ticket across bus and metro', 'Lane Logic': 'Adaptive signal timing at school zones' }[name]; t.history[0].to = t.topic;
    t.history[0].at = t.created;
    SUB(t, 'e4m1', 1, 'submitted', '2026-10-' + day(12, 19) + ' ' + hm(), [{ name: slug(name) + '-prototype.pdf', size: MB(3) }], [{ url: 'https://github.com/example/' + slug(name), label: 'Prototype repository', checked: T('2026-10-19 20:00'), ok: true }], 'Prototype demo.');
    SUB(t, 'e4m2', 1, 'submitted', '2026-11-' + day(20, 25) + ' ' + hm(), [{ name: slug(name) + '-final-pitch.pptx', size: MB(11) }], [], 'Final pitch.');
    dec('e4', 'e4m1', t, 'Go'); dec('e4', 'e4m2', t, OUT[name] || 'Participant');
    const base = OUT[name] === 'Winner' ? 8.8 : OUT[name] === 'Runner-up' ? 8.1 : OUT[name] ? 7.4 : 6.2;
    ['u-lakshmi', 'u-vikram'].forEach(j => { EV('ORG', t, 'e4m1', base - .5, 'Go', 'submitted', '2026-10-22 18:00'); EV(j, t, 'e4m2', base, '', 'submitted', '2026-11-28 18:00'); });
  });
  db.published['e4|e4m1'] = T('2026-10-23 10:00'); db.published['e4|e4m2'] = T('2026-12-02 11:00');

  /* ---------- venues (added by faculty) and prizes ---------- */
  const ev = id => db.events.find(x => x.id === id);
  ev('e1').venues.push({ id: 'vn1', label: 'Final sessions with judges', address: 'Seminar Hall 2, Block C, Westbridge Institute of Technology, Senapati Bapat Road, Pune 411016', maps: 'https://maps.app.goo.gl/WestbridgeBlockC', by: 'u-meera', at: T('2026-12-05 11:00') });
  ev('e4').venues.push({ id: 'vn2', label: 'Prize ceremony', address: 'Main Auditorium, Westbridge Institute of Technology, Pune 411016', maps: 'https://www.google.com/maps/place/Westbridge+Institute', by: 'u-rahul', at: T('2026-11-20 10:00') });
  ev('e1').prizes = { enabled: true, amounts: { Winner: 50000, 'Runner-up': 25000, Finalist: 10000 } };
  ['e1', 'e2'].forEach(k => { ev(k).selfReg = true; }); ['e3', 'e4', 'e5'].forEach(k => { ev(k).selfReg = false; });
  db.events.forEach(x => { x.maxVersions = 3; });
  ev('e4').prizes = { enabled: true, amounts: { Winner: 25000, 'Runner-up': 15000, Finalist: 5000 } };
  // Google Pay numbers are requested only after results are disclosed, and only from winning teams
  db.teams.filter(t => t.ev === 'e4' && OUT[t.name]).forEach(t => {
    db.payouts['e4|' + t.id] = t.name === 'Route Radar'
      ? { award: OUT[t.name], amount: ev('e4').prizes.amounts[OUT[t.name]], status: 'Provided', gpay: '9822014477', holder: db.users.find(u => u.id === t.spoc).name, by: t.spoc, at: T('2026-12-03 18:20'), requested: T('2026-12-02 11:00') }
      : { award: OUT[t.name], amount: ev('e4').prizes.amounts[OUT[t.name]], status: 'Requested', requested: T('2026-12-02 11:00') };
  });

  /* ---------- Q&A tickets (e1) ---------- */
  const tk = (id, tname, ms, subject, status, msgs) => db.tickets.push({ id, ev: 'e1', team: e1[tname].id, ms, subject, status, created: T(msgs[0][1]), msgs: msgs.map(m => ({ by: m[0] === 'O' ? 'u-kavita' : m[0], at: T(m[1]), text: m[2] })) });
  const spocOf = nm => e1[nm].spoc;
  tk('Q-001', 'Urban Loop', 'e1m2', 'Clarify revenue assumptions on slide 7', 'Awaiting team', [['O', '2026-12-08 16:20', 'Slide 7 shows 40% month-on-month growth. Please share the assumptions behind it and the source of the baseline.']]);
  tk('Q-002', 'Nimbus Works', 'e1m2', 'Source for market size figure', 'Resolved', [['O', '2026-12-05 11:05', 'Please cite the source for the INR 4,200 crore market size on slide 4.'], [spocOf('Nimbus Works'), '2026-12-05 15:40', 'The source is the 2025 industry report. We added it to the appendix.'], ['O', '2026-12-06 09:10', 'Thanks. Marking this as resolved.']]);
  tk('Q-003', 'Quantum Ledger', 'e1m2', 'Unit economics for the pilot city', 'Awaiting organiser', [['O', '2026-12-07 10:15', 'What is the expected cost to acquire one MSME customer in the pilot city, and when do you expect to break even?'], ['u-rohan-sharma', '2026-12-07 18:02', 'We estimate INR 2,400 per customer with break-even in month 14. The detailed sheet is in the appendix.'], ['u-neha-iyer', '2026-12-08 09:30', 'Adding to Rohan: the estimate assumes two field agents per 500 customers.']]);
  tk('Q-004', 'Quantum Ledger', 'e1m2', 'Confirm pilot partner letter', 'Awaiting team', [['O', '2026-12-08 17:45', 'Slide 11 mentions a pilot partner. Can you upload the signed letter of intent, or confirm that it is still in discussion?']]);
  tk('Q-005', 'Lattice', 'e1m2', 'Competitor list looks incomplete', 'Open', [['O', '2026-12-09 08:50', 'Please add at least two direct competitors with their pricing.']]);
  tk('Q-006', 'Riverbend', 'e1m2', 'Team size on slide 3 does not match registration', 'Reopened', [['O', '2026-12-04 12:00', 'Slide 3 lists five founders. Your registration shows fewer members.'], [spocOf('Riverbend'), '2026-12-04 14:12', 'Two of them are advisors, not team members.'], ['O', '2026-12-09 09:05', 'Reopening. Advisors need to be marked clearly, as per the rules.']]);

  /* ---------- notifications (system events) ---------- */
  const NT = (user, ev, type, title, body, hash, at, read) => db.notifs.push({ id: nid('n'), user, ev, type, title, body, hash, at: T(at), read: !!read });
  const notStarted = Object.values(e1).filter(t => t.status === 'active' && !db.submissions.some(x => x.team === t.id && x.ms === 'e1m2' && x.status === 'submitted')).length;
  const active = Object.values(e1).filter(t => t.status === 'active').length;
  NT('u-kavita', 'e1', 'deadline', 'Milestone 2 deadline in 3 days', `Business Plan Competition 2026 · ${notStarted} of ${active} active teams have not submitted. Due Sat 12 Dec, 18:00 IST.`, '#/e/e1/teams', '2026-12-09 08:00');
  NT('u-kavita', 'e1', 'delay', 'Grace period ended for 2 teams', 'Zero Gravity and Pixel Pioneers missed Milestone 1. Close their participation or keep them open.', '#/e/e1/teams', '2026-12-09 07:30');
  NT('u-kavita', 'e1', 'qa', 'New reply on Q-003', 'Neha Iyer replied for Quantum Ledger. The ticket is awaiting you.', '#/e/e1/qa', '2026-12-08 09:30');
  NT('u-kavita', 'e1', 'topic', '2 topics waiting for your approval', 'Solstice and Northstar. Approve each topic or mark it as needing a change.', '#/e/e1/teams', '2026-12-08 14:10');
  NT('u-kavita', 'e3', 'closure', 'Green Campus Ideathon closed for participants', 'Judges and you can still add inputs to the final milestone until 14 Dec.', '#/e/e3/closure', '2026-12-08 18:05', true);
  NT('u-kavita', 'e2', 'deadline', 'AI for Civic Problems Challenge closes in 11 days', 'Final deadline 20 Dec, 23:59 IST.', '#/e/e2', '2026-12-09 06:00', true);
  NT('u-kavita', null, 'system', 'Email bounced for 2 participants', 'Addresses were rejected by the mail provider.', '#/activity', '2026-12-07 11:40', true);
  [rohan, neha].forEach(u => {
    NT(u.id, 'e1', 'deadline', 'Presentation deck & supporting files is due in 3 days', 'Quantum Ledger · Presentation deck & supporting files · Sat 12 Dec, 18:00 IST. A 1 day grace period applies.', '#/e/e1', '2026-12-09 08:00');
    NT(u.id, 'e1', 'qa', 'New question Q-004 from the organiser', 'Confirm pilot partner letter. Any team member can reply.', '#/e/e1/qa', '2026-12-08 17:45');
    NT(u.id, 'e1', 'topic', 'Your topic was approved', 'Quantum Ledger · AI-assisted invoice financing for MSMEs.', '#/e/e1/team', '2026-11-04 10:00', true);
    NT(u.id, 'e1', 'result', 'Business plan brief result: Go', 'Quantum Ledger has progressed to the presentation deck stage.', '#/e/e1/results', '2026-12-01 09:30', true);
  });
  NT(rohan.id, 'e1', 'profile', 'Complete your profile to unlock submission', 'You are missing Phone number. Quantum Ledger cannot submit until you add it.', '#/profile', '2026-12-09 07:45');
  NT(rohan.id, 'e3', 'closure', 'Green Campus Ideathon is closed for submissions', 'You can still view your work. Results will be shared by the organiser.', '#/e/e3', '2026-12-08 18:05', true);
  NT(rohan.id, 'e4', 'result', 'Results disclosed: Smart Mobility Hackathon', 'Metro Minds finished as Runner-up. Feedback from judges is available.', '#/e/e4/results', '2026-12-02 11:00', true);
  NT(rohan.id, 'e4', 'result', 'Provide your Google Pay number to receive your prize', 'Metro Minds won Runner-up (₹15,000) in Smart Mobility Hackathon. As team lead, add the Google Pay number the prize should be paid to.', '#/e/e4/results', '2026-12-02 11:01');
  NT(rohan.id, 'e2', 'system', 'New event open to join', 'AI for Civic Problems Challenge. Individual entry, closes 20 Dec.', '#/', '2026-12-05 10:00', true);
    NT(aman.id, 'e1', 'deadline', 'Presentation deck & supporting files is due in 3 days', 'Quantum Ledger · Sat 12 Dec, 18:00 IST.', '#/e/e1', '2026-12-09 08:00');
  NT('u-arvind', 'e1', 'deadline', 'Evaluations due: Presentation deck & supporting files', 'Business Plan Competition 2026 · entries are waiting for your evaluation.', '#/', '2026-12-09 08:00');
  NT('u-arvind', 'e3', 'closure', 'Final evaluation open for your input', 'Green Campus Ideathon is closed for participants. You can still evaluate the final stage.', '#/', '2026-12-08 18:05');
  NT('u-meera', 'e1', 'qa', 'Q-005 opened in Business Plan Competition 2026', 'Competitor list looks incomplete. You can view Q&A.', '#/e/e1', '2026-12-09 08:50');
  NT('u-meera', 'e3', 'closure', 'Green Campus Ideathon closed for participants', 'Judging continues until 14 Dec.', '#/e/e3', '2026-12-08 18:05', true);
  NT('u-sandeep', null, 'system', 'Judge credentials sent to Sanjay Gupta', 'The account is Invited. The one-time link expires 13 Dec.', '#/', '2026-12-08 12:15');
  NT('u-sandeep', null, 'system', 'Email bounced for 2 participants', 'Addresses were rejected by the mail provider.', '#/audit', '2026-12-07 11:40', true);
  db.notifs.sort((a, b) => b.at.localeCompare(a.at));

  /* ---------- audit ---------- */
  const AU = (at, who, action, obj, note, ev) => db.audit.push({ id: nid('a'), at: T(at), who, action, obj, note, ev });
  AU('2026-12-09 09:05', 'u-kavita', 'Reopened ticket', 'Q-006', 'Advisors need to be marked clearly', 'e1');
  AU('2026-12-08 18:05', 'u-kavita', 'Closed event for participants', 'Green Campus Ideathon', 'Judging continues until 14 Dec', 'e3');
  AU('2026-12-08 14:10', 'u-kavita', 'Flagged topic for a change', 'Urban Loop', 'Outside the scope: reframe as a business', 'e1');
  AU('2026-12-08 12:15', 'u-sandeep', 'Created judge account', 'Sanjay Gupta', 'Set-password link emailed', '');
  AU('2026-12-02 11:00', 'u-kavita', 'Disclosed results', 'Smart Mobility Hackathon', 'Results and external feedback released', 'e4');
  AU('2026-12-01 18:10', 'system', 'Marked teams overdue', 'Zero Gravity, Pixel Pioneers', 'Grace period (1 day) ended', 'e1');
  AU('2026-12-01 10:00', 'u-kavita', 'Closed participation (delay)', 'Bluebird Labs', 'Missed the business plan brief and the grace period', 'e1');
  AU('2026-12-01 09:30', 'u-kavita', 'Published Go / No-Go results', '1 · Business plan brief', '3 teams eliminated', 'e1');
  AU('2026-11-30 16:42', 'u-rohan-sharma', 'Submitted version 2', 'Quantum Ledger · 1 · Business plan brief', '3 files, 1 link', 'e1');
  db.audit.sort((a, b) => b.at.localeCompare(a.at));
  /* ---------- judge vacancies, presentations, messages, announcements, survey ---------- */
  Object.entries({ e1: 3, e2: 2, e3: 2, e4: 2, e5: 1 }).forEach(([k, n]) => { ev(k).judgesNeeded = n; });
  // Colleges: managed by the SuperAdmin; faculty confirm their own college's address
  db.colleges = [
    { id: 'c1', name: 'Westbridge Institute of Technology', short: 'WIT', address: 'Senapati Bapat Road, Shivajinagar', city: 'Pune', state: 'Maharashtra', pin: '411016', maps: 'https://maps.app.goo.gl/WestbridgeWIT', guides: [{ name: 'Prof. Meera Nair', email: 'meera.nair@westbridge.edu', phone: '9822001144' }, { name: 'Dr. Sunil Deshpande', email: 'sunil.deshpande@westbridge.edu', phone: '9890456712' }], verifiedBy: 'u-meera', verifiedAt: T('2026-12-02 11:30') },
    { id: 'c2', name: 'Northfield College of Engineering', short: 'NCE', address: 'Gangapur Road, near Someshwar Temple', city: 'Nashik', state: 'Maharashtra', pin: '422013', maps: 'https://maps.app.goo.gl/NorthfieldNCE', guides: [{ name: 'Prof. Rahul Bose', email: 'rahul.bose@northfield.edu', phone: '' }], verifiedBy: '', verifiedAt: '' },
    { id: 'c3', name: 'Riverside School of Management', short: 'RSM', address: '80 Feet Road, Koramangala 4th Block', city: 'Bengaluru', state: 'Karnataka', pin: '560034', maps: 'https://maps.app.goo.gl/RiversideRSM', guides: [], verifiedBy: '', verifiedAt: '' }];
  db.google = { connected: true, account: 'competitions.westbridge@gmail.com', edition: 'Free Google account' };
  db.orgSettings = { 'u-kavita': { certificates: false, exports: false, consent: false } };
  // Presentation booking (Cal.id style). e1: slots defined for 22-23 Dec, 11:00-16:00, 1-hour; booking not opened yet.
  // e4 (past): booking was used; one judge per slot, a team assigned to each, Meet links and recordings.
  db.booking = {
    e1m4: { from: '2026-12-22', to: '2026-12-23', start: '11:00', end: '16:00', len: 60, open: true, openedAt: T('2026-12-08 10:00'), skipWeekends: false },
    e4m2: { from: '2026-11-27', to: '2026-11-28', start: '11:00', end: '16:00', len: 60, open: false, openedAt: T('2026-11-20 10:00'), skipWeekends: false } };
  db.slots = [];
  const iso = ms => new Date(ms + 330 * 60000).toISOString().slice(0, 19) + '+05:30';
  const code = 'abcdefghijkmnopqrstuvwxyz', mc = k => Array.from({ length: k }, () => code[Math.floor(rnd() * code.length)]).join('');
  ['2026-12-22', '2026-12-23'].forEach(day => [11, 12, 13, 14, 15].forEach(h => { const st = Date.parse(T(day + ' ' + String(h).padStart(2, '0') + ':00')); db.slots.push({ id: 'sl-' + day.slice(8) + h, ms: 'e1m4', start: iso(st), end: iso(st + 36e5), judge: '', team: '', meet: '', recording: '' }); }));
  // e1: judges have booked 7 of the 10 slots; the organiser has given one of them to Quantum Ledger so far
  Object.entries({ 'sl-2211': 'u-arvind', 'sl-2212': 'u-arvind', 'sl-2213': 'u-arvind', 'sl-2214': 'u-priya', 'sl-2311': 'u-priya', 'sl-2312': 'u-sanjay', 'sl-2313': 'u-sanjay' }).forEach(([id, j]) => { db.slots.find(s => s.id === id).judge = j; });
  db.slots.find(s => s.id === 'sl-2211').team = 't1';
  // Six teams over two days (five 1-hour slots a day), alternating the two judges who booked
  db.teams.filter(t => t.ev === 'e4').forEach((t, i) => {
    const st = Date.parse(T((i < 5 ? '2026-11-27' : '2026-11-28') + ' 11:00')) + (i % 5) * 36e5;
    db.slots.push({ id: 'sl4-' + i, ms: 'e4m2', start: iso(st), end: iso(st + 36e5), judge: i % 2 ? 'u-vikram' : 'u-lakshmi', team: t.id, meet: `https://meet.google.com/${mc(3)}-${mc(4)}-${mc(3)}`, recording: `https://drive.google.com/file/d/1${mc(20)}/view` });
  });
  // Event rules written by the organiser (shown to participants on "Rules & help")
  ev('e1').rules = [
    { id: 'r1', title: 'Who can take part', text: 'Students of participating colleges. Teams of 2 to 4. A student can be in only one team in this event.' },
    { id: 'r2', title: 'Original work', text: 'Submissions must be the team\'s own work. Cite every source and dataset. AI tools may be used; say where and how.' },
    { id: 'r3', title: 'Deadlines', text: 'Each stage has a deadline in IST and a 1 day grace period. After that the organiser can close the team\'s participation.' },
    { id: 'r4', title: 'Topic', text: 'The organiser approves every topic. The team name cannot be changed.' }];
  ev('e1').contact = { name: 'Kavita Menon', email: 'kavita.menon@westbridge.edu', phone: '9820012345', hours: 'Mon to Fri, 10:00 to 17:00 IST' };
  // Finals: judge for each team (non-Meet finals) and the organiser's start of the finals
  db.assign = {}; db.finals = {};
  db.teams.filter(t => t.ev === 'e3').forEach((t, j) => { (db.assign.e3m2 = db.assign.e3m2 || {})[t.id] = j % 2 ? 'u-arvind' : 'u-lakshmi'; });
  db.evals = db.evals.filter(v => v.ms !== 'e3m2' || db.assign.e3m2[v.team] === v.judge);
  db.evals = db.evals.filter(v => v.ms !== 'e4m2' || (db.slots.find(s => s.ms === 'e4m2' && s.team === v.team) || {}).judge === v.judge);
  db.finals.e3m2 = T('2026-12-01 09:00'); db.finals.e4m2 = T('2026-11-26 09:00');
  db.milestones.find(m => m.id === 'e1m2').uploadNames = ['Pitch deck', 'Financial model', 'Supporting documents'];
  const TH= (id, u, evId, subject, msgs) => db.threads.push({ id, user: u, ev: evId, subject, msgs: msgs.map(m => ({ by: m[0], at: T(m[1]), text: m[2], copied: m[3] || [] })), read: {} });
  db.threads = [];
  TH('th1', rohan.id, 'e1', 'Presenting remotely on 22 Dec', [
    [rohan.id, '2026-12-08 19:30', 'Two of our members will be travelling on 22 Dec. Can we do the final session with the judge over Google Meet instead of in person?', [neha.id, aman.id]],
    ['u-kavita', '2026-12-09 09:15', 'Yes. All final sessions with judges are on Google Meet this year. Your slot and the Meet link will appear on your workspace once a judge has booked the time and I give the slot to your team.', [neha.id, aman.id]]]);
  TH('th2', 'u-arvind', 'e1', 'Weightage for the financials criterion', [
    ['u-arvind', '2026-12-08 16:40', 'For the presentation deck round, should the financials criterion be judged on the deck alone, or also on the attached spreadsheets?']]);
  TH('th3', 'u-meera', 'e1', 'Venue for the final sessions', [
    ['u-meera', '2026-12-05 11:05', 'I have added Seminar Hall 2 in Block C as the venue, with the Google Maps link, for judges who want to meet teams in person.'],
    ['u-kavita', '2026-12-05 12:00', 'Thank you, Prof. Nair. That works.']]);
  TH('th4', 'u-anita', 'e1', 'Prize amounts for the winners', [
    ['u-anita', '2026-12-07 10:20', 'Northwind has approved INR 50,000, 25,000 and 10,000 for the winner, runner-up and finalist.'],
    ['u-kavita', '2026-12-07 11:00', 'Noted. I have updated the prize settings for the event.']]);
  TH('th5', 'u-lakshmi', 'e4', 'Judging again next term', [
    ['u-kavita', '2026-12-03 15:00', 'Thank you for judging Smart Mobility Hackathon. Would you be open to judging the Green Campus Ideathon finals as well?'],
    ['u-lakshmi', '2026-12-03 18:10', 'Happy to. I have picked it from the open judging roles.']]);
  db.threads.forEach(t => { t.read['u-kavita'] = t.msgs[t.msgs.length - 1].by === 'u-kavita' || t.id === 'th3' || t.id === 'th4' || t.id === 'th5' ? t.msgs[t.msgs.length - 1].at : ''; t.read[t.user] = t.msgs[t.msgs.length - 1].at; });
  db.broadcasts = [{ id: 'bc1', ev: 'e1', roles: ['participants'], colleges: [], subject: 'Presentation deck deadline: Sat 12 Dec, 18:00 IST', body: 'A reminder that the presentation deck and supporting files are due on Saturday 12 December at 18:00 IST. A 1 day grace period applies. Questions? Use Messages in the portal.', count: db.teams.filter(t => t.ev === 'e1').reduce((n, t) => n + t.members.length, 0), at: T('2026-12-08 10:00'), by: 'u-kavita' }];
  // Moderated discussion forum: students, faculty and organiser only. Every question and reply waits for organiser approval.
  const FR = (id, by, at, text, status, o) => Object.assign({ id, by, at: T(at), text, status: status || 'approved' }, o || {});
  db.forum = [
    { id: 'fq1', ev: 'e1', by: rohan.id, at: T('2026-12-05 11:00'), title: 'Can a team include students from two colleges?', text: 'Two of our members study at a different college. Is that allowed, or must the whole team be from one college?', status: 'approved',
      replies: [FR('fr1', 'u-kavita', '2026-12-05 14:20', 'Yes, a team can mix colleges. The team lead registers the team and shares the join code with the other members.'), FR('fr2', neha.id, '2026-12-05 16:45', 'Thanks, this helps. Does everyone need a PlacementHub profile first?'), FR('fr3', 'u-kavita', '2026-12-06 09:30', 'Yes. Every member needs a filled profile before the team can submit.')] },
    { id: 'fq2', ev: 'e1', by: 'u-meera', at: T('2026-12-07 10:15'), title: 'Will faculty guides get access to submitted files?', text: 'As a faculty guide, can we view the files our college teams submitted, or only their status?', status: 'approved',
      replies: [FR('fr4', 'u-kavita', '2026-12-07 12:00', 'Faculty can see the submitted files and status of teams from their own college. Scores and judge comments stay private until results are disclosed.')] },
    { id: 'fq3', ev: '', by: aman.id, at: T('2026-12-08 17:40'), title: 'Is there a certificate for all participants?', text: 'Will every participant get a certificate, or only the winners and finalists?', status: 'pending', replies: [] },
    { id: 'fq4', ev: 'e1', by: rohan.id, at: T('2026-12-08 18:30'), title: 'Does the grace period apply to the final deck?', text: 'If we miss the 12 Dec 18:00 deadline by an hour, can we still upload during the grace period?', status: 'approved',
      replies: [FR('fr5', neha.id, '2026-12-08 19:05', 'I think the one day grace applies to every stage that teams submit, but please confirm.', 'pending')] }
  ];
  db.surveys = [{ id: 'sv1', ev: 'e4', roles: ['participants', 'judges', 'faculty'], at: T('2026-12-03 10:00'), by: 'u-kavita', status: 'open' }];
  db.responses = [
    { survey: 'sv1', user: 'u-lakshmi', r: { overall: 5, organisation: 4, fairness: 5 }, good: 'Clear rubric and well-run Meet sessions.', improve: 'Share the schedule a day earlier.', at: T('2026-12-03 18:30') },
    { survey: 'sv1', user: db.teams.find(t => t.name === 'Route Radar').spoc, r: { overall: 5, organisation: 5, fairness: 4 }, good: 'Detailed feedback after each round.', improve: 'More time for the final pitch.', at: T('2026-12-04 09:10') }];
  NT(rohan.id, 'e4', 'system', 'Feedback survey: Smart Mobility Hackathon', 'The organiser asks for your feedback on the event. It takes about two minutes.', '#/survey/sv1', '2026-12-03 10:00');
  db.seq.n = 5000;
  return db;
};
