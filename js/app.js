(function () {
  const { esc, uid } = U;
  const SEED = window.PM_SEED;
  const APP_NAME = 'pm';
  // Storage: an index of projects, plus one entry per project. 'pmreports.v1' is the old single-project key.
  const LEGACY_KEY = 'pmreports.v1';
  const INDEX_KEY = 'pm.projects';
  const pkey = (id) => 'pm.project.' + id;
  const VERSION = 3;
  const STATUSES = [['todo', 'To do', '#a89e90', 'Not started yet'], ['doing', 'In progress', '#4f6b7a', 'Being worked on now'], ['blocked', 'Blocked', '#9c4a36', 'Waiting on something'], ['done', 'Done', '#56704a', 'Finished, newest first']];
  const KIND = Object.fromEntries(STATUSES.map(([k, n, c, sub]) => [k, { name: n, color: c, sub }]));
  /** Board columns can be renamed, reordered and added. Each column counts as one of the four kinds above, so progress, health and
      reports keep working: a task's status is the kind, and task.col says which column of that kind it sits in. */
  const COLS = () => (S.columns && S.columns.length ? S.columns : (S.columns = STATUSES.map(([k, n]) => ({ id: k, name: n, kind: k }))));
  const colOf = (t) => { const cs = COLS(); return (cs.find((c) => c.id === t.col && c.kind === t.status) || cs.find((c) => c.kind === t.status) || cs[0]).id; };
  /** The name shown for a status is the name of the first column of that kind. */
  const STATUS_NAME = new Proxy({}, { get: (_, k) => { const c = S && S.columns ? S.columns.find((x) => x.kind === k) : null; return c ? c.name : (KIND[k] || {}).name; } });
  /** Extra fields the team adds to tasks (Settings): values live in task.custom[field.id]. */
  const FIELDS = () => (S.fields = S.fields || []);
  const FIELD_TYPES = [['text', 'Text'], ['number', 'Number'], ['date', 'Date'], ['select', 'Choice'], ['check', 'Yes / no']];
  const fieldVal = (t, f) => { const v = (t.custom || {})[f.id]; return v === undefined || v === null || v === '' || v === false ? '' : f.type === 'check' ? f.name : f.name + ': ' + (f.type === 'date' ? U.fmt(U.parse(v)) : String(v)); };
  function settingsCard(id) { go('settings'); setTimeout(() => { const c = document.getElementById(id); if (c) { unfold(c); c.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, 80); }
  const PRIO = [['low', 'Low'], ['med', 'Medium'], ['high', 'High']];
  const LV = ['', 'Low', 'Medium', 'High'];
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const AV_COLORS = ['#3e6a4c', '#4d5f8f', '#a65a72', '#a87a2c', '#3d7596', '#73609a', '#5b8a5f', '#a8503a', '#6f6a62'];
  // Earthier versions of the bright workstream colours earlier versions used (only exact old defaults change).
  const TONE = { '#6366f1': '#4d5f8f', '#ec4899': '#a65a72', '#f59e0b': '#b5862f', '#0ea5e9': '#3d7596', '#8b5cf6': '#73609a', '#10b981': '#5b8a5f' };
  const TZS = ['Africa/Monrovia', 'Africa/Accra', 'Africa/Lagos', 'Africa/Nairobi', 'Africa/Johannesburg', 'Africa/Cairo', 'Europe/London', 'Europe/Paris', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Asia/Dubai', 'Asia/Kolkata', 'UTC'];

  // ================================================================== state
  const clone = (x) => JSON.parse(JSON.stringify(x));
  /** Week n of the plan is due 4 days after that week starts (the Friday when you start on a Monday).
      Dates that land on a weekend move back to the Friday. No start date yet → no date, just the week. */
  function planDue(week, start) {
    if (!week || !start) return '';
    const d = U.addDays(U.parse(start), (week - 1) * 7 + 4), day = d.getDay();
    return U.iso(day === 6 ? U.addDays(d, -1) : day === 0 ? U.addDays(d, -2) : d);
  }
  const SEED_LAUNCH_WEEK_MINZO = Math.max(...SEED.tasks.filter((t) => t.phase === 'mvp').map((t) => t.week || 0));
  /** The Minzo Health plan (also offered as a template for new projects). */
  function seedState(name) {
    const now = Date.now();
    const id = (p) => p + '_' + uid();
    return {
      version: VERSION, template: 'minzo',
      sources: clone(SEED.sources),
      onboarding: { roles: clone(SEED.onboarding), people: {} },
      settings: {
        projectName: name || 'Minzo Health', summary: SEED.summary, startDate: '', launchDate: '', launchAuto: true, reportDay: 5, currentPhase: 'mvp',
        reportRepo: 'r_pm', smart: true, hideOnboarding: false, autoDoneFromGitHub: true, lastSync: null,
        standup: 'Friday 8–10 pm EAT (Monday time to be agreed)'
      },
      team: clone(SEED.team),
      repos: clone(SEED.repos),
      workstreams: clone(SEED.workstreams),
      phases: clone(SEED.phases),
      tasks: SEED.tasks.map((t) => ({
        id: id('t'), title: t.title, ws: t.ws, owner: t.owner, priority: t.priority, status: 'todo',
        due: '', dueManual: false, week: t.week, notes: t.notes, phase: t.phase, section: t.section,
        repo: '', gh: '', ghState: null, created: now, updated: now, doneAt: null, blockedAt: null
      })),
      checks: SEED.checks.map((text) => ({ id: id('c'), text, passed: false })),
      questions: SEED.questions.map((text) => ({ id: id('q'), text, answer: '', answeredAt: null })),
      risks: SEED.risks.map(([title, ws, likelihood, impact, owner, mitigation]) => ({ id: id('r'), title, ws, likelihood, impact, owner, mitigation, status: 'open', created: now })),
      decisions: SEED.decisions.map(([text, why]) => ({ id: id('d'), text, why, by: 'm_pm', date: SEED.kickoff, created: now })),
      checkins: [], reports: [], activity: [{ ts: now, text: `📋 Plan loaded from the Minzo documents (${SEED.tasks.length} tasks)` }]
    };
  }
  /** An empty project: just the PM, four generic workstreams and no tasks. */
  function blankState(name) {
    let tz = 'UTC'; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (e) {}
    return {
      version: VERSION, template: 'blank', sources: [], onboarding: { roles: {}, people: {} },
      settings: {
        projectName: name, summary: '', startDate: '', launchDate: '', launchAuto: true, reportDay: 5, currentPhase: 'mvp',
        reportRepo: '', smart: true, hideOnboarding: false, autoDoneFromGitHub: true, lastSync: null, standup: ''
      },
      team: [{ id: 'm_pm', name: 'Project manager', role: 'Project manager (PM)', tz }],
      repos: [],
      workstreams: [
        { id: 'ws_plan', name: 'Planning & coordination', color: '#4d5f8f', leads: ['m_pm'], repo: '', desc: 'Requirements, plan, check-ins, risks, reports' },
        { id: 'ws_design', name: 'Design', color: '#a65a72', leads: [], repo: '', desc: 'Wireframes, visual design, prototypes' },
        { id: 'ws_dev', name: 'Build', color: '#3d7596', leads: [], repo: '', desc: 'Back end, front end, integrations' },
        { id: 'ws_qa', name: 'QA & launch', color: '#5b8a5f', leads: ['m_pm'], repo: '', desc: 'Testing, security, deployment, launch' }
      ],
      phases: [{ id: 'mvp', name: 'Phase 1', when: '' }, { id: 'next', name: 'Phase 2', when: '' }],
      tasks: [], checks: [], questions: [], risks: [], decisions: [], checkins: [], reports: [],
      activity: [{ ts: Date.now(), text: `✨ Project “${name}” created` }]
    };
  }
  const freshFor = (template, name) => (template === 'minzo' ? seedState(name) : blankState(name));
  /** Upgrade the first version (starter tasks) to the full plan, keeping check-ins, risks, decisions and reports. */
  function migrate(old) {
    const fresh = seedState();
    const map = (id) => (id === 'm_pc' ? 'm_pm' : id);
    fresh.settings = Object.assign(fresh.settings, { reportDay: old.settings.reportDay, smart: old.settings.smart });
    fresh.checkins = (old.checkins || []).map((c) => ({ ...c, member: map(c.member) }));
    const known = new Set(fresh.risks.map((r) => r.title.toLowerCase()));
    (old.risks || []).forEach((r) => { if (!known.has(r.title.toLowerCase())) fresh.risks.push({ ...r, owner: map(r.owner) }); });
    fresh.decisions = fresh.decisions.concat((old.decisions || []).map((d) => ({ ...d, by: map(d.by) })));
    fresh.reports = old.reports || [];
    fresh.activity = [{ ts: Date.now(), text: '📋 Upgraded to the full Minzo plan' }].concat(old.activity || []);
    return fresh;
  }
  /** Version 3: dates follow the start date. A plan nobody has used yet goes back to "not started". */
  function upgrade3(s) {
    s.version = 3;
    s.tasks.forEach((t) => { if (t.dueManual === undefined) t.dueManual = !!t.due && t.due !== planDue(t.week, s.settings.startDate); });
    s.settings.launchAuto = !s.settings.launchDate || s.settings.launchDate === planDue(SEED_LAUNCH_WEEK_MINZO, s.settings.startDate);
    const untouched = !(s.checkins || []).length && !s.tasks.some((t) => t.status !== 'todo');
    if (untouched && s.settings.startDate === SEED.kickoff) {
      s.settings.startDate = ''; s.settings.launchDate = ''; s.settings.launchAuto = true;
      s.tasks.forEach((t) => { if (!t.dueManual) t.due = ''; });
    }
    return s;
  }
  /** Fill in fields added after a project was saved (projects from before multi-project were all Minzo). */
  function normalize(s) {
    if (!s.template) s.template = 'minzo';
    const minzo = s.template === 'minzo';
    if (!s.onboarding) s.onboarding = { roles: minzo ? clone(SEED.onboarding) : {}, people: {} };
    s.onboarding.roles = s.onboarding.roles || {}; s.onboarding.people = s.onboarding.people || {};
    if (!s.sources) s.sources = minzo ? clone(SEED.sources) : [];
    if (s.settings.summary === undefined) s.settings.summary = minzo ? SEED.summary : '';
    (s.workstreams || []).forEach((w) => { const t = TONE[String(w.color || '').toLowerCase()]; if (t) w.color = t; });
    return s;
  }
  /** Bring any saved or imported project up to the current version. */
  function upgrade(raw) {
    if (!raw || !Array.isArray(raw.tasks) || !raw.version) return null;
    let s = raw;
    if (s.version === 1) s = migrate(s);
    if (s.version === 2) upgrade3(s);
    return s.version === VERSION ? normalize(s) : null;
  }
  function loadProject(id) {
    try {
      let raw = JSON.parse(localStorage.getItem(pkey(id)));
      const legacy = !raw && id === 'minzo' && (raw = JSON.parse(localStorage.getItem(LEGACY_KEY)));
      const s = upgrade(raw);
      if (s) { localStorage.setItem(pkey(id), JSON.stringify(s)); if (legacy) localStorage.removeItem(LEGACY_KEY); }
      return s;
    } catch (e) { return null; }
  }
  function loadIndex() {
    try { const x = JSON.parse(localStorage.getItem(INDEX_KEY)); if (x && Array.isArray(x.list) && x.list.length) return x; } catch (e) {}
    return { current: 'minzo', list: [{ id: 'minzo', name: 'Minzo Health' }] };
  }
  let IDX = loadIndex();
  if (!IDX.list.some((p) => p.id === IDX.current)) IDX.current = IDX.list[0].id;
  const curEntry = () => IDX.list.find((p) => p.id === IDX.current);
  const hadMinzo = (() => { try { return !!(localStorage.getItem(pkey('minzo')) || localStorage.getItem(LEGACY_KEY)); } catch (e) { return false; } })();
  let S = loadProject(IDX.current) || (IDX.current === 'minzo' ? seedState() : blankState(curEntry().name));
  const saveIndex = () => { try { localStorage.setItem(INDEX_KEY, JSON.stringify(IDX)); } catch (e) {} };
  const save = () => {
    try { localStorage.setItem(pkey(IDX.current), JSON.stringify(S)); } catch (e) { toast('Could not save — browser storage is full'); }
    const e = curEntry(); if (e && e.name !== S.settings.projectName) e.name = S.settings.projectName;
    saveIndex();
    if (typeof shareTouch === 'function') shareTouch();
  };
  // Simple view (the default) keeps each screen to what needs doing now and folds the rest away;
  // "Everything" shows the full screens. What you open stays open, per project.
  const VIEW_KEY = 'pm.view';
  let viewMode = 'simple';
  try { viewMode = localStorage.getItem(VIEW_KEY) === 'full' ? 'full' : 'simple'; } catch (e) {}
  const simple = () => viewMode === 'simple';
  const UIO = () => { S.ui = S.ui || {}; return (S.ui.open = S.ui.open || {}); };
  function paintView() {
    document.body.classList.toggle('view-simple', simple());
    document.querySelectorAll('.view-seg button').forEach((b) => b.classList.toggle('on', b.dataset.v === viewMode));
  }
  function setView(v) { viewMode = v === 'full' ? 'full' : 'simple'; try { localStorage.setItem(VIEW_KEY, viewMode); } catch (e) {} paintView(); render(); }
  /** In Simple view, anything marked data-fold shows only its heading until it is opened. */
  function applyFolds(root) {
    if (!simple()) return;
    root.querySelectorAll('[data-fold]').forEach((el) => {
      const head = el.querySelector(':scope > h2'); if (!head) return;
      const key = el.dataset.fold, open = UIO()[key] === true;
      el.classList.toggle('folded', !open);
      head.classList.add('fold-head'); head.tabIndex = 0; head.setAttribute('role', 'button'); head.setAttribute('aria-expanded', open);
      const toggle = (e) => {
        if (e.target.closest('a, button, input, select, textarea')) return;
        const folded = el.classList.toggle('folded');
        head.setAttribute('aria-expanded', !folded); UIO()[key] = !folded; save();
      };
      head.onclick = toggle;
      head.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(e); } };
    });
  }
  function unfold(el) { if (el && el.classList.contains('folded')) { el.classList.remove('folded'); UIO()[el.dataset.fold] = true; save(); } }
  // <details data-remember="key"> keeps its open state too.
  document.addEventListener('toggle', (e) => { const d = e.target; if (d && d.dataset && d.dataset.remember) { UIO()[d.dataset.remember] = d.open; save(); } }, true);
  function log(text) { S.activity.unshift({ ts: Date.now(), text }); S.activity.length = Math.min(S.activity.length, 300); }
  function commit(fn, { rerender = true } = {}) { fn && fn(); save(); if (rerender) render(); }

  // ================================================================== lookups
  const member = (id) => id === 'team' ? { id: 'team', name: 'Whole team', role: 'Everyone' } : (S.team.find((m) => m.id === id) || { id: '', name: 'Unassigned', role: '' });
  const wsOf = (id) => S.workstreams.find((w) => w.id === id) || { id: '', name: 'No workstream', color: '#a59e95', leads: [] };
  const phaseOf = (id) => S.phases.find((p) => p.id === id) || { id: '', name: 'Unplanned' };
  const repoOf = (id) => S.repos.find((r) => r.id === id) || null;
  const taskRepo = (t) => repoOf(t.repo || wsOf(t.ws).repo);
  const taskRepoPath = (t) => { const r = taskRepo(t); return r && r.kind === 'github' ? GH.repoPath(r.url) : null; };
  const avColor = (id) => { if (id === 'team') return '#5f5850'; let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) | 0; return AV_COLORS[Math.abs(h) % AV_COLORS.length]; };
  const avatar = (id, title) => { if (!id) return '<span class="av" style="background:#cdc5b8" title="Unassigned">?</span>'; const m = member(id); return `<span class="av" style="background:${avColor(id)}" title="${esc(title || m.name)}">${id === 'team' ? 'ALL' : esc(U.initials(m.name))}</span>`; };
  const wsTag = (id) => { const w = wsOf(id); return `<span class="wstag" style="--c:${w.color}">${esc(w.name)}</span>`; };
  const ownerOptions = (sel, withNone = true) => (withNone ? `<option value="">Unassigned</option>` : '') +
    S.team.map((m) => `<option value="${m.id}" ${m.id === sel ? 'selected' : ''}>${esc(m.name)}</option>`).join('') +
    `<option value="team" ${sel === 'team' ? 'selected' : ''}>Whole team</option>`;
  const wsOptions = (sel, withNone) => (withNone ? `<option value="">All workstreams</option>` : '') + S.workstreams.map((w) => `<option value="${w.id}" ${w.id === sel ? 'selected' : ''}>${esc(w.name)}</option>`).join('');
  const dueBadge = (t) => {
    if (t.status === 'done') return '';
    if (!t.due) return t.week ? `<span class="due planwk" title="Planned for week ${t.week} — gets a date once you set the start date">Week ${t.week}</span>` : '';
    const d = U.daysBetween(new Date(), U.parse(t.due));
    const cls = d < 0 ? 'late' : d <= 3 ? 'soon' : '';
    const txt = d < 0 ? `${-d}d late` : d === 0 ? 'today' : d === 1 ? 'tomorrow' : U.fmt(U.parse(t.due));
    return `<span class="due ${cls}" title="Due ${U.fmtLong(U.parse(t.due))}">${txt}</span>`;
  };
  const ghBadge = (t) => {
    if (!t.gh) return '';
    const r = GH.parseRef(t.gh, taskRepoPath(t)); if (!r) return '';
    const st = t.ghState && t.ghState.state;
    return `<a class="gh ${st || ''}" href="${esc(r.url)}" target="_blank" rel="noopener" title="${esc(r.repo)}${t.ghState && t.ghState.title ? ' — ' + esc(t.ghState.title) : ''}">${r.kind === 'pull' ? 'PR ' : ''}#${r.number}${st ? ' · ' + st : ''}</a>`;
  };
  const weekStartIso = () => U.iso(U.startOfWeek(new Date()));
  const inPhase = (t) => !t.phase || t.phase === S.settings.currentPhase;
  const openTasksOf = (mid) => S.tasks.filter((t) => t.owner === mid && t.status !== 'done' && inPhase(t));
  const started = () => !!S.settings.startDate;
  const kickoff = () => (started() ? U.parse(S.settings.startDate) : null);
  const weekOf = (iso) => (started() ? Math.floor(U.daysBetween(kickoff(), U.parse(iso)) / 7) + 1 : 0);
  /** Week of the plan we're in: 0 before the start (or with no start date), 1 in the first week… */
  const currentWeek = () => (started() ? Math.max(0, weekOf(U.today())) : 0);
  /** The plan week a task belongs to: from its date once dated, otherwise its planned week. */
  const planWeek = (t) => (started() && t.due ? weekOf(t.due) : t.week || 0);
  /** Sort key: real dates first, then planned weeks, then undated. */
  const dueKey = (t) => t.due || (t.week ? 'w' + String(t.week).padStart(2, '0') : '~');
  const launchWeek = () => {
    const ws = S.tasks.filter((t) => t.phase === S.settings.currentPhase && t.week).map((t) => t.week);
    return ws.length ? Math.max(...ws) : S.template === 'minzo' ? SEED_LAUNCH_WEEK_MINZO : 8;
  };
  const longDate = (iso) => U.fmt(U.parse(iso), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const nextMonday = () => U.iso(U.addDays(U.startOfWeek(new Date()), 7));

  /** Set (or clear) the start date and re-date everything from it.
      Planned tasks follow their week; dates you set by hand move by the same number of days;
      the launch date follows the plan unless you set it yourself, in which case it shifts too. */
  function setStart(iso) {
    const st = S.settings, old = st.startDate;
    const delta = old && iso ? U.daysBetween(U.parse(old), U.parse(iso)) : 0;
    let moved = 0;
    S.tasks.forEach((t) => {
      let d = t.due;
      if (t.dueManual) { if (delta && t.due) d = U.iso(U.addDays(U.parse(t.due), delta)); }
      else if (t.week) d = planDue(t.week, iso);
      if (d !== t.due) { t.due = d; moved++; }
    });
    st.startDate = iso || '';
    if (!iso) { if (st.launchAuto) st.launchDate = ''; }
    else if (st.launchAuto || !st.launchDate) { st.launchDate = planDue(launchWeek(), iso); st.launchAuto = true; }
    else if (delta) st.launchDate = U.iso(U.addDays(U.parse(st.launchDate), delta));
    log(iso ? `🗓 Start date set to ${U.fmtLong(U.parse(iso))} — ${moved} task date${moved === 1 ? '' : 's'} updated` : '🗓 Start date cleared — the plan shows weeks until you set it');
    return moved;
  }
  function startToast(n) {
    toast(`🗓 Starting ${longDate(S.settings.startDate)} · ${n} task date${n === 1 ? '' : 's'} updated${S.settings.launchDate ? ` · launch ${longDate(S.settings.launchDate)}` : ''}`);
  }
  /** "When do you start?" card, shown until a start date is set. */
  function startBox(compact) {
    return `<div class="card start-card ${compact ? 'compact' : ''}"><div class="start-txt"><h2>🗓 When do you start?</h2>
      <p class="muted">The plan is laid out week by week — ${launchWeek()} weeks to the ${esc(phaseOf(S.settings.currentPhase).name)} launch. Pick the start date and every task, the launch date and the weekly reports are dated from it. Change it any time and everything moves with it.</p></div>
      <div class="start-form"><input type="date" class="input" id="start-date" value="${nextMonday()}" aria-label="Start date"><button class="btn primary" id="start-go">Set start date</button>
      <div class="small muted" id="start-preview"></div></div></div>`;
  }
  function bindStart(root) {
    const go = root.querySelector('#start-go'); if (!go) return;
    const inp = root.querySelector('#start-date'), pv = root.querySelector('#start-preview');
    const preview = () => { pv.textContent = inp.value ? `Week 1 tasks due ${longDate(planDue(1, inp.value))} · launch ${longDate(planDue(launchWeek(), inp.value))}` : ''; };
    inp.addEventListener('input', preview); preview();
    go.onclick = () => { if (!inp.value) { inp.focus(); return; } let n = 0; commit(() => { n = setStart(inp.value); }); startToast(n); };
  }
  const scoped = () => S.tasks.filter(inPhase);
  const sections = () => [...new Set(S.tasks.map((t) => t.section).filter(Boolean))];

  // ================================================================== suggestion pools
  const L = Reports.lines;
  const pools = {
    task: () => [...S.tasks.map((t) => t.title), ...SEED.phrases.task],
    done: () => [...S.checkins.flatMap((c) => L(c.done)), ...S.tasks.map((t) => t.title), ...SEED.phrases.done],
    next: () => [...S.checkins.flatMap((c) => L(c.next)), ...S.tasks.filter((t) => t.status !== 'done').map((t) => t.title), ...SEED.phrases.next],
    blocker: () => [...S.checkins.flatMap((c) => L(c.blockers)), ...SEED.phrases.blocker],
    risk: () => [...S.risks.map((r) => r.title), ...SEED.phrases.risk, ...SEED.phrases.blocker],
    mitigation: () => [...S.risks.map((r) => r.mitigation).filter(Boolean), ...SEED.phrases.mitigation],
    decision: () => [...S.decisions.map((d) => d.text), ...S.questions.map((q) => q.answer).filter(Boolean), ...SEED.phrases.decision],
    note: () => [...SEED.phrases.done, ...SEED.phrases.next, ...SEED.phrases.blocker, ...S.decisions.map((d) => d.text)]
  };
  const smart = (el, kind, extra = {}) => { if (el) Smart.attach(el, { pool: pools[kind], ...extra }); };

  // ================================================================== workstream / section / owner suggestion
  const KW = {
    ws_plan: ['requirements?', 'plan\\w*', 'board', 'check-?ins?', 'risks?', 'meetings?', 'stakeholders?', 'schedul\\w*', 'sprints?', 'coordinat\\w*', 'client', 'scope', 'reports?', 'stand-?ups?', 'budget', 'timeline', 'sponsor'],
    ws_design: ['design\\w*', 'wireframes?', 'figma', 'brand\\w*', 'logo', 'colou?rs?', 'ui', 'ux', 'mockups?', 'prototypes?', 'icons?', 'typograph\\w*', 'style\\w*', 'hero', 'illustrations?', 'layout', 'tokens?'],
    ws_data: ['data', 'datasets?', 'import\\w*', 'clean\\w*', 'csv', 'completeness', 'records?', 'duplicates?', 'spreadsheets?', 'fields?', 'excel', 'geocod\\w*', 'hdx', 'healthsites'],
    ws_dev: ['database', 'api', 'accounts?', 'login', 'sign-?up', 'auth\\w*', 'roles?', 'listings?', 'search', 'reviews?', 'ratings?', 'messag\\w*', 'admin', 'screens?', 'pages?', 'front-?end', 'back-?end', 'endpoints?', 'bugs?', 'responsive', 'notifications?', 'profiles?', 'migrations?'],
    ws_ai: ['ai', 'openai', 'assistant', 'gpt', 'natural[- ]language', 'embeddings?', 'prompts?', 'llm', 'chat-?bot', 'liberian', 'translat\\w*', 'model', 'rag'],
    ws_qa: ['test\\w*', 'qa', 'security', 'deploy\\w*', 'launch', 'demo', 'staging', 'production', 'releases?', 'monitor\\w*', 'backups?', 'https', 'ssl', 'certificates?', 'domain', 'hosting', 'server', 'vps', 'performance']
  };
  const kwRe = {};
  Object.entries(KW).forEach(([id, list]) => (kwRe[id] = list.map((k) => new RegExp('(^|[^a-z0-9])' + k + '($|[^a-z0-9])', 'i'))));
  const kwHits = (wsId, text) => (kwRe[wsId] || []).filter((re) => re.test(text)).length;
  function protos() {
    return S.workstreams.map((w) => ({
      id: w.id,
      texts: [w.name + ': ' + w.desc, ...w.desc.split(/,| and /).map((s) => s.trim()).filter((s) => s.length > 3),
        ...S.tasks.filter((t) => t.ws === w.id).slice(0, 40).map((t) => t.title)]
    }));
  }
  /** Suggest a workstream: meaning (sentence embeddings) + a small boost for keyword hits. */
  async function suggestWs(text) {
    if (!text || text.trim().length < 3) return null;
    const sem = Embed.ready() ? await Smart.classify(text, protos()) : [];
    const scored = S.workstreams.map((w) => {
      const s = (sem.find((x) => x.id === w.id) || { score: 0 }).score;
      const k = Math.min(2, kwHits(w.id, text));
      return { id: w.id, score: s + 0.12 * k, sem: s, k };
    }).sort((a, b) => b.score - a.score);
    const best = scored[0];
    if (!best || (best.k === 0 && best.sem < 0.25)) return null;
    return { id: best.id, score: best.score, how: sem.length ? 'meaning' : 'keywords' };
  }
  /** Suggest the feature area from the most similar existing task (by meaning). */
  async function suggestSection(text, wsId) {
    if (!Embed.ready() || !text || text.trim().length < 4) return null;
    const cands = S.tasks.filter((t) => t.section && (!wsId || t.ws === wsId));
    if (!cands.length) return null;
    const titles = cands.map((t) => t.title);
    const [qv] = await Embed.embed([text]);
    const vs = await Embed.embed(titles);
    let best = -1, bi = -1;
    vs.forEach((v, i) => { const s = Embed.sim(qv, v); if (s > best) { best = s; bi = i; } });
    return best >= 0.4 ? cands[bi].section : null;
  }
  function suggestOwner(wsId) {
    const w = wsOf(wsId);
    const leads = (w.leads || []).filter((id) => id === 'team' || S.team.some((m) => m.id === id));
    if (!leads.length) return '';
    return leads.slice().sort((a, b) => openTasksOf(a).length - openTasksOf(b).length)[0];
  }
  async function similarItems(text, list, getText, threshold = 0.86) {
    if (!Embed.ready() || !text || text.trim().length < 6) return [];
    const [qv] = await Embed.embed([text]);
    const texts = list.map(getText);
    await Embed.embed(texts);
    return list.map((x, i) => ({ x, s: Embed.sim(qv, Embed.get(texts[i])), t: texts[i] }))
      .filter((r) => r.s >= threshold && Embed.norm(r.t) !== Embed.norm(text))
      .sort((a, b) => b.s - a.s);
  }

  // ================================================================== tasks
  function setStatus(t, st, why) {
    if (t.status === st) return;
    t.status = st; t.updated = Date.now();
    t.doneAt = st === 'done' ? Date.now() : null;
    t.blockedAt = st === 'blocked' ? Date.now() : null;
    log(`${st === 'done' ? '✅' : st === 'blocked' ? '⛔' : st === 'doing' ? '▶️' : '↩️'} “${t.title}” → ${STATUS_NAME[st]}${why ? ' (' + why + ')' : ''}`);
  }
  function newTask(fields) {
    return Object.assign({ id: 't_' + uid(), title: '', ws: S.workstreams[0].id, owner: '', priority: 'med', status: 'todo', due: '', week: 0, notes: '', phase: S.settings.currentPhase, section: '', repo: '', gh: '', ghState: null, created: Date.now(), updated: Date.now(), doneAt: null, blockedAt: null }, fields);
  }
  async function quickAdd(title, { ws: forceWs } = {}) {
    title = title.trim(); if (!title) return null;
    const sug = forceWs ? { id: forceWs } : await suggestWs(title);
    const ws = sug ? sug.id : S.workstreams[0].id;
    const section = await suggestSection(title, ws);
    const t = newTask({ title, ws, owner: suggestOwner(ws), section: section || '' });
    S.tasks.push(t);
    log(`➕ Added “${title}” to ${wsOf(ws).name}`);
    commit();
    toast(`Added to <b>${esc(wsOf(ws).name)}</b>${section ? ' · ' + esc(section) : ''} · ${esc(member(t.owner).name)}${sug && sug.how === 'meaning' ? ' <span class="muted">(matched by meaning)</span>' : ''}`, { label: 'Edit', fn: () => openTask(t.id) });
    return t;
  }
  function issueBody(t) {
    return [t.notes, '', '---', `**Workstream:** ${wsOf(t.ws).name}  `, `**Phase:** ${phaseOf(t.phase).name}${t.section ? ' · ' + t.section : ''}  `,
      `**Owner:** ${member(t.owner).name}  `, t.due ? `**Due:** ${U.fmtLong(U.parse(t.due))}  ` : '', '', '_Tracked in ' + APP_NAME + '._'].join('\n').trim();
  }

  function openTask(id, defaults = {}) {
    const isNew = !id;
    const t = isNew ? newTask({ ws: defaults.ws || '', status: defaults.status || 'todo', phase: defaults.phase || S.settings.currentPhase, section: defaults.section || '', col: defaults.col || '' }) : clone(S.tasks.find((x) => x.id === id));
    if (!t) return;
    let wsTouched = !isNew || !!defaults.ws, ownerTouched = !isNew, sectionTouched = !isNew || !!defaults.section;
    const repoChoices = S.repos.map((r) => `<option value="${r.id}">${esc(r.name)}${r.url ? '' : ' (no link yet)'}</option>`).join('');
    openDrawer(isNew ? 'New task' : 'Edit task', `
      <div class="field"><label for="t-title">What needs doing?</label>
        <input class="input big" id="t-title" value="${esc(t.title)}" placeholder="e.g. Design the provider listing card">
        <div id="t-dup"></div></div>
      <div class="field"><span class="label">Status</span><div class="seg status" id="t-status">${COLS().map((c) => `<button type="button" data-v="${c.id}" data-kind="${c.kind}" class="${colOf(t) === c.id ? 'on' : ''}">${esc(c.name)}</button>`).join('')}</div></div>
      <div class="two">
        <div class="field"><label for="t-ws">Workstream <span id="t-ws-sug"></span></label><select class="input" id="t-ws">${S.workstreams.map((w) => `<option value="${w.id}" ${w.id === t.ws ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</select></div>
        <div class="field"><label for="t-owner">Owner <span id="t-owner-sug"></span></label><select class="input" id="t-owner">${ownerOptions(t.owner)}</select></div>
      </div>
      <div class="two">
        <div class="field"><label for="t-week">When <span class="hint" id="t-when-hint"></span></label><div class="when"><select class="input" id="t-week" aria-label="Plan week"><option value="0">No plan week</option>${Array.from({ length: Math.max(12, ...S.tasks.map((x) => x.week || 0)) }, (_, i) => `<option value="${i + 1}" ${t.week === i + 1 ? 'selected' : ''}>Week ${i + 1}</option>`).join('')}</select><input type="date" class="input" id="t-due" value="${esc(t.due)}" aria-label="Due date"></div></div>
        <div class="field"><span class="label">Priority</span><div class="seg" id="t-prio">${PRIO.map(([k, n]) => `<button type="button" data-v="${k}" class="${t.priority === k ? 'on' : ''}">${n}</button>`).join('')}</div></div>
      </div>
      ${simple() ? `<details class="more-fields" data-remember="task.more"${UIO()['task.more'] || t.status === 'blocked' ? ' open' : ''}><summary>More details <span class="muted small">phase, feature area, notes, links${FIELDS().length ? ', your fields' : ''}</span></summary>` : ''}
      <div class="two">
        <div class="field"><label for="t-phase">Phase</label><select class="input" id="t-phase">${S.phases.map((p) => `<option value="${p.id}" ${p.id === t.phase ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
        <div class="field"><label for="t-section">Feature area <span id="t-sec-sug"></span></label><input class="input" id="t-section" list="t-sections" value="${esc(t.section)}" placeholder="e.g. Search & discovery"><datalist id="t-sections">${sections().map((s) => `<option value="${esc(s)}">`).join('')}</datalist></div>
      </div>
      <div class="field"><div class="label-row"><label for="t-notes">Notes <span class="hint">details, links, why it’s blocked…</span></label><button type="button" class="btn sm ai" id="t-ai" title="Let the AI writer break this task into small steps">✨ Suggest steps</button></div><textarea class="input" id="t-notes" placeholder="Optional">${esc(t.notes)}</textarea></div>
      ${FIELDS().length ? `<div class="two">${FIELDS().map((f) => {
        const v = (t.custom || {})[f.id], id = 'cf-' + f.id;
        return `<div class="field"><label for="${id}">${esc(f.name)}</label>${f.type === 'select'
          ? `<select class="input" id="${id}" data-cf="${f.id}"><option value="">Not set</option>${(f.options || []).map((o) => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`
          : f.type === 'check' ? `<span class="check"><input type="checkbox" id="${id}" data-cf="${f.id}" ${v ? 'checked' : ''}><span>Yes</span></span>`
          : `<input class="input" type="${f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'}" id="${id}" data-cf="${f.id}" value="${esc(String(v == null ? '' : v))}">`}</div>`;
      }).join('')}</div>` : ''}
      <p class="small custom-hint"><a href="#" id="t-fields">${FIELDS().length ? 'Manage task fields' : '+ Add your own fields to tasks'}</a></p>
      <div class="code-box">
        <div class="label">⌥ Code &amp; links</div>
        <div class="two">
          <div class="field"><label for="t-repo">Repository</label><select class="input" id="t-repo"><option value="">Workstream default</option>${repoChoices}</select></div>
          <div class="field"><label for="t-gh">GitHub issue or PR</label><input class="input" id="t-gh" value="${esc(t.gh)}" placeholder="Paste a link, or #12"></div>
        </div>
        <div class="row" id="t-gh-actions"></div>
      </div>
      ${simple() ? '</details>' : ''}
      <div class="drawer-actions">
        <button class="btn primary" id="t-save">${isNew ? 'Add task' : 'Save changes'}</button>
        <button class="btn ghost" data-close>Cancel</button><span class="spacer"></span>
        ${isNew ? '' : '<button class="btn danger ghost" id="t-del">Delete</button>'}
      </div>`, (root) => {
      const $ = (s) => root.querySelector(s);
      const title = $('#t-title'), wsSel = $('#t-ws'), ownSel = $('#t-owner'), secIn = $('#t-section'), repoSel = $('#t-repo'), ghIn = $('#t-gh');
      repoSel.value = t.repo || '';
      if (isNew && !t.ws) wsSel.selectedIndex = -1;
      smart(title, 'task');
      smart($('#t-notes'), 'blocker', { title: 'Common notes & blockers' });
      $('#t-ai').onclick = async (e) => {
        const btn = e.currentTarget, notes = $('#t-notes'), ttl = title.value.trim(), before = notes.value;
        if (!ttl) { toast('Write what needs doing first'); title.focus(); return; }
        const w = wsSel.value ? wsOf(wsSel.value) : null;
        const lead = before.trim() ? before.trim() + '\n\n' : '';
        const prompt = `${aiAbout()}\nTask: ${ttl}\n${w ? 'Workstream: ' + w.name + '\n' : ''}${secIn.value.trim() ? 'Feature area: ' + secIn.value.trim() + '\n' : ''}${before.trim() ? 'Notes so far: ' + before.trim() + '\n' : ''}\nBreak this task into 3 to 6 small, concrete steps that one person can tick off. Reply with only the list, one step per line, each line starting with "- ". No introduction and no explanation.`;
        const text = await aiRun(btn, prompt, { max: 200, onToken: (t) => { notes.value = lead + 'Steps:\n' + t; } });
        const items = aiBullets(text);
        notes.value = items.length ? lead + 'Steps:\n' + items.slice(0, 8).map((s) => '- ' + s).join('\n') : before;
      };
      segment($('#t-status'), (v) => { const c = COLS().find((x) => x.id === v); t.status = c.kind; t.col = c.id; });
      $('#t-fields').onclick = (e) => { e.preventDefault(); closeDrawer(); settingsCard('s-fields'); };
      segment($('#t-prio'), (v) => (t.priority = v));
      wsSel.addEventListener('change', () => { wsTouched = true; t.ws = wsSel.value; suggestOwnerChip(); paintGh(); });
      ownSel.addEventListener('change', () => { ownerTouched = true; });
      secIn.addEventListener('input', () => { sectionTouched = true; });
      repoSel.addEventListener('change', () => { t.repo = repoSel.value; paintGh(); });
      ghIn.addEventListener('input', debounce(paintGh, 300));
      const weekSel = $('#t-week'), dueIn = $('#t-due');
      let dueManual = !!t.dueManual;
      const paintWhen = () => { $('#t-when-hint').textContent = dueManual ? 'set by hand — shifts by the same number of days if the start date moves' : +weekSel.value ? (started() ? 'date follows the start date' : 'dated once you set the start date') : ''; };
      weekSel.addEventListener('change', () => { dueManual = false; dueIn.value = planDue(+weekSel.value, S.settings.startDate); paintWhen(); });
      dueIn.addEventListener('change', () => { dueManual = !!dueIn.value && dueIn.value !== planDue(+weekSel.value, S.settings.startDate); paintWhen(); });
      paintWhen();

      const curRepo = () => repoOf(repoSel.value || wsOf(wsSel.value).repo);
      function paintGh() {
        const box = $('#t-gh-actions');
        const r = curRepo();
        const path = r && r.kind === 'github' ? GH.repoPath(r.url) : null;
        const ref = GH.parseRef(ghIn.value, path);
        let h = '';
        if (ref) h += `<a class="btn sm" href="${esc(ref.url)}" target="_blank" rel="noopener">Open ${ref.kind === 'pull' ? 'PR' : 'issue'} #${ref.number} ↗</a>`;
        if (ref && t.ghState) h += `<span class="gh ${t.ghState.state}">${t.ghState.state}</span>`;
        if (!ref && path) h += `<button class="btn sm" id="t-mk-issue" type="button">⇪ Create a GitHub issue${GH.token() ? '' : ' ↗'}</button>`;
        if (r && r.url && r.kind !== 'github') h += `<a class="btn sm" href="${esc(r.url)}" target="_blank" rel="noopener">Open ${esc(r.name)} ↗</a>`;
        if (path) h += `<a class="btn sm ghost" href="https://github.com/${path}" target="_blank" rel="noopener">${esc(path)} ↗</a>`;
        if (r && !r.url) h += `<span class="small muted">Add a link for “${esc(r.name)}” in <a href="#settings">Settings → Repositories</a> to plug this task into it.</span>`;
        if (!r) h += '<span class="small muted">No repository for this workstream.</span>';
        box.innerHTML = h;
        const mk = $('#t-mk-issue');
        if (mk) mk.onclick = async () => {
          const ttl = title.value.trim(); if (!ttl) { title.focus(); return; }
          const draft = Object.assign({}, t, { title: ttl, notes: $('#t-notes').value, ws: wsSel.value, owner: ownSel.value, due: $('#t-due').value, phase: $('#t-phase').value, section: secIn.value });
          try {
            mk.disabled = true; mk.textContent = 'Creating…';
            const made = await GH.createIssue(path, ttl, issueBody(draft));
            if (made) { ghIn.value = made.url; t.ghState = { state: 'open', title: made.title, checked: Date.now() }; toast(`Created issue #${made.number} — press Save to keep the link`); }
            else toast('GitHub opened in a new tab — create the issue there, then paste its link here');
          } catch (e) { toast('Could not create the issue: ' + esc(e.message)); }
          paintGh();
        };
      }
      paintGh();

      function suggestOwnerChip() {
        const o = suggestOwner(wsSel.value);
        const box = $('#t-owner-sug');
        if (!o || o === ownSel.value) { box.innerHTML = ''; return; }
        if (!ownerTouched) { ownSel.value = o; box.innerHTML = `<span class="ai-chip applied">✦ ${esc(member(o).name)} — lead</span>`; return; }
        box.innerHTML = `<span class="ai-chip">✦ ${esc(member(o).name)}?</span>`;
        box.firstChild.onclick = () => { ownSel.value = o; box.innerHTML = ''; };
      }
      let seq = 0;
      const onTitle = debounce(async () => {
        const my = ++seq, v = title.value;
        const sug = await suggestWs(v);
        if (my !== seq) return;
        const box = $('#t-ws-sug');
        if (sug && sug.id !== wsSel.value) {
          if (!wsTouched) { wsSel.value = sug.id; t.ws = sug.id; box.innerHTML = `<span class="ai-chip applied" title="Picked from the task title">✦ auto-picked</span>`; suggestOwnerChip(); paintGh(); }
          else { box.innerHTML = `<span class="ai-chip" title="Matched by ${sug.how}">✦ ${esc(wsOf(sug.id).name)}?</span>`; box.firstChild.onclick = () => { wsSel.value = sug.id; t.ws = sug.id; box.innerHTML = ''; suggestOwnerChip(); paintGh(); }; }
        } else if (!sug) box.innerHTML = '';
        if (!sectionTouched) {
          const sec = await suggestSection(v, wsSel.value);
          if (my !== seq) return;
          if (sec) { secIn.value = sec; $('#t-sec-sug').innerHTML = '<span class="ai-chip applied">✦ auto-picked</span>'; }
        }
        const dups = await similarItems(v, S.tasks.filter((x) => x.id !== t.id), (x) => x.title, 0.85);
        if (my !== seq) return;
        $('#t-dup').innerHTML = dups.length ? `<div class="notice">Looks similar to an existing task: <a href="#" data-open="${dups[0].x.id}">“${esc(dups[0].x.title)}”</a> (${STATUS_NAME[dups[0].x.status]})</div>` : '';
        const a = $('#t-dup a'); if (a) a.onclick = (e) => { e.preventDefault(); openTask(a.dataset.open); };
      }, 350);
      title.addEventListener('input', onTitle);
      title.addEventListener('smart-accept', onTitle);
      if (!isNew) suggestOwnerChip();
      $('#t-save').onclick = () => {
        const v = title.value.trim();
        if (!v) { title.focus(); return; }
        const gh = ghIn.value.trim();
        const data = { title: v, ws: wsSel.value || S.workstreams[0].id, owner: ownSel.value, priority: t.priority, due: dueIn.value, week: +weekSel.value, dueManual, notes: $('#t-notes').value.trim(), phase: $('#t-phase').value, section: secIn.value.trim(), repo: repoSel.value, gh, ghState: gh ? t.ghState : null };
        const custom = {};
        root.querySelectorAll('[data-cf]').forEach((el) => { const cv = el.type === 'checkbox' ? el.checked : el.value.trim(); if (cv !== '' && cv !== false) custom[el.dataset.cf] = cv; });
        data.custom = custom;
        commit(() => {
          let real = S.tasks.find((x) => x.id === t.id);
          if (!real) { real = newTask({ id: t.id }); S.tasks.push(real); log(`➕ Added “${v}” to ${wsOf(data.ws).name}`); }
          if (gh && real.gh !== gh) log(`🔗 Linked “${v}” to ${gh.replace('https://github.com/', '')}`);
          Object.assign(real, data, { updated: Date.now() });
          setStatus(real, t.status);
          real.col = t.col || '';
        });
        closeDrawer();
        toast(isNew ? 'Task added' : 'Task saved');
      };
      const del = $('#t-del');
      if (del) del.onclick = () => { if (!confirm('Delete this task?')) return; commit(() => { S.tasks = S.tasks.filter((x) => x.id !== t.id); log(`🗑️ Deleted “${t.title}”`); }); closeDrawer(); };
      setTimeout(() => title.focus(), 60);
    });
  }

  // ================================================================== GitHub sync & import
  async function syncGitHub({ quiet = false } = {}) {
    const linked = S.tasks.filter((t) => t.gh);
    if (!linked.length) { if (!quiet) toast('No tasks are linked to GitHub yet — open a task and paste an issue or PR link'); return; }
    const byRepo = new Map();
    linked.forEach((t) => { const r = GH.parseRef(t.gh, taskRepoPath(t)); if (r) { if (!byRepo.has(r.repo)) byRepo.set(r.repo, []); byRepo.get(r.repo).push([t, r]); } });
    let changed = 0, done = 0, missing = 0; const errors = [];
    for (const [repo, list] of byRepo) {
      try {
        const info = await GH.fetchRepo(repo);
        list.forEach(([t, r]) => {
          const i = info.get(r.number); if (!i) { missing++; return; }
          const st = GH.stateOf(i);
          if (!t.ghState || t.ghState.state !== st) changed++;
          t.ghState = { state: st, title: i.title, checked: Date.now() };
          if (S.settings.autoDoneFromGitHub && (st === 'closed' || st === 'merged') && t.status !== 'done') { setStatus(t, 'done', `${i.isPull ? 'PR' : 'issue'} #${r.number} ${st} on GitHub`); done++; }
        });
      } catch (e) { errors.push(repo + ': ' + e.message); }
    }
    S.settings.lastSync = Date.now();
    commit();
    if (!quiet || done || errors.length) toast(errors.length ? 'GitHub sync problem — ' + esc(errors[0]) : `GitHub synced · ${changed} status change${changed === 1 ? '' : 's'}${done ? ` · ${done} task${done > 1 ? 's' : ''} marked done` : ''}${missing ? ` · ${missing} linked issue${missing > 1 ? 's' : ''} not found` : ''}`);
  }

  function openImport() {
    const ghRepos = S.repos.filter((r) => r.kind === 'github' && GH.repoPath(r.url));
    if (!ghRepos.length) { toast('Add a GitHub repository link in Settings first', { label: 'Settings', fn: () => go('settings') }); return; }
    openDrawer('Import issues from GitHub', `
      <p class="muted">Issues that match an existing task by meaning are linked to it; the rest become new tasks, filed into a workstream for you. Nothing changes until you press Import.</p>
      <div class="field"><label for="im-repo">Repository</label><select class="input" id="im-repo">${ghRepos.map((r) => `<option value="${r.id}">${esc(r.name)} — ${esc(GH.repoPath(r.url))}</option>`).join('')}</select></div>
      <div class="row"><label class="row small"><input type="checkbox" id="im-closed"> Include closed issues</label><span class="spacer"></span><button class="btn primary" id="im-load">Load issues</button></div>
      <div id="im-list" class="mt"></div>`, (root) => {
      const $ = (s) => root.querySelector(s);
      $('#im-load').onclick = async () => {
        const repo = repoOf($('#im-repo').value), path = GH.repoPath(repo.url);
        const box = $('#im-list');
        box.innerHTML = '<div class="muted">Loading…</div>';
        let info;
        try { info = await GH.fetchRepo(path); } catch (e) { box.innerHTML = `<div class="notice">${esc(e.message)}</div>`; return; }
        const linkedNums = new Set(S.tasks.map((t) => { const r = GH.parseRef(t.gh, taskRepoPath(t)); return r && r.repo.toLowerCase() === path.toLowerCase() ? r.number : null; }).filter(Boolean));
        const issues = [...info.values()].filter((i) => !i.isPull && !linkedNums.has(i.number) && ($('#im-closed').checked || i.state === 'open'));
        if (!issues.length) { box.innerHTML = '<div class="empty">No unlinked issues found.</div>'; return; }
        box.innerHTML = '<div class="muted">Matching issues to tasks by meaning…</div>';
        const free = S.tasks.filter((t) => !t.gh);
        const fv = Embed.ready() ? await Embed.embed(free.map((t) => t.title)) : [];
        const rows = [];
        for (const i of issues.slice(0, 100)) {
          let match = free.find((t) => Embed.norm(t.title) === Embed.norm(i.title)) || null;
          if (!match && fv.length) {
            const [iv] = await Embed.embed([i.title]);
            let best = -1, bi = -1;
            fv.forEach((v, k) => { const s = Embed.sim(iv, v); if (s > best) { best = s; bi = k; } });
            if (best >= 0.75) match = free[bi];
          }
          rows.push({ i, match });
        }
        box.innerHTML = `<div class="list">${rows.map((r, k) => `<label class="imp-row"><input type="checkbox" data-k="${k}" checked>
          <div><b>#${r.i.number}</b> ${esc(r.i.title)} <span class="gh ${r.i.state}">${r.i.state}</span>
          <div class="small ${r.match ? 'ok' : 'muted'}">${r.match ? `✦ Link to existing task “${esc(r.match.title)}”` : '+ Create a new task'}</div></div></label>`).join('')}</div>
          <div class="drawer-actions"><button class="btn primary" id="im-go">Import ${rows.length}</button><button class="btn ghost" id="im-cancel">Cancel</button></div>`;
        box.querySelector('#im-cancel').onclick = closeDrawer;
        box.querySelector('#im-go').onclick = async () => {
          const chosen = rows.filter((r, k) => box.querySelector(`[data-k="${k}"]`).checked);
          let linked = 0, created = 0;
          for (const r of chosen) {
            const st = r.i.state, ghState = { state: st, title: r.i.title, checked: Date.now() };
            if (r.match) { r.match.gh = r.i.url; r.match.ghState = ghState; if (st === 'closed' && r.match.status !== 'done') setStatus(r.match, 'done', `issue #${r.i.number} closed`); linked++; }
            else {
              const sug = await suggestWs(r.i.title); const ws = sug ? sug.id : 'ws_dev';
              const t = newTask({ title: r.i.title, ws, owner: suggestOwner(ws), notes: (r.i.body || '').slice(0, 600), gh: r.i.url, ghState, section: (await suggestSection(r.i.title, ws)) || '' });
              if (st === 'closed') { t.status = 'done'; t.doneAt = Date.now(); }
              S.tasks.push(t); created++;
            }
          }
          log(`⇩ Imported from ${path}: ${linked} linked, ${created} new`);
          commit(); closeDrawer(); toast(`Imported · ${linked} linked to existing tasks · ${created} new`);
        };
      };
    });
  }

  async function bulkCreateIssues(tasks) {
    const todo = tasks.filter((t) => !t.gh && t.status !== 'done' && taskRepoPath(t));
    if (!todo.length) { toast('Nothing to create — every open task here already has an issue, or its repository has no GitHub link yet'); return; }
    if (!GH.token()) { toast('Creating many issues at once needs a GitHub token (Settings → GitHub)', { label: 'Settings', fn: () => go('settings') }); return; }
    const repos = [...new Set(todo.map(taskRepoPath))].join(', ');
    if (!confirm(`Create ${todo.length} GitHub issue${todo.length > 1 ? 's' : ''} in ${repos}? Each task will be linked to its new issue.`)) return;
    let n = 0;
    for (const t of todo) {
      try { const made = await GH.createIssue(taskRepoPath(t), t.title, issueBody(t)); t.gh = made.url; t.ghState = { state: 'open', title: made.title, checked: Date.now() }; n++; save(); }
      catch (e) { toast('Stopped: ' + esc(e.message)); break; }
      await new Promise((r) => setTimeout(r, 400));
    }
    log(`⇪ Created ${n} GitHub issue${n === 1 ? '' : 's'}`);
    commit(); toast(`Created ${n} issue${n === 1 ? '' : 's'}`);
  }

  // ================================================================== shared task row (Home, Plan)
  function taskRow(t) {
    return `<div class="trow ${t.status}" data-task="${t.id}"><button class="tick ${t.status === 'done' ? 'on' : ''}" data-tick="${t.id}" title="${t.status === 'done' ? 'Mark as not done' : 'Mark as done'}" aria-label="Toggle done">✓</button>
      <span class="sdot ${t.status}" title="${STATUS_NAME[t.status]}"></span><span class="tt">${esc(t.title)}</span>${ghBadge(t)}${dueBadge(t)}${avatar(t.owner)}</div>`;
  }
  function bindRows(root) {
    root.querySelectorAll('[data-tick]').forEach((b) => (b.onclick = (e) => {
      e.stopPropagation();
      const t = S.tasks.find((x) => x.id === b.dataset.tick);
      const was = t.status;
      commit(() => setStatus(t, t.status === 'done' ? 'todo' : 'done'));
      if (t.status === 'done') toast(`✅ “${esc(t.title)}” done`, { label: 'Undo', fn: () => commit(() => setStatus(t, was)) });
    }));
    root.querySelectorAll('[data-task]').forEach((el) => (el.onclick = (e) => { if (e.target.closest('a.gh, [data-tick]')) return; e.preventDefault(); openTask(el.dataset.task); }));
  }

  // ================================================================== views
  const views = {};

  // ---------------------------------------------------------------- home
  views.home = () => {
    const ph = phaseOf(S.settings.currentPhase);
    const h = Reports.health(S, null);
    const rag = Reports.overallRag(S);
    const wk = currentWeek();
    const weekStart = U.startOfWeek(new Date()), weekEndIso = U.iso(U.addDays(weekStart, 6));
    const doneWeek = S.tasks.filter((t) => t.status === 'done' && t.doneAt && t.doneAt >= weekStart.getTime()).length;
    const running = wk >= 1;
    // Before the start, show what's first up (week 1); after, what's due by Sunday.
    const dueWeek = scoped().filter((t) => t.status !== 'done' && (running ? t.due && t.due <= weekEndIso : planWeek(t) === 1)).sort((a, b) => dueKey(a).localeCompare(dueKey(b)));
    const daysToStart = started() ? U.daysBetween(new Date(), kickoff()) : null;
    const doing = scoped().filter((t) => t.status === 'doing').length;
    const launch = S.settings.launchDate ? U.daysBetween(new Date(), U.parse(S.settings.launchDate)) : null;
    const openQ = S.questions.filter((q) => !q.answer);
    const passed = S.checks.filter((c) => c.passed).length;

    const att = [];
    h.blocked.forEach((t) => att.push({ sev: 'red', html: `<b>Blocked:</b> ${esc(t.title)}<div>${esc(member(t.owner).name)} · ${esc(wsOf(t.ws).name)}</div>`, act: `<button class="btn sm" data-task="${t.id}">Open</button>` }));
    if (h.overdue.length) att.push({ sev: 'red', html: `<b>${h.overdue.length} overdue task${h.overdue.length > 1 ? 's' : ''}</b><div>${esc(h.overdue.slice(0, 3).map((t) => t.title).join(' · '))}${h.overdue.length > 3 ? '…' : ''}</div>`, act: `<a class="btn sm" href="#board?due=late">Review</a>` });
    S.risks.filter((r) => r.status !== 'closed' && Reports.riskScore(r) >= 6).forEach((r) => att.push({ sev: 'amber', html: `<b>High risk:</b> ${esc(r.title)}<div>${r.mitigation ? 'Mitigation: ' + esc(r.mitigation) : 'No mitigation yet'}</div>`, act: `<button class="btn sm" data-risk="${r.id}">Review</button>` }));
    if (openQ.length) att.push({ sev: 'amber', html: `<b>${openQ.length} open question${openQ.length > 1 ? 's' : ''} waiting for an answer</b><div>${esc(openQ[0].text)}</div>`, act: `<a class="btn sm" href="#decisions">Answer</a>` });
    const unassigned = scoped().filter((t) => !t.owner && t.status !== 'done');
    if (unassigned.length) att.push({ sev: 'blue', html: `<b>${unassigned.length} ${esc(ph.name)} task${unassigned.length > 1 ? 's' : ''} without an owner</b><div>${esc(unassigned.slice(0, 3).map((t) => t.title).join(', '))}</div>`, act: `<a class="btn sm" href="#board?owner=none">Assign</a>` });
    const missing = S.team.filter((m) => m.id !== 'm_pm' && !S.checkins.some((c) => c.member === m.id && c.date >= weekStartIso()));
    if (missing.length && wk >= 1) att.push({ sev: 'blue', html: `<b>No check-in this week</b><div>${esc(missing.map((m) => m.name).join(', '))}</div>`, act: `<a class="btn sm" href="#checkins">Check in</a>` });
    const noLink = S.repos.filter((r) => !r.url);
    if (noLink.length) att.push({ sev: 'blue', html: `<b>Plug in your repositories</b><div>${esc(noLink.map((r) => r.name).join(', '))} ${noLink.length > 1 ? 'have' : 'has'} no link yet</div>`, act: `<a class="btn sm" href="#settings">Add links</a>` });

    const steps = [
      { done: started(), text: 'Set the start date', href: '#settings' },
      S.template === 'blank' && { done: S.team.length > 1, text: 'Add your team', href: '#team' },
      S.template === 'blank' && { done: S.tasks.length > 0, text: 'Add the first tasks', href: '#board' },
      S.repos.length && { done: !S.repos.some((r) => !r.url), text: 'Link the repositories and Figma', href: '#settings' },
      S.questions.length && { done: S.questions.some((q) => q.answer), text: 'Record answers to the open questions', href: '#decisions' },
      S.team.length > 1 && { done: Object.values(S.onboarding.people).some((p) => p.firstTask), text: 'Onboard the team', href: '#onboard' },
      { done: S.checkins.length > 0, text: 'Log the first stand-up check-ins', href: '#checkins' },
      { done: S.reports.length > 0, text: 'Generate your first report', href: '#reports' }
    ].filter(Boolean);
    const latest = S.reports[0];
    const nUp = simple() ? 5 : 8, nAtt = simple() ? 3 : 7;
    const attLi = (a) => `<li><span class="sev ${a.sev}"></span><div class="what">${a.html}</div>${a.act}</li>`;

    return `
    <div class="page-head">
      <div><h1>${esc(S.settings.projectName)}</h1><p>${running ? `Week ${wk} of the plan` : started() ? `Starts ${U.fmtLong(kickoff())}${daysToStart > 0 ? ` (in ${daysToStart} day${daysToStart === 1 ? '' : 's'})` : ''}` : 'Not started yet'} · ${esc(ph.name)} · <span class="pill ${rag}">${Reports.RAG[rag].icon} ${Reports.RAG[rag].label}</span></p></div>
      <div class="row"><a class="btn" href="#checkins">✓ Log check-in</a><a class="btn primary" href="#reports">▤ Weekly report</a></div>
    </div>
    ${started() ? '' : startBox()}
    ${!S.settings.hideOnboarding && steps.some((s) => !s.done) ? `<div class="card onboard"><div class="row"><h2 style="margin:0">${S.template === 'minzo' ? `Your plan is loaded — ${S.tasks.length} tasks from the Minzo documents` : `Getting started with ${esc(S.settings.projectName)}`} <span class="count">${steps.filter((s) => s.done).length} of ${steps.length} set-up steps done</span></h2><span class="spacer"></span><button class="btn ghost sm" id="hide-onb">Hide</button></div>
      <div class="progress"><i style="width:${Math.round((100 * steps.filter((s) => s.done).length) / steps.length)}%"></i></div>
      <ol>${steps.map((s, i) => `<li class="${s.done ? 'done' : ''}" data-href="${s.href}"><span class="n">${s.done ? '✓' : i + 1}</span><span>${s.text}</span></li>`).join('')}</ol></div>` : ''}
    <div class="card hero">
      <div class="ring" style="--p:${h.pct}"><div><b>${h.pct}%</b><span>${esc(ph.name)}</span></div></div>
      <div style="min-width:0">
        <h2 style="margin-bottom:4px">${esc(ph.name)} · ${esc(ph.when || '')}</h2>
        <div class="muted">${h.done} of ${h.total} tasks done · ${doing} in progress · ${h.blocked.length} blocked${launch != null ? ` · <b>${launch >= 0 ? launch + ' days to launch' : 'launch date passed'}</b> (${U.fmt(U.parse(S.settings.launchDate), { day: 'numeric', month: 'short', year: 'numeric' })})` : ` · launch ${launchWeek()} weeks after the start`}</div>
        <div class="row mt"><span class="pill green">✓ ${doneWeek} done this week</span>${running ? `<span class="pill ${dueWeek.length ? 'amber' : 'grey'}">${dueWeek.length} due by Sunday</span>` : ''}<span class="pill ${passed === S.checks.length ? 'green' : 'grey'}">Acceptance ${passed}/${S.checks.length}</span><span class="pill ${openQ.length ? 'amber' : 'green'}">${openQ.length} open question${openQ.length === 1 ? '' : 's'}</span><a class="btn sm ghost" href="#plan">See the plan →</a></div>
      </div>
    </div>
    <div class="quick-add"><input class="input" id="qa" placeholder="Add a task — just type it; the workstream, feature area and owner are picked for you"><span class="qa-hint">Enter ↵</span></div>
    <div class="grid-2">
      <div class="card"><h2>${running ? 'Due this week' : 'First up — week 1'} <span class="count">${dueWeek.length}</span><span class="spacer"></span><a class="btn sm ghost" href="#board?due=week">Board →</a></h2>
        ${dueWeek.length ? `<div class="rows">${dueWeek.slice(0, nUp).map(taskRow).join('')}</div>${dueWeek.length > nUp ? `<a class="small more-link" href="#board?due=week">+ ${dueWeek.length - nUp} more on the board</a>` : ''}` : '<div class="empty">Nothing else due this week. 🎉</div>'}
      </div>
      <div class="card"><h2>Needs your attention <span class="count">${att.length}</span></h2>
        ${att.length ? `<ul class="attention">${att.slice(0, nAtt).map(attLi).join('')}</ul>${att.length > nAtt ? `<details class="more-inline" data-remember="home.att"${UIO()['home.att'] ? ' open' : ''}><summary>${att.length - nAtt} more</summary><ul class="attention">${att.slice(nAtt).map(attLi).join('')}</ul></details>` : ''}` : '<div class="empty">All clear — nothing blocked, overdue or high-risk. 🎉</div>'}
      </div>
    </div>
    <section class="fold-sec" data-fold="home.ws"><h2 class="section-title">Workstreams <span class="count">${simple() ? S.workstreams.length : 'open one to see its tasks on the board'}</span></h2>
    <div class="grid-3 gap-b">${S.workstreams.map((w) => {
      const wh = Reports.health(S, w.id);
      return `<div class="card ws-card" style="--c:${w.color}" data-ws="${w.id}">
        <div class="top"><div><div class="name">${esc(w.name)}</div><div class="desc">${esc((w.leads || []).map((id) => member(id).name).join(', '))}</div></div><span class="pill ${wh.rag}">${Reports.RAG[wh.rag].icon} ${Reports.RAG[wh.rag].label}</span></div>
        <div class="progress"><i style="width:${wh.pct}%"></i></div>
        <div class="meta"><span>${wh.pct}% · ${wh.done}/${wh.total} done</span><span>${wh.reasons.join(' · ') || 'no issues'}</span></div>
      </div>`;
    }).join('')}</div></section>
    <div class="grid-2">
      <div class="card" data-fold="home.report"><h2>Latest report</h2>
        ${latest ? `<div class="row"><div><b>${esc(latest.title)}</b><div class="small muted">${esc(latest.periodLabel)} · ${latest.auto ? 'auto-generated' : 'generated'} ${U.ago(latest.created)}</div></div><span class="spacer"></span><a class="btn sm" href="#reports?id=${latest.id}">Open</a></div>`
          : `<div class="muted">Your weekly status report is written automatically every ${DAYS[S.settings.reportDay]}. You can also generate one now.</div><a class="btn sm primary mt" href="#reports">Generate now</a>`}
      </div>
      <div class="card" data-fold="home.activity"><h2>Recent activity</h2>
        ${S.activity.length ? `<ul class="activity">${S.activity.slice(0, 7).map((a) => `<li><span>${esc(a.text)}</span><time>${U.ago(a.ts)}</time></li>`).join('')}</ul>` : '<div class="muted">Changes you make will show up here.</div>'}
      </div>
    </div>`;
  };
  views.home.mount = (root) => {
    const qa = root.querySelector('#qa');
    smart(qa, 'task', { title: 'Task ideas' });
    qa.addEventListener('keydown', async (e) => { if (e.key === 'Enter' && !e.defaultPrevented && qa.value.trim()) { const v = qa.value; qa.value = ''; await quickAdd(v); } });
    root.querySelectorAll('[data-ws]').forEach((el) => (el.onclick = () => go('board?ws=' + el.dataset.ws)));
    root.querySelectorAll('[data-risk]').forEach((el) => (el.onclick = () => openRisk(el.dataset.risk)));
    root.querySelectorAll('.onboard li').forEach((el) => (el.onclick = () => {
      // The start date can be set right here while its card is showing: no need to leave the page.
      const sd = root.querySelector('#start-date');
      if (sd && el.dataset.href === '#settings') { sd.scrollIntoView({ block: 'center', behavior: 'smooth' }); sd.focus({ preventScroll: true }); return; }
      go(el.dataset.href.slice(1));
    }));
    bindRows(root);
    bindStart(root);
    const hide = root.querySelector('#hide-onb'); if (hide) hide.onclick = () => commit(() => (S.settings.hideOnboarding = true));
  };

  // ---------------------------------------------------------------- plan (roadmap)
  const planUi = { phase: null, open: null, edit: new Set() };
  /** Checklists on the Plan page: the acceptance checklist plus any the team adds. Items can be added, reworded and removed. */
  const LISTS = () => (S.lists = S.lists || []);
  const allLists = () => [
    { id: 'acceptance', name: 'Acceptance checklist', fixed: true, key: 'passed', items: S.checks,
      note: S.template === 'minzo' ? 'The MVP is accepted when each of these works end to end on a phone and on a laptop.' : 'The work is accepted when each of these is true.' },
    ...LISTS().map((l) => ({ id: l.id, name: l.name, key: 'done', items: l.items }))
  ];
  function listCard(l) {
    const k = l.key, done = l.items.filter((c) => c[k]).length, ed = planUi.edit.has(l.id);
    return `<div class="card clist" data-list="${l.id}">
      <h2>${ed && !l.fixed ? `<input class="input" data-lname value="${esc(l.name)}" aria-label="Checklist name">` : esc(l.name)} <span class="count">${done}/${l.items.length} ${l.fixed ? 'passed' : 'done'}</span><span class="spacer"></span><button class="btn sm ghost" data-ledit>${ed ? 'Done' : '✎ Edit'}</button></h2>
      ${l.note ? `<p class="small muted clist-note">${esc(l.note)}</p>` : ''}
      <div class="checks">${l.items.map((c, i) => (ed
        ? `<div class="check edit"><span class="n">${i + 1}</span><input class="input" data-ltext="${c.id}" value="${esc(c.text)}" aria-label="Item ${i + 1}"><button class="icon-btn" data-ldel="${c.id}" title="Remove this item" aria-label="Remove item ${i + 1}">✕</button></div>`
        : `<label class="check ${c[k] ? 'on' : ''}"><input type="checkbox" data-check="${c.id}" ${c[k] ? 'checked' : ''}><span class="n">${i + 1}</span><span>${esc(c.text)}</span></label>`)).join('')}</div>
      ${l.items.length ? '' : '<p class="small muted">Nothing here yet. Add the first item below.</p>'}
      <input class="input clist-add" data-ladd placeholder="Add an item and press Enter" aria-label="Add an item to ${esc(l.name)}">
      ${ed && !l.fixed ? '<div class="row mt"><button class="btn sm ghost danger" data-lremove>Delete this checklist</button></div>' : ''}
    </div>`;
  }
  function bindLists(root) {
    root.querySelectorAll('[data-list]').forEach((card) => {
      const id = card.dataset.list, l = allLists().find((x) => x.id === id), k = l.key;
      const own = LISTS().find((x) => x.id === id);   // undefined for the acceptance checklist
      const refocus = (sel) => setTimeout(() => { const n = document.querySelector(`[data-list="${id}"] ${sel}`); if (n) n.focus(); }, 0);
      card.querySelector('[data-ledit]').onclick = () => { planUi.edit.has(id) ? planUi.edit.delete(id) : planUi.edit.add(id); render(); };
      card.querySelectorAll('[data-check]').forEach((cb) => (cb.onchange = () => { const c = l.items.find((x) => x.id === cb.dataset.check); commit(() => { c[k] = cb.checked; log(`${cb.checked ? '☑' : '☐'} ${l.name}: “${c.text}”`); }); }));
      card.querySelectorAll('[data-ltext]').forEach((inp) => (inp.onchange = () => { const c = l.items.find((x) => x.id === inp.dataset.ltext), v = inp.value.trim(); if (!v) { inp.value = c.text; return; } commit(() => (c.text = v), { rerender: false }); toast('Saved'); }));
      card.querySelectorAll('[data-ldel]').forEach((b) => (b.onclick = () => commit(() => { const i = l.items.findIndex((x) => x.id === b.dataset.ldel); if (i >= 0) l.items.splice(i, 1); })));
      const add = card.querySelector('[data-ladd]');
      add.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || !add.value.trim()) return;
        const text = add.value.trim();
        commit(() => { l.items.push({ id: uid(), text, [k]: false }); log(`＋ Added to ${l.name}: “${text}”`); });
        refocus('[data-ladd]');
      });
      const nm = card.querySelector('[data-lname]');
      if (nm) nm.onchange = () => { const v = nm.value.trim(); if (!v) { nm.value = own.name; return; } commit(() => (own.name = v), { rerender: false }); toast('Saved'); };
      const rm = card.querySelector('[data-lremove]');
      if (rm) rm.onclick = () => { if (!confirm(`Delete the checklist “${own.name}” and its ${own.items.length} item${own.items.length === 1 ? '' : 's'}?`)) return; planUi.edit.delete(id); commit(() => { S.lists = LISTS().filter((x) => x.id !== id); log(`🗑 Checklist deleted: ${own.name}`); }); };
    });
    const nl = root.querySelector('#list-new');
    if (nl) nl.onclick = () => {
      const l = { id: 'l_' + uid(), name: 'New checklist', items: [] };
      planUi.edit.add(l.id);
      commit(() => { LISTS().push(l); });
      setTimeout(() => { const n = document.querySelector(`[data-list="${l.id}"] [data-lname]`); if (n) { n.scrollIntoView({ block: 'center' }); n.focus(); n.select(); } }, 0);
    };
    const sa = root.querySelector('#src-add');
    if (sa) sa.addEventListener('keydown', (e) => { if (e.key !== 'Enter' || !sa.value.trim()) return; const v = sa.value.trim(); commit(() => S.sources.push(v)); setTimeout(() => { const n = document.getElementById('src-add'); if (n) n.focus(); }, 0); });
    root.querySelectorAll('[data-srcdel]').forEach((b) => (b.onclick = () => commit(() => S.sources.splice(+b.dataset.srcdel, 1))));
  }
  const planSecs = (pid) => [...new Set(S.tasks.filter((t) => pid === 'all' || t.phase === pid).map((t) => t.section || 'Other'))];
  views.plan = () => {
    if (!planUi.phase) planUi.phase = S.settings.currentPhase;
    const pid = planUi.phase;
    const tasks = S.tasks.filter((t) => pid === 'all' || t.phase === pid);
    const secs = planSecs(pid);
    const wk = currentWeek();
    if (!planUi.open) {
      // open the feature areas with work due around now (or the first one)
      const near = secs.filter((s) => tasks.some((t) => (t.section || 'Other') === s && t.status !== 'done' && planWeek(t) && planWeek(t) <= Math.max(wk, 1) + 1));
      planUi.open = new Set(near.length ? near : secs.slice(0, 1));
    }
    const pct = (list) => list.length ? Math.round((100 * list.filter((t) => t.status === 'done').length) / list.length) : 0;
    const dated = tasks.filter((t) => planWeek(t) > 0);
    const weeks = dated.length ? Math.max(...dated.map(planWeek)) : 0;
    const timeline = [];
    for (let w = 1; w <= Math.min(weeks, 26); w++) {
      const list = dated.filter((t) => planWeek(t) === w);
      timeline.push({ w, total: list.length, done: list.filter((t) => t.status === 'done').length, date: started() ? U.addDays(kickoff(), (w - 1) * 7) : null });
    }
    const maxN = Math.max(1, ...timeline.map((x) => x.total));
    const deliverables = S.tasks.filter((t) => /Deliverable/.test(t.notes || ''));
    return `
    <div class="page-head"><div><h1>Plan</h1><p>Every task by phase and feature area. Tick tasks off right here.</p></div>
      <div class="row"><button class="btn" id="pl-import">⇩ Import GitHub issues</button><button class="btn" id="pl-sync">⟳ Sync GitHub</button></div></div>
    ${started() ? '' : startBox(true)}
    <div class="row" style="margin-bottom:24px">
      <div class="seg" id="pl-phase">${S.phases.map((p) => `<button data-v="${p.id}" class="${pid === p.id ? 'on' : ''}">${esc(p.name)} <span class="muted">${pct(S.tasks.filter((t) => t.phase === p.id))}%</span></button>`).join('')}<button data-v="all" class="${pid === 'all' ? 'on' : ''}">All</button></div>
      <span class="muted small">${pid !== 'all' ? esc(phaseOf(pid).when || '') + ' · ' : ''}${tasks.length} tasks</span>
      <span class="spacer"></span><button class="btn ghost sm" id="pl-expand">${planUi.open.size >= secs.length ? 'Collapse all' : 'Expand all'}</button>
    </div>
    ${timeline.length ? `<div class="card gap-b"><h2>Week by week <span class="count">${started() ? `starts ${U.fmt(kickoff(), { day: 'numeric', month: 'short', year: 'numeric' })}${S.settings.launchDate ? ` · launch ${U.fmt(U.parse(S.settings.launchDate), { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}` : 'not started yet'}</span></h2>
      <div class="weeks">${timeline.map((x) => `<div class="wk ${x.w === wk ? 'now' : x.w < wk ? 'past' : ''}" title="Week ${x.w}: ${x.done} of ${x.total} done">
        <div class="bar"><i style="height:${Math.max(4, (100 * x.total) / maxN)}%"><s style="height:${x.total ? (100 * x.done) / x.total : 0}%"></s></i></div>
        <b>W${x.w}</b><span>${x.date ? U.fmt(x.date) : '&nbsp;'}</span></div>`).join('')}</div>
      <div class="small muted">Tasks due each week; green is done. ${started() ? 'Change the start date in Settings and every date moves with it.' : 'Set the start date and every week gets its dates.'}</div></div>` : ''}
    <div class="plan-grid">
      <div class="grid">${secs.map((s) => {
        const list = tasks.filter((t) => (t.section || 'Other') === s).sort((a, b) => dueKey(a).localeCompare(dueKey(b)));
        const p = pct(list), open = planUi.open.has(s);
        const late = list.filter((t) => t.status !== 'done' && t.due && t.due < U.today()).length;
        return `<div class="card sec ${open ? 'open' : ''}">
          <button class="sec-head" data-sec="${esc(s)}"><span class="caret">▸</span><b>${esc(s)}</b><span class="muted small">${list.filter((t) => t.status === 'done').length}/${list.length}</span>${late ? `<span class="pill red">${late} late</span>` : ''}<span class="spacer"></span><span class="mini-progress"><i style="width:${p}%"></i></span><span class="small" style="width:34px;text-align:right">${p}%</span></button>
          ${open ? `<div class="rows">${list.map(taskRow).join('')}</div>
            <div class="row" style="margin-top:8px"><button class="btn sm ghost" data-add-sec="${esc(s)}">+ Add a task here</button>${GH.token() ? `<button class="btn sm ghost" data-issues-sec="${esc(s)}">⇪ Create GitHub issues for these</button>` : ''}</div>` : ''}
        </div>`;
      }).join('')}</div>
      <div class="grid" style="align-content:start">
        ${allLists().map(listCard).join('')}
        <button class="btn add-block" id="list-new">+ New checklist <span class="muted small">launch steps, definition of done, anything</span></button>
        ${deliverables.length ? `<div class="card"><h2>Deliverables</h2><div class="rows">${deliverables.map(taskRow).join('')}</div></div>` : ''}
        <div class="card"><h2>Sources &amp; references</h2>
          ${S.sources.length ? `<ul class="src-list">${S.sources.map((s, i) => `<li><span>${esc(s)}</span><button class="icon-btn" data-srcdel="${i}" title="Remove" aria-label="Remove source ${i + 1}">✕</button></li>`).join('')}</ul>` : '<p class="small muted">Documents, links or notes the plan is based on.</p>'}
          <input class="input clist-add" id="src-add" placeholder="Add a document, link or note and press Enter" aria-label="Add a source">
          ${S.template === 'minzo' && S.sources.length ? '<p class="small muted">Where they disagree, the team reference wins. Owners and week numbers are suggestions — reassign freely.</p>' : ''}</div>
      </div>
    </div>`;
  };
  views.plan.mount = (root) => {
    segment(root.querySelector('#pl-phase'), (v) => { planUi.phase = v; planUi.open = null; render(); });
    root.querySelectorAll('[data-sec]').forEach((b) => (b.onclick = () => { const s = b.dataset.sec; planUi.open.has(s) ? planUi.open.delete(s) : planUi.open.add(s); render(); }));
    root.querySelector('#pl-expand').onclick = () => { const secs = planSecs(planUi.phase); planUi.open = planUi.open.size >= secs.length ? new Set() : new Set(secs); render(); };
    root.querySelectorAll('[data-add-sec]').forEach((b) => (b.onclick = () => { const t = S.tasks.find((x) => x.section === b.dataset.addSec); openTask(null, { section: b.dataset.addSec, phase: planUi.phase === 'all' ? undefined : planUi.phase, ws: t ? t.ws : '' }); }));
    root.querySelectorAll('[data-issues-sec]').forEach((b) => (b.onclick = () => bulkCreateIssues(S.tasks.filter((t) => t.section === b.dataset.issuesSec && (planUi.phase === 'all' || t.phase === planUi.phase)))));
    bindLists(root);
    root.querySelector('#pl-import').onclick = openImport;
    root.querySelector('#pl-sync').onclick = () => syncGitHub();
    bindRows(root);
    bindStart(root);
  };

  // ---------------------------------------------------------------- board
  const boardFilter = { ws: '', owner: '', q: '', phase: null, due: '', showAll: {} };
  views.board = (params) => {
    if (params.ws !== undefined) boardFilter.ws = params.ws;
    if (params.owner !== undefined) boardFilter.owner = params.owner;
    if (params.due !== undefined) boardFilter.due = params.due;
    if (!boardFilter.phase) boardFilter.phase = S.settings.currentPhase;
    const f = boardFilter, q = f.q.toLowerCase(), today = U.today(), weekEnd = U.iso(U.addDays(U.startOfWeek(new Date()), 6));
    const inP = (t) => f.phase === 'all' || t.phase === f.phase;
    const tasks = S.tasks.filter((t) => inP(t) && (!f.ws || t.ws === f.ws) &&
      (!f.owner || (f.owner === 'none' ? !t.owner : t.owner === f.owner)) &&
      (!f.due || (f.due === 'late' ? t.status !== 'done' && t.due && t.due < today : t.status !== 'done' && (currentWeek() >= 1 ? t.due && t.due <= weekEnd : planWeek(t) === 1))) &&
      (!q || (t.title + ' ' + t.notes + ' ' + (t.section || '') + ' ' + Object.values(t.custom || {}).join(' ')).toLowerCase().includes(q)));
    const pr = { high: 0, med: 1, low: 2 };
    const linked = S.tasks.some((t) => t.gh);
    const limit = (k) => (k === 'done' ? 8 : 15);
    const count = (id) => S.tasks.filter((t) => t.owner === id && t.status !== 'done' && inP(t)).length;
    const nf = [f.ws, f.owner, f.q, f.due].filter(Boolean).length, fOpen = !simple() || !!UIO()['board.filters'];
    return `
    <div class="page-head"><div><h1>Task board</h1><p>Tick ✓ to finish a task, drag cards between columns, or click a card for details.</p></div>
      <div class="row">${linked ? `<button class="btn adv" id="b-sync" title="Last synced ${S.settings.lastSync ? U.ago(S.settings.lastSync) : 'never'}">⟳ Sync GitHub</button>` : ''}<button class="btn ghost adv" id="b-cols">Customise columns</button><button class="btn adv" id="b-import">⇩ Import issues</button><button class="btn primary" id="new-task">+ New task</button></div></div>
    <div class="quick-add"><input class="input" id="qa" placeholder="Quick add — type a task and press Enter"><span class="qa-hint">Enter ↵</span></div>
    <div class="filters">
      <div class="seg" id="f-phase">${S.phases.map((p) => `<button data-v="${p.id}" class="${f.phase === p.id ? 'on' : ''}">${esc(p.name)}</button>`).join('')}<button data-v="all" class="${f.phase === 'all' ? 'on' : ''}">All</button></div>
      ${simple() ? `<button class="btn sm ${nf ? '' : 'ghost'}" id="f-toggle" aria-expanded="${fOpen}">${fOpen ? 'Hide filters' : 'Filter'}${nf ? ' · ' + nf + ' on' : ''}</button>` : ''}
      ${nf ? '<button class="btn ghost sm" id="f-clear">Clear filters</button>' : ''}
      <span class="spacer"></span><span class="muted small">${tasks.length} task${tasks.length === 1 ? '' : 's'}</span>
    </div>
    <div class="filter-more ${fOpen ? '' : 'hidden'}">
    <div class="filters">
      <select class="input" id="f-ws" aria-label="Workstream">${wsOptions(f.ws, true)}</select>
      <select class="input" id="f-due" aria-label="Due date"><option value="">Any due date</option><option value="week" ${f.due === 'week' ? 'selected' : ''}>${currentWeek() >= 1 ? 'Due this week' : 'Week 1'}</option><option value="late" ${f.due === 'late' ? 'selected' : ''}>Overdue</option></select>
      <input class="input" id="f-q" placeholder="Filter…" value="${esc(f.q)}" style="width:140px" aria-label="Filter">
    </div>
    <div class="people" id="f-people"><button class="chip ${!f.owner ? 'on' : ''}" data-o="">Everyone</button>${S.team.map((m) => `<button class="chip ${f.owner === m.id ? 'on' : ''}" data-o="${m.id}">${avatar(m.id)}${esc(m.name)} <span class="muted">${count(m.id)}</span></button>`).join('')}<button class="chip ${f.owner === 'team' ? 'on' : ''}" data-o="team">${avatar('team')}Whole team <span class="muted">${count('team')}</span></button><button class="chip ${f.owner === 'none' ? 'on' : ''}" data-o="none">Unassigned <span class="muted">${count('')}</span></button></div>
    </div>
    <div class="board" style="--cols:${COLS().length}">${COLS().map((col) => {
      const k = col.kind, first = COLS().find((x) => x.kind === k) === col;
      const list = tasks.filter((t) => colOf(t) === col.id).sort((a, b) => k === 'done' ? (b.doneAt || 0) - (a.doneAt || 0) : (dueKey(a).localeCompare(dueKey(b)) || pr[a.priority] - pr[b.priority]));
      const shown = f.showAll[col.id] ? list : list.slice(0, limit(k));
      return `<div class="col" data-col="${col.id}" data-kind="${k}" style="--sc:${KIND[k].color}">
        <div class="col-head">${esc(col.name)}<span class="n">${list.length}</span></div>
        <div class="col-sub">${first ? KIND[k].sub : 'Counts as ' + KIND[k].name.toLowerCase()}</div>
        ${shown.map((t) => `<div class="tcard" draggable="true" data-id="${t.id}" style="--c:${wsOf(t.ws).color}">
          <div class="t">${esc(t.title)}</div>
          ${t.section ? `<div class="sec-lbl">${esc(t.section)}</div>` : ''}
          <div class="m"><span class="prio ${t.priority}" title="${t.priority} priority"></span>${wsTag(t.ws)}${dueBadge(t)}${ghBadge(t)}${t.notes ? '<span class="small muted" title="Has notes">✎</span>' : ''}${FIELDS().map((fd) => { const fv = fieldVal(t, fd); return fv ? `<span class="due cf" title="${esc(fd.name)}">${esc(fv)}</span>` : ''; }).join('')}${avatar(t.owner)}</div>
          ${k !== 'done' ? `<button class="qdone" data-tick="${t.id}" title="Mark as done" aria-label="Mark as done">✓</button>` : ''}
        </div>`).join('')}
        ${list.length > shown.length ? `<button class="col-add" data-more="${col.id}">Show ${list.length - shown.length} more</button>` : f.showAll[col.id] && list.length > limit(k) ? `<button class="col-add" data-more="${col.id}">Show fewer</button>` : ''}
        ${list.length ? '' : `<div class="col-empty">${k === 'done' ? 'Finished tasks land here' : 'Drag a task here'}</div>`}
        ${k !== 'done' ? `<button class="col-add" data-add="${col.id}">+ Add a task</button>` : ''}
      </div>`;
    }).join('')}</div>`;
  };
  views.board.mount = (root) => {
    const qa = root.querySelector('#qa');
    smart(qa, 'task');
    qa.addEventListener('keydown', async (e) => { if (e.key === 'Enter' && !e.defaultPrevented && qa.value.trim()) { const v = qa.value; qa.value = ''; await quickAdd(v, { ws: boardFilter.ws || undefined }); setTimeout(() => { const n = document.querySelector('#qa'); n && n.focus(); }, 30); } });
    root.querySelector('#new-task').onclick = () => openTask(null, { ws: boardFilter.ws, phase: boardFilter.phase === 'all' ? undefined : boardFilter.phase });
    const plain = () => history.replaceState(null, '', '#board');
    segment(root.querySelector('#f-phase'), (v) => { boardFilter.phase = v; render(); });
    root.querySelector('#f-ws').onchange = (e) => { boardFilter.ws = e.target.value; plain(); render(); };
    root.querySelector('#f-due').onchange = (e) => { boardFilter.due = e.target.value; plain(); render(); };
    root.querySelectorAll('#f-people [data-o]').forEach((b) => (b.onclick = () => { boardFilter.owner = b.dataset.o; plain(); render(); }));
    const fq = root.querySelector('#f-q');
    fq.oninput = debounce(() => { boardFilter.q = fq.value; plain(); render(); setTimeout(() => { const n = document.querySelector('#f-q'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 0); }, 250);
    const clr = root.querySelector('#f-clear'); if (clr) clr.onclick = () => { boardFilter.ws = boardFilter.owner = boardFilter.q = boardFilter.due = ''; plain(); render(); };
    const sy = root.querySelector('#b-sync'); if (sy) sy.onclick = () => syncGitHub();
    root.querySelector('#b-import').onclick = openImport;
    root.querySelector('#b-cols').onclick = () => settingsCard('s-columns');
    const ft = root.querySelector('#f-toggle'); if (ft) ft.onclick = () => { UIO()['board.filters'] = !UIO()['board.filters']; save(); render(); };
    root.querySelectorAll('[data-more]').forEach((b) => (b.onclick = () => { boardFilter.showAll[b.dataset.more] = !boardFilter.showAll[b.dataset.more]; render(); }));
    root.querySelectorAll('[data-add]').forEach((b) => (b.onclick = () => { const c = COLS().find((x) => x.id === b.dataset.add); openTask(null, { status: c.kind, col: c.id, ws: boardFilter.ws }); }));
    bindRows(root);
    root.querySelectorAll('.tcard').forEach((c) => {
      c.onclick = (e) => { if (e.target.closest('a, button')) return; openTask(c.dataset.id); };
      c.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', c.dataset.id); c.classList.add('dragging'); });
      c.addEventListener('dragend', () => c.classList.remove('dragging'));
    });
    root.querySelectorAll('.col').forEach((col) => {
      col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('over'); });
      col.addEventListener('dragleave', () => col.classList.remove('over'));
      col.addEventListener('drop', (e) => {
        e.preventDefault(); col.classList.remove('over');
        const t = S.tasks.find((x) => x.id === e.dataTransfer.getData('text/plain'));
        const c = COLS().find((x) => x.id === col.dataset.col);
        if (t && c && colOf(t) !== c.id) {
          const was = t.status;
          commit(() => { setStatus(t, c.kind); t.col = c.id; t.updated = Date.now(); });
          if (c.kind === 'done' && was !== 'done') toast(`✅ Nice — “${esc(t.title)}” is done`);
          if (c.kind === 'blocked' && was !== 'blocked') toast('Marked as blocked', { label: 'Add a note', fn: () => openTask(t.id) });
        }
      });
    });
  };

  // ---------------------------------------------------------------- check-ins
  const ci = { member: '', date: '', picks: {} };
  views.checkins = () => {
    if (!ci.member) ci.member = (S.team.find((m) => m.id !== 'm_pm') || S.team[0]).id;
    if (!ci.date) ci.date = U.today();
    const ws0 = weekStartIso();
    const recent = S.checkins.slice().sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created).slice(0, 25);
    return `
    <div class="page-head"><div><h1>Check-ins</h1><p>Capture each person’s stand-up update in under a minute. Tap their tasks or start typing — suggestions appear as you go.</p></div>
      ${S.settings.standup ? `<span class="pill blue">🗓 Stand-ups: ${esc(S.settings.standup)}</span>` : ''}</div>
    <div class="grid-2">
      <div class="card">
        <h2>Log a check-in</h2>
        <div class="field"><span class="label">Who is checking in?</span>
          <div class="who" id="ci-who">${S.team.map((m) => `<button type="button" class="chip ${m.id === ci.member ? 'on' : ''}" data-m="${m.id}">${avatar(m.id)}${esc(m.name)}${S.checkins.some((c) => c.member === m.id && c.date >= ws0) ? ' ✓' : ''}</button>`).join('')}</div></div>
        <div class="field" style="max-width:200px"><label for="ci-date">Date</label><input type="date" class="input" id="ci-date" value="${ci.date}"></div>
        <div id="ci-form"></div>
      </div>
      <div class="grid" style="align-content:start">
        <div class="card"><h2>This week</h2><div class="status-list">${S.team.filter((m) => m.id !== 'm_pm').map((m) => {
          const c = S.checkins.filter((x) => x.member === m.id && x.date >= ws0).length;
          return `<div>${avatar(m.id)}<span>${esc(m.name)}</span><span class="small muted" title="${esc(m.tz || '')}">${esc(localTime(m.tz))}</span><span class="spacer"></span>${c ? `<span class="pill green">✓ ${c} check-in${c > 1 ? 's' : ''}</span>` : '<span class="pill grey">not yet</span>'}</div>`;
        }).join('')}</div></div>
        <div class="card" data-fold="checkins.recent"><h2>Recent check-ins</h2>
          ${recent.length ? `<div class="list">${recent.map((c) => `<div class="ci-card"><header>${avatar(c.member)}<b>${esc(member(c.member).name)}</b><span class="muted small">${U.fmtLong(U.parse(c.date))}</span><span class="spacer"></span><button class="icon-btn" title="Delete" data-del="${c.id}">🗑</button></header>
            ${L(c.done).length ? `<div class="k">Finished</div><ul>${L(c.done).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
            ${L(c.next).length ? `<div class="k">Next</div><ul>${L(c.next).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
            ${L(c.blockers).length ? `<div class="k b">Blockers</div><ul>${L(c.blockers).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
          </div>`).join('')}</div>` : '<div class="empty">No check-ins yet. Pick a person on the left to log the first one.</div>'}
        </div>
      </div>
    </div>`;
  };
  function ciFormHtml() {
    const open = openTasksOf(ci.member).sort((a, b) => (b.status === 'doing') - (a.status === 'doing') || dueKey(a).localeCompare(dueKey(b))).slice(0, 12);
    const todo = open.filter((t) => t.status !== 'doing');
    const chips = (list, kind) => list.length ? `<div class="chips-label">Tap a task to add it:</div><div class="chips">${list.map((t) => `<button type="button" class="chip add" data-kind="${kind}" data-t="${t.id}">${esc(t.title)}</button>`).join('')}</div>` : '';
    return `
      <div class="ai-tip"><span>Got their update as one message? Paste it into any box, then</span><button type="button" class="btn sm ai" id="ci-ai">✨ Sort with AI</button></div>
      <div class="ci-section"><div class="label">✅ What did they finish? <span class="hint">one item per line</span></div>
        <textarea class="input" id="ci-done" placeholder="e.g. Finished the wireframes"></textarea>
        <div class="matches" id="m-done"></div>${chips(open, 'done')}</div>
      <div class="ci-section"><div class="label">➡️ What’s next?</div>
        <textarea class="input" id="ci-next" placeholder="e.g. Start on the facility profile page"></textarea>
        <div class="matches" id="m-next"></div>${chips(todo, 'next')}</div>
      <div class="ci-section"><div class="label">⛔ Any blockers? <span class="hint">leave empty if none</span></div>
        <textarea class="input" id="ci-block" placeholder="e.g. Waiting for the dataset from the client"></textarea>
        <div class="matches" id="m-block"></div>
        <label class="row small" style="margin-top:8px"><input type="checkbox" id="ci-risk"> Also add blockers to the risk log</label></div>
      <div class="row"><button class="btn primary" id="ci-save">Save check-in</button><span class="muted small">Ticked tasks are updated on the board when you save.</span></div>`;
  }
  views.checkins.mount = (root) => {
    const form = root.querySelector('#ci-form');
    const mountForm = () => {
      ci.picks = { done: new Set(), next: new Set() };
      const auto = { done: new Map(), next: new Map(), block: new Map() };
      form.innerHTML = ciFormHtml();
      const $ = (s) => form.querySelector(s);
      const done = $('#ci-done'), next = $('#ci-next'), block = $('#ci-block');
      const mine = () => openTasksOf(ci.member);
      smart(done, 'done', { context: async () => mine().map((t) => t.title), contextTitle: 'Their open tasks' });
      smart(next, 'next', { context: async () => mine().filter((t) => t.status !== 'doing').map((t) => t.title), contextTitle: 'Their upcoming tasks' });
      smart(block, 'blocker', { context: async () => SEED.phrases.blocker, contextTitle: 'Common blockers' });
      $('#ci-ai').onclick = async (e) => {
        const btn = e.currentTarget, boxes = [done, next, block], old = boxes.map((ta) => ta.value);
        const raw = old.map((x) => x.trim()).filter(Boolean).join('\n');
        if (!raw) { toast('Paste or type their update first'); done.focus(); return; }
        const who = member(ci.member), titles = mine().slice(0, 15).map((t) => t.title);
        const prompt = `Here is a stand-up update from ${who.name} (${who.role}):\n\n<update>\n${raw}\n</update>\n\n${titles.length ? 'Their open tasks are:\n' + titles.map((t) => '- ' + t).join('\n') + '\nWhen an item is clearly about one of these tasks, use the task’s exact title.\n\n' : ''}Sort the update into three lists. Reply in exactly this format:\nFINISHED:\n- item\nNEXT:\n- item\nBLOCKERS:\n- item\nWrite "- none" under a heading when nothing fits. Keep each item short. Do not add anything that is not in the update.`;
        const text = await aiRun(btn, prompt, { max: 260 });
        if (!text) return;
        const sec = aiSections(text, ['FINISHED', 'NEXT', 'BLOCKERS']);
        const lists = [sec.FINISHED, sec.NEXT, sec.BLOCKERS].map((x) => aiList(x.join('\n')));
        if (!lists.some((l) => l.length)) { toast('The AI writer couldn’t sort that. Try again, or sort it by hand.'); return; }
        const fire = () => boxes.forEach((ta) => ta.dispatchEvent(new Event('input', { bubbles: true })));
        boxes.forEach((ta, i) => (ta.value = lists[i].join('\n')));
        fire();
        toast('Sorted: check the lists, then save', { label: 'Undo', fn: () => { boxes.forEach((ta, i) => (ta.value = old[i])); fire(); } });
      };
      const lineIs = (ta, text) => L(ta.value).some((l) => Embed.norm(l) === Embed.norm(text));
      form.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => {
        const t = S.tasks.find((x) => x.id === b.dataset.t), kind = b.dataset.kind, ta = kind === 'done' ? done : next;
        const set = ci.picks[kind];
        if (set.has(t.id)) {
          set.delete(t.id); b.classList.remove('on');
          ta.value = ta.value.split('\n').filter((l) => Embed.norm(l.replace(/^[-•*]\s*/, '')) !== Embed.norm(t.title)).join('\n');
        } else {
          set.add(t.id); b.classList.add('on');
          if (!lineIs(ta, t.title)) ta.value = (ta.value.trim() ? ta.value.replace(/\s*$/, '\n') : '') + t.title;
        }
        refreshMatches();
      }));
      // Find the tasks the typed lines are about (by meaning), so the board can be updated in one go.
      const matchInto = async (ta, box, map, statusLabel, filter) => {
        const items = L(ta.value);
        const cands = mine().filter(filter).filter((t) => !(ci.picks.done.has(t.id) || ci.picks.next.has(t.id)));
        const found = new Map();
        const tv = Embed.ready() ? await Embed.embed(cands.map((t) => t.title)) : [];
        for (const line of items) {
          const lexHit = cands.find((t) => Smart.lexScore(line, t.title) >= 0.85 && Smart.lexScore(t.title, line) >= 0.6);
          if (lexHit) { found.set(lexHit.id, { t: lexHit, strong: true }); continue; }
          if (!Embed.ready() || !cands.length) continue;
          const [lv] = await Embed.embed([line]);
          const sims = cands.map((t, i) => ({ t, s: Embed.sim(lv, tv[i]) })).sort((a, b) => b.s - a.s);
          const best = sims[0], margin = best.s - (sims[1] ? sims[1].s : 0);
          if (best.s >= 0.36 && margin >= 0.1 && !found.has(best.t.id)) found.set(best.t.id, { t: best.t, strong: best.s >= 0.55 });
        }
        [...map.keys()].forEach((k) => { if (!found.has(k)) map.delete(k); });
        found.forEach((f, k) => { if (!map.has(k)) map.set(k, f.strong); });
        box.innerHTML = [...found.values()].map(({ t }) => `<label class="match"><input type="checkbox" data-mid="${t.id}" ${map.get(t.id) ? 'checked' : ''}> ✦ Mark “${esc(t.title)}” as <b>${statusLabel}</b></label>`).join('');
        box.querySelectorAll('input').forEach((cb) => (cb.onchange = () => map.set(cb.dataset.mid, cb.checked)));
      };
      const refreshMatches = debounce(() => {
        matchInto(done, $('#m-done'), auto.done, 'done', () => true);
        matchInto(next, $('#m-next'), auto.next, 'in progress', (t) => t.status === 'todo');
        matchInto(block, $('#m-block'), auto.block, 'blocked', (t) => t.status !== 'blocked' && !auto.done.get(t.id) && !ci.picks.done.has(t.id));
      }, 500);
      [done, next, block].forEach((ta) => { ta.addEventListener('input', refreshMatches); ta.addEventListener('smart-accept', refreshMatches); });

      $('#ci-save').onclick = () => {
        if (!done.value.trim() && !next.value.trim() && !block.value.trim()) { toast('Write at least one line, or tap a task'); done.focus(); return; }
        const date = root.querySelector('#ci-date').value || U.today();
        let changed = 0;
        commit(() => {
          const c = { id: uid(), member: ci.member, date, done: done.value.trim(), next: next.value.trim(), blockers: block.value.trim(), created: Date.now() };
          S.checkins.push(c);
          log(`✓ Check-in from ${member(ci.member).name}`);
          const apply = (id, st) => { const t = S.tasks.find((x) => x.id === id); if (t && t.status !== st && !(st === 'doing' && t.status === 'done')) { setStatus(t, st); changed++; } };
          ci.picks.done.forEach((id) => apply(id, 'done'));
          auto.done.forEach((on, id) => on && apply(id, 'done'));
          ci.picks.next.forEach((id) => apply(id, 'doing'));
          auto.next.forEach((on, id) => on && apply(id, 'doing'));
          auto.block.forEach((on, id) => { if (on) { apply(id, 'blocked'); const t = S.tasks.find((x) => x.id === id); if (t && !t.notes.includes(c.blockers)) t.notes = (t.notes ? t.notes + '\n' : '') + c.blockers; } });
          if (root.querySelector('#ci-risk').checked) L(c.blockers).forEach((b) => {
            S.risks.push({ id: uid(), title: b, ws: (S.tasks.find((t) => t.owner === ci.member) || {}).ws || S.workstreams[0].id, likelihood: 2, impact: 2, owner: ci.member, mitigation: '', status: 'open', created: Date.now() });
            log(`⚠ Risk logged: “${b}”`);
          });
        });
        toast(`Check-in saved${changed ? ` · ${changed} task${changed > 1 ? 's' : ''} updated on the board` : ''}`);
      };
    };
    root.querySelectorAll('#ci-who [data-m]').forEach((b) => (b.onclick = () => {
      ci.member = b.dataset.m;
      root.querySelectorAll('#ci-who [data-m]').forEach((x) => x.classList.toggle('on', x === b));
      mountForm();
      form.querySelector('#ci-done').focus();
    }));
    root.querySelector('#ci-date').onchange = (e) => (ci.date = e.target.value);
    root.querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => { if (confirm('Delete this check-in?')) commit(() => (S.checkins = S.checkins.filter((c) => c.id !== b.dataset.del))); }));
    mountForm();
  };

  // ---------------------------------------------------------------- risks
  const riskFilter = { cell: null, showClosed: false };
  views.risks = () => {
    const open = S.risks.filter((r) => r.status !== 'closed');
    let list = riskFilter.showClosed ? S.risks.slice() : open;
    if (riskFilter.cell) list = list.filter((r) => r.likelihood === riskFilter.cell[0] && r.impact === riskFilter.cell[1]);
    list.sort((a, b) => (a.status === 'closed') - (b.status === 'closed') || Reports.riskScore(b) - Reports.riskScore(a));
    const sc = (s) => (s >= 6 ? 'r' : s >= 3 ? 'a' : 'g');
    return `
    <div class="page-head"><div><h1>Risk log</h1><p>What could go wrong, how likely it is, and what you’re doing about it.</p></div><button class="btn primary" id="new-risk">+ Log a risk</button></div>
    <div class="grid-2" style="grid-template-columns: 360px minmax(0,1fr)">
      <div class="card" style="align-self:start"><h2>Heat map</h2>
        <div class="heat">
          <div></div><div class="lab">Low impact</div><div class="lab">Medium impact</div><div class="lab">High impact</div>
          ${[3, 2, 1].map((l) => `<div class="lab">${LV[l]}<br>likelihood</div>` + [1, 2, 3].map((i) => {
            const n = open.filter((r) => r.likelihood === l && r.impact === i).length;
            const sel = riskFilter.cell && riskFilter.cell[0] === l && riskFilter.cell[1] === i;
            return `<div class="cell s${l * i} ${n ? '' : 'zero'} ${sel ? 'sel' : ''}" data-cell="${l},${i}" title="${LV[l]} likelihood × ${LV[i]} impact">${n || '·'}</div>`;
          }).join('')).join('')}
        </div>
        <p class="small muted">Click a square to filter. Score = likelihood × impact (1–9). 6+ shows on the home page.</p>
        <label class="row small"><input type="checkbox" id="show-closed" ${riskFilter.showClosed ? 'checked' : ''}> Show closed risks</label>
      </div>
      <div class="card"><h2>${riskFilter.cell ? `${LV[riskFilter.cell[0]]} likelihood × ${LV[riskFilter.cell[1]]} impact <button class="btn ghost sm" id="clear-cell">Show all</button>` : 'All risks'} <span class="count">${list.length}</span></h2>
        ${list.length ? `<div class="list">${list.map((r) => { const s = Reports.riskScore(r); return `<div class="item ${r.status === 'closed' ? 'closed' : ''}" data-r="${r.id}">
          <div class="score ${sc(s)}">${s}</div>
          <div class="body"><div class="title">${esc(r.title)}</div>
          <div class="sub">${wsTag(r.ws)} · ${esc(member(r.owner).name)} · logged ${U.fmt(r.created)}${r.status === 'closed' ? ' · closed' : ''}</div>
          <div class="sub">${r.mitigation ? '🛡 ' + esc(r.mitigation) : '<span style="color:var(--amber)">No mitigation yet — click to add one</span>'}</div></div></div>`; }).join('')}</div>`
          : '<div class="empty">No risks here. Use <b>+ Log a risk</b> — suggestions help you phrase it and pick a mitigation.</div>'}
      </div>
    </div>`;
  };
  views.risks.mount = (root) => {
    root.querySelector('#new-risk').onclick = () => openRisk(null);
    root.querySelectorAll('[data-r]').forEach((el) => (el.onclick = () => openRisk(el.dataset.r)));
    root.querySelectorAll('[data-cell]').forEach((el) => (el.onclick = () => { const c = el.dataset.cell.split(',').map(Number); riskFilter.cell = riskFilter.cell && riskFilter.cell.join() === c.join() ? null : c; render(); }));
    const cc = root.querySelector('#clear-cell'); if (cc) cc.onclick = () => { riskFilter.cell = null; render(); };
    root.querySelector('#show-closed').onchange = (e) => { riskFilter.showClosed = e.target.checked; render(); };
  };

  function openRisk(id) {
    const isNew = !id;
    const r = isNew ? { id: uid(), title: '', ws: '', likelihood: 2, impact: 2, owner: 'm_pm', mitigation: '', status: 'open' } : clone(S.risks.find((x) => x.id === id));
    let wsTouched = !isNew;
    openDrawer(isNew ? 'Log a risk' : 'Edit risk', `
      <div class="field"><label for="r-title">What could go wrong?</label><input class="input big" id="r-title" value="${esc(r.title)}" placeholder="e.g. The dataset arrives late or is incomplete"><div id="r-dup"></div></div>
      <div class="two">
        <div class="field"><span class="label">How likely?</span><div class="seg" id="r-l">${[1, 2, 3].map((v) => `<button type="button" data-v="${v}" class="${r.likelihood === v ? 'on' : ''}">${LV[v]}</button>`).join('')}</div></div>
        <div class="field"><span class="label">How bad if it happens?</span><div class="seg" id="r-i">${[1, 2, 3].map((v) => `<button type="button" data-v="${v}" class="${r.impact === v ? 'on' : ''}">${LV[v]}</button>`).join('')}</div></div>
      </div>
      <div class="two">
        <div class="field"><label for="r-ws">Workstream <span id="r-ws-sug"></span></label><select class="input" id="r-ws">${wsOptions(r.ws)}</select></div>
        <div class="field"><label for="r-owner">Owner</label><select class="input" id="r-owner">${ownerOptions(r.owner)}</select></div>
      </div>
      <div class="field"><label for="r-mit">What will we do about it? <span class="hint">focus the box to see mitigations for similar risks</span></label><textarea class="input" id="r-mit" placeholder="Mitigation plan">${esc(r.mitigation)}</textarea></div>
      ${isNew ? '' : `<div class="field"><span class="label">Status</span><div class="seg" id="r-st">${[['open', 'Open'], ['closed', 'Closed']].map(([k, n]) => `<button type="button" data-v="${k}" class="${r.status === k ? 'on' : ''}">${n}</button>`).join('')}</div></div>`}
      <div class="drawer-actions"><button class="btn primary" id="r-save">${isNew ? 'Log risk' : 'Save'}</button><button class="btn ghost" data-close>Cancel</button><span class="spacer"></span>${isNew ? '' : '<button class="btn ghost danger" id="r-del">Delete</button>'}</div>`, (root) => {
      const $ = (s) => root.querySelector(s);
      const title = $('#r-title'), wsSel = $('#r-ws');
      if (isNew) wsSel.selectedIndex = -1;
      smart(title, 'risk', { title: 'Common risks' });
      smart($('#r-mit'), 'mitigation', {
        contextTitle: 'Mitigations for similar risks',
        context: async () => {
          const pairs = [...S.risks.filter((x) => x.mitigation && x.id !== r.id).map((x) => [x.title, x.mitigation]), ...(S.template === 'minzo' ? SEED.riskPairs : [])];
          const q = title.value.trim();
          if (!q) return pairs.map((p) => p[1]);
          const ranked = await Smart.rank(q, pairs.map((p) => p[0]), { limit: 7 });
          const out = ranked.map((x) => (pairs.find((p) => Embed.norm(p[0]) === Embed.norm(x.text)) || [])[1]).filter(Boolean);
          return out.length ? out : pairs.map((p) => p[1]);
        }
      });
      segment($('#r-l'), (v) => (r.likelihood = +v));
      segment($('#r-i'), (v) => (r.impact = +v));
      if ($('#r-st')) segment($('#r-st'), (v) => (r.status = v));
      wsSel.onchange = () => (wsTouched = true);
      let seq = 0;
      const onTitle = debounce(async () => {
        const my = ++seq;
        const sug = await suggestWs(title.value);
        if (my !== seq) return;
        if (sug && !wsTouched) { wsSel.value = sug.id; $('#r-ws-sug').innerHTML = '<span class="ai-chip applied">✦ auto-picked</span>'; }
        const d = await similarItems(title.value, S.risks.filter((x) => x.id !== r.id), (x) => x.title, 0.8);
        if (my !== seq) return;
        $('#r-dup').innerHTML = d.length ? `<div class="notice">A similar risk is already logged: “${esc(d[0].x.title)}”</div>` : '';
      }, 350);
      title.addEventListener('input', onTitle); title.addEventListener('smart-accept', onTitle);
      $('#r-save').onclick = () => {
        const v = title.value.trim(); if (!v) { title.focus(); return; }
        commit(() => {
          let real = S.risks.find((x) => x.id === r.id);
          if (!real) { real = { id: r.id, created: Date.now() }; S.risks.push(real); log(`⚠ Risk logged: “${v}”`); }
          else if (real.status !== r.status) log(r.status === 'closed' ? `✅ Risk closed: “${v}”` : `⚠ Risk reopened: “${v}”`);
          Object.assign(real, { title: v, ws: wsSel.value || S.workstreams[0].id, likelihood: r.likelihood, impact: r.impact, owner: $('#r-owner').value, mitigation: $('#r-mit').value.trim(), status: r.status || 'open' });
        });
        closeDrawer(); toast(isNew ? 'Risk logged' : 'Risk saved');
      };
      const del = $('#r-del'); if (del) del.onclick = () => { if (confirm('Delete this risk?')) { commit(() => (S.risks = S.risks.filter((x) => x.id !== r.id))); closeDrawer(); } };
      setTimeout(() => title.focus(), 60);
    });
  }

  // ---------------------------------------------------------------- decisions & open questions
  views.decisions = () => {
    const list = S.decisions.slice().sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created);
    const openQ = S.questions.filter((q) => !q.answer), answered = S.questions.filter((q) => q.answer);
    return `
    <div class="page-head"><div><h1>Decisions</h1><p>Questions waiting for an answer, and a record of what was agreed. Both appear in the weekly report.</p></div></div>
    <div class="grid-2">
      <div class="card" style="align-self:start"><h2>Open questions <span class="count">${openQ.length} waiting</span><span class="spacer"></span><button class="btn sm ghost" id="q-add">+ Add a question</button></h2>
        <div id="q-new"></div>
        ${openQ.length ? `<div class="list">${openQ.map((q) => `<div class="qa-item"><div class="title">${esc(q.text)}</div>
          <div class="row"><input class="input" data-ans="${q.id}" placeholder="Type the answer once it’s decided…" style="flex:1"><button class="btn sm primary" data-rec="${q.id}">Record</button><button class="icon-btn" data-qdel="${q.id}" title="Delete question">🗑</button></div></div>`).join('')}</div>` : '<div class="empty">Every question has an answer. 🎉</div>'}
        ${answered.length ? `<details class="mt"><summary class="small muted">${answered.length} answered</summary><div class="list mt">${answered.map((q) => `<div class="qa-item done"><div class="title">✓ ${esc(q.text)}</div><div class="small muted">${esc(q.answer)}</div></div>`).join('')}</div></details>` : ''}
      </div>
      <div class="grid" style="align-content:start">
        <div class="card" data-fold="decisions.add"><h2>Log a decision</h2>
          <div class="field"><label for="d-text">What was decided?</label><input class="input big" id="d-text" placeholder="e.g. Moved SMS message alerts to the next phase"></div>
          <div class="row">
            <div class="field" style="margin:0"><label for="d-date">Date</label><input type="date" class="input" id="d-date" value="${U.today()}"></div>
            <div class="field" style="margin:0"><label for="d-by">Decided by</label><select class="input" id="d-by">${ownerOptions('m_pm', false)}</select></div>
            <div class="field" style="margin:0;flex:1;min-width:160px"><label for="d-why">Why? <span class="hint">optional</span></label><input class="input" id="d-why" placeholder="Context or reason"></div>
            <button class="btn primary" id="d-add" style="align-self:flex-end">Add</button>
          </div>
        </div>
        <div class="card"><h2>Decision log <span class="count">${list.length}</span></h2>
          ${list.length ? `<div class="list">${list.map((d) => `<div class="item" style="cursor:default"><div class="score g" style="width:auto;padding:0 8px;font-size:12px">${U.fmt(U.parse(d.date))}</div><div class="body"><div class="title">${esc(d.text)}</div><div class="sub">${esc(member(d.by).name)}${d.why ? ' · ' + esc(d.why) : ''}</div></div><button class="icon-btn" data-del="${d.id}" title="Delete">🗑</button></div>`).join('')}</div>` : '<div class="empty">No decisions logged yet.</div>'}
        </div>
      </div>
    </div>`;
  };
  views.decisions.mount = (root) => {
    const t = root.querySelector('#d-text');
    smart(t, 'decision');
    const add = () => {
      if (!t.value.trim()) { t.focus(); return; }
      commit(() => { S.decisions.push({ id: uid(), text: t.value.trim(), date: root.querySelector('#d-date').value || U.today(), by: root.querySelector('#d-by').value, why: root.querySelector('#d-why').value.trim(), created: Date.now() }); log(`◆ Decision: “${t.value.trim()}”`); });
      toast('Decision logged');
    };
    root.querySelector('#d-add').onclick = add;
    t.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.defaultPrevented) add(); });
    root.querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => { if (confirm('Delete this decision?')) commit(() => (S.decisions = S.decisions.filter((d) => d.id !== b.dataset.del))); }));
    root.querySelectorAll('[data-ans]').forEach((inp) => {
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.defaultPrevented) root.querySelector(`[data-rec="${inp.dataset.ans}"]`).click(); });
    });
    root.querySelectorAll('[data-rec]').forEach((b) => (b.onclick = () => {
      const q = S.questions.find((x) => x.id === b.dataset.rec), inp = root.querySelector(`[data-ans="${q.id}"]`), a = inp.value.trim();
      if (!a) { inp.focus(); return; }
      commit(() => { q.answer = a; q.answeredAt = Date.now(); S.decisions.push({ id: uid(), text: a, why: 'Answers: ' + q.text, by: 'm_pm', date: U.today(), created: Date.now() }); log(`◆ Answered: “${q.text}”`); });
      toast('Answer recorded and added to the decision log');
    }));
    root.querySelectorAll('[data-qdel]').forEach((b) => (b.onclick = () => { if (confirm('Delete this question?')) commit(() => (S.questions = S.questions.filter((q) => q.id !== b.dataset.qdel))); }));
    root.querySelector('#q-add').onclick = () => {
      const box = root.querySelector('#q-new');
      if (box.innerHTML) { box.querySelector('input').focus(); return; }
      box.innerHTML = `<div class="row" style="margin-bottom:12px"><input class="input" id="q-text" placeholder="What needs an answer?" style="flex:1"><button class="btn sm primary" id="q-save">Add</button></div>`;
      const inp = box.querySelector('#q-text');
      const addQ = () => { if (inp.value.trim()) commit(() => { S.questions.push({ id: uid(), text: inp.value.trim(), answer: '', answeredAt: null }); log(`❓ Question added: “${inp.value.trim()}”`); }); };
      box.querySelector('#q-save').onclick = addQ;
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') addQ(); });
      inp.focus();
    };
  };

  // ---------------------------------------------------------------- reports
  const rep = { type: 'weekly', period: 'this', target: '', from: '', to: '', note: '', current: null };
  views.reports = (params) => {
    if (params.id) { const r = S.reports.find((x) => x.id === params.id); if (r) rep.current = r; }
    const targetSel = rep.type === 'workstream' ? `<div class="field"><label for="rp-target">Workstream</label><select class="input" id="rp-target">${wsOptions(rep.target)}</select></div>`
      : rep.type === 'person' ? `<div class="field"><label for="rp-target">Team member</label><select class="input" id="rp-target">${S.team.map((m) => `<option value="${m.id}" ${m.id === rep.target ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></div>` : '';
    const noPeriod = rep.type === 'risks' || rep.type === 'plan';
    return `
    <div class="page-head"><div><h1>Reports</h1><p>Written for you from the board, check-ins, risks, decisions and GitHub. A weekly status report is saved automatically every ${DAYS[S.settings.reportDay]}.</p></div></div>
    <div class="report-layout">
      <div class="grid report-controls">
        <div class="card">
          <h2>Create a report</h2>
          <div class="rtype" id="rp-type">${Reports.TYPES.map((t) => `<label><input type="radio" name="rt" value="${t.id}" ${rep.type === t.id ? 'checked' : ''}><div><b>${t.name}</b><span>${t.desc}</span></div></label>`).join('')}</div>
          <div class="mt">${targetSel}
          ${!noPeriod ? `<div class="field"><label for="rp-period">Period</label><select class="input" id="rp-period">
            ${[['this', 'This week'], ['last', 'Last week'], ['two', 'Last 2 weeks'], ['all', 'Whole project'], ['custom', 'Custom dates…']].map(([k, n]) => `<option value="${k}" ${rep.period === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
            <div class="two ${rep.period === 'custom' ? '' : 'hidden'}" id="rp-custom"><div class="field"><label for="rp-from">From</label><input type="date" class="input" id="rp-from" value="${rep.from}"></div><div class="field"><label for="rp-to">To</label><input type="date" class="input" id="rp-to" value="${rep.to}"></div></div>` : ''}
          <div class="field"><label for="rp-note">Add a note <span class="hint">optional — highlights, asks, context</span></label><textarea class="input" id="rp-note" placeholder="e.g. Great week for design; we need the dataset by Friday">${esc(rep.note)}</textarea></div>
          <button class="btn primary" id="rp-gen" style="width:100%;justify-content:center">Generate report</button></div>
        </div>
        <div class="card"><h2>Saved reports <span class="count">${S.reports.length}</span></h2>
          ${S.reports.length ? `<div class="saved">${S.reports.map((r) => `<button data-open="${r.id}" class="${rep.current && rep.current.id === r.id ? 'on' : ''}"><span>${r.auto ? '⚡' : '▤'}</span><span style="flex:1;min-width:0"><b>${esc(r.title)}</b><small>${esc(r.periodLabel)}${r.auto ? ' · auto' : ''}</small></span></button>`).join('')}</div>` : '<div class="muted small">Generated reports are kept here.</div>'}
        </div>
      </div>
      <div class="card report-wrap" id="rp-out">${rep.current ? reportCard(rep.current) : `<div class="report-paper"><div class="empty">Pick a report type and press <b>Generate report</b>.<br>You can then copy it, download it, print it to PDF or save it to GitHub.</div></div>`}</div>
    </div>`;
  };
  function reportCard(r) {
    return `<div class="report-toolbar">
        <b style="margin-right:auto">${esc(r.title)}</b>
        <button class="btn sm ai" data-act="ai" title="Let the AI writer rewrite the summary in plain language">✨ AI summary</button>
        <button class="btn sm" data-act="copy">⧉ Copy</button>
        <button class="btn sm" data-act="download">⬇ .md</button>
        <button class="btn sm" data-act="print">🖨 Print / PDF</button>
        <button class="btn sm" data-act="github" title="Opens GitHub with the report filled in — you press Commit">⇪ Save to GitHub</button>
        <button class="btn sm" data-act="issue" title="Opens a new GitHub issue with the report filled in">◎ Issue</button>
        <button class="btn sm ghost danger" data-act="delete" title="Delete this saved report">🗑</button>
      </div>
      <div class="report-paper doc">${U.md2html(r.md)}</div>`;
  }
  views.reports.mount = (root) => {
    root.querySelectorAll('#rp-type input').forEach((i) => (i.onchange = () => { rep.type = i.value; rep.target = ''; rep.note = root.querySelector('#rp-note').value; render(); }));
    const per = root.querySelector('#rp-period');
    if (per) per.onchange = () => { rep.period = per.value; root.querySelector('#rp-custom').classList.toggle('hidden', per.value !== 'custom'); };
    const note = root.querySelector('#rp-note');
    smart(note, 'note', { title: 'Phrases' });
    note.oninput = () => (rep.note = note.value);
    root.querySelector('#rp-gen').onclick = async () => {
      const tsel = root.querySelector('#rp-target');
      rep.target = tsel ? tsel.value : '';
      rep.from = (root.querySelector('#rp-from') || {}).value || '';
      rep.to = (root.querySelector('#rp-to') || {}).value || '';
      const p = Reports.period(rep.type === 'risks' || rep.type === 'plan' ? 'all' : rep.period, rep.from, rep.to);
      const btn = root.querySelector('#rp-gen'); btn.textContent = 'Writing…'; btn.disabled = true;
      const md = await Reports.generate(S, rep.type, p, { target: rep.target, note: rep.note });
      const type = Reports.TYPES.find((t) => t.id === rep.type);
      const title = rep.type === 'workstream' ? wsOf(rep.target).name + ' report' : rep.type === 'person' ? member(rep.target).name + ' — report' : type.name + (rep.type === 'weekly' ? ' report' : '');
      const r = { id: uid(), type: rep.type, title, periodLabel: p.label, start: p.start, end: p.end, md, created: Date.now(), auto: false };
      commit(() => { S.reports.unshift(r); S.reports.length = Math.min(S.reports.length, 60); log(`▤ Generated ${title}`); }, { rerender: false });
      rep.current = r;
      render();
      const out = document.getElementById('rp-out');
      if (out && out.getBoundingClientRect().top > window.innerHeight * 0.6) out.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    root.querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => { rep.current = S.reports.find((r) => r.id === b.dataset.open); render(); }));
    root.querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => reportAction(b.dataset.act, rep.current)));
  };
  function fileName(r) { return `${U.iso(r.created)}-${r.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.md`; }
  const reportRepoPath = () => { const r = repoOf(S.settings.reportRepo); return r && r.kind === 'github' ? GH.repoPath(r.url) : null; };
  async function copy(text) { try { await navigator.clipboard.writeText(text); return true; } catch (e) { return false; } }
  async function reportAction(act, r) {
    if (!r) return;
    if (act === 'copy') toast((await copy(r.md)) ? 'Markdown copied — paste it into email, WhatsApp, Slack or GitHub' : 'Could not copy — use Download instead');
    if (act === 'ai') { await aiReportSummary(r); return; }
    if (act === 'download') U.download(fileName(r), r.md);
    if (act === 'print') window.print();
    if (act === 'delete') { if (confirm('Delete this saved report?')) { commit(() => (S.reports = S.reports.filter((x) => x.id !== r.id)), { rerender: false }); rep.current = null; render(); } }
    if (act === 'github' || act === 'issue') {
      const repo = reportRepoPath();
      if (!repo) { toast('Choose a GitHub repository for reports in Settings first', { label: 'Settings', fn: () => go('settings') }); return; }
      const big = r.md.length > 6000;
      const url = act === 'github'
        ? `https://github.com/${repo}/new/main?filename=${encodeURIComponent('reports/' + fileName(r))}` + (big ? '' : `&value=${encodeURIComponent(r.md)}`)
        : `https://github.com/${repo}/issues/new?title=${encodeURIComponent(r.title + ' — ' + r.periodLabel)}` + (big ? '' : `&body=${encodeURIComponent(r.md)}`);
      if (big) { await copy(r.md); toast('Report is long, so it was copied — paste it into the GitHub page that just opened'); }
      window.open(url, '_blank', 'noopener');
    }
  }

  // automatic weekly report
  let autoBusy = false;
  async function autoReport() {
    if (autoBusy) return;
    autoBusy = true;
    try { await autoReportInner(); } finally { autoBusy = false; }
  }
  async function autoReportInner() {
    const now = new Date();
    const wk = U.startOfWeek(now);
    if (!started() || now < kickoff()) return; // nothing to report before the start
    const rdDate = U.addDays(wk, (S.settings.reportDay + 6) % 7);
    const due = now >= rdDate;
    const targetStart = due ? wk : U.addDays(wk, -7);
    if (targetStart < U.startOfWeek(kickoff())) return;
    const p = Reports.period(due ? 'this' : 'last');
    const existing = S.reports.find((r) => r.auto && r.start === targetStart.getTime());
    if (existing && !due) return;
    const md = await Reports.generate(S, 'weekly', p, {});
    if (existing) { existing.md = md; existing.created = Date.now(); save(); return; }
    const r = { id: uid(), type: 'weekly', title: 'Weekly status report', periodLabel: p.label, start: p.start, end: p.end, md, created: Date.now(), auto: true };
    S.reports.unshift(r); log('⚡ Weekly status report generated automatically'); save();
    toast('⚡ Your weekly status report is ready', { label: 'Open', fn: () => go('reports?id=' + r.id) });
    if (route().view === 'home') render();
  }

  // ---------------------------------------------------------------- team
  function localTime(tz) {
    if (!tz) return '';
    try { return new Intl.DateTimeFormat(undefined, { timeZone: tz, hour: 'numeric', minute: '2-digit', weekday: 'short' }).format(new Date()); } catch (e) { return ''; }
  }
  views.team = () => `
    <div class="page-head"><div><h1>Team</h1><p>Names, roles and local times. Edit anything — changes are saved straight away.</p></div>${S.settings.standup ? `<span class="pill blue">🗓 Stand-ups: ${esc(S.settings.standup)}</span>` : ''}</div>
    <div class="grid-3">${S.team.map((m) => {
      const ts = S.tasks.filter((t) => t.owner === m.id && inPhase(t));
      const last = S.checkins.filter((c) => c.member === m.id).map((c) => c.date).sort().pop();
      const wss = S.workstreams.filter((w) => (w.leads || []).includes(m.id));
      const next = ts.filter((t) => t.status !== 'done' && t.due).sort((a, b) => a.due.localeCompare(b.due))[0];
      return `<div class="card member" data-mid="${m.id}">
        <div class="head">${avatar(m.id)}<div style="flex:1;display:grid;gap:6px"><input class="input" data-f="name" value="${esc(m.name)}" aria-label="Name"><input class="input" data-f="role" value="${esc(m.role)}" aria-label="Role" style="font-size:12px"></div></div>
        <div class="row small"><span title="Local time">🕒 ${esc(localTime(m.tz) || '—')}</span><select class="input" data-f="tz" aria-label="Time zone" style="flex:1;padding:4px 8px;font-size:12px">${(TZS.includes(m.tz) || !m.tz ? TZS : [m.tz, ...TZS]).map((z) => `<option ${z === m.tz ? 'selected' : ''}>${z}</option>`).join('')}</select></div>
        <div class="chips">${wss.map((w) => wsTag(w.id)).join('') || '<span class="small muted">Not leading a workstream</span>'}</div>
        <div class="nums"><div><b>${ts.filter((t) => t.status !== 'done').length}</b>open</div><div><b>${ts.filter((t) => t.status === 'done').length}</b>done</div><div><b>${ts.filter((t) => t.status === 'blocked').length}</b>blocked</div><div><b>${last ? U.fmt(U.parse(last)) : '—'}</b>check-in</div></div>
        ${next ? `<div class="small muted">Next due: <a href="#" data-task="${next.id}">${esc(next.title)}</a> (${U.fmt(U.parse(next.due))})</div>` : ''}
        <div class="row"><a class="btn sm" href="#board?owner=${m.id}">View tasks</a><button class="btn sm" data-rep="${m.id}">Report</button><a class="btn sm" href="#onboard?m=${m.id}">${obStatus(m.id).complete ? '✓ Onboarded' : 'Onboard'}</a>${m.id !== 'm_pm' ? `<span class="spacer"></span><button class="btn sm ghost danger" data-rm="${m.id}">Remove</button>` : ''}</div>
      </div>`;
    }).join('')}
      <div class="card member" data-fold="team.add"><h2>Add a person</h2>
        <input class="input" id="nm-name" placeholder="Name" aria-label="Name"><input class="input" id="nm-role" placeholder="Role, e.g. QA tester" aria-label="Role">
        <select class="input" id="nm-tz" aria-label="Time zone">${TZS.map((z) => `<option>${z}</option>`).join('')}</select>
        <button class="btn primary" id="nm-add">Add to team</button></div>
    </div>`;
  views.team.mount = (root) => {
    root.querySelectorAll('[data-mid] [data-f]').forEach((inp) => (inp.onchange = () => {
      const m = S.team.find((x) => x.id === inp.closest('[data-mid]').dataset.mid);
      const v = inp.value.trim(); if (!v) { inp.value = m[inp.dataset.f]; return; }
      commit(() => { m[inp.dataset.f] = v; }, { rerender: inp.dataset.f === 'tz' });
      toast('Saved');
    }));
    root.querySelectorAll('[data-rep]').forEach((b) => (b.onclick = () => { rep.type = 'person'; rep.target = b.dataset.rep; rep.current = null; go('reports'); }));
    bindRows(root);
    root.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => {
      const m = member(b.dataset.rm), n = S.tasks.filter((t) => t.owner === m.id).length;
      if (!confirm(`Remove ${m.name}?${n ? ` Their ${n} task(s) will become unassigned.` : ''}`)) return;
      commit(() => { S.team = S.team.filter((x) => x.id !== m.id); S.tasks.forEach((t) => { if (t.owner === m.id) t.owner = ''; }); S.workstreams.forEach((w) => (w.leads = (w.leads || []).filter((x) => x !== m.id))); });
    }));
    root.querySelector('#nm-add').onclick = () => {
      const name = root.querySelector('#nm-name').value.trim(); if (!name) return;
      commit(() => { S.team.push({ id: 'm_' + uid(), name, role: root.querySelector('#nm-role').value.trim() || 'Team member', tz: root.querySelector('#nm-tz').value }); log(`👋 ${name} joined the team`); });
    };
  };

  // ================================================================== AI writer (Groq by default, or another provider; the user's own key)
  const AI_SYSTEM = 'You are the writing assistant inside a project management app. Write in plain, simple English and keep it short. Use only the facts you are given: never invent names, numbers, dates or tasks.';
  const aiAbout = () => `Project: ${S.settings.projectName}${S.settings.summary ? ' — ' + S.settings.summary : ''}`;
  /** The writer needs an API key; without one, point to Settings. */
  function aiReady() {
    if (AI.hasKey()) return true;
    toast(AI.provider().custom ? 'Set up your AI service to use the ✨ buttons' : `Add your ${AI.provider().name} API key to use the ✨ buttons`, { label: 'Settings', fn: () => settingsCard('s-ai') });
    return false;
  }
  /** Run one AI request from a button. While it writes, the button becomes a Stop button. */
  async function aiRun(btn, prompt, { max = 300, onToken } = {}) {
    if (!aiReady()) return null;
    const label = btn.innerHTML, click = btn.onclick;
    let stopped = false;
    btn.innerHTML = '■ Stop'; btn.onclick = (e) => { e.preventDefault(); stopped = true; AI.stop(); };
    try {
      const text = await AI.write([{ role: 'system', content: AI_SYSTEM }, { role: 'user', content: prompt }], { max, onToken });
      if (stopped) { toast('Stopped: nothing was changed'); return null; } // a half-written draft isn't useful
      return text || null;
    } catch (e) { toast(esc(e.message)); return null; }
    finally { btn.innerHTML = label; btn.onclick = click; }
  }
  /** Lines of a reply as clean list items (bullets, numbers and "none" removed). */
  const BULLET = /^\s*(?:[-•*]|\d+[.)]|\[[ x]\])\s+/i;
  const aiList = (text) => String(text || '').split('\n').map((l) => l.replace(BULLET, '').replace(/\*\*/g, '').trim()).filter((l) => l && !/:$/.test(l) && !/^\(?none\)?\.?$/i.test(l));
  /** Only the list lines of a reply (skips a chatty intro), or every line if it has no list. */
  const aiBullets = (text) => { const lines = String(text || '').split('\n'); const b = lines.filter((l) => BULLET.test(l)); return aiList((b.length ? b : lines).join('\n')); };
  /** Split a "HEADING:\n- a\n- b" reply into { HEADING: [lines] }. */
  function aiSections(text, heads) {
    const out = {}; heads.forEach((h) => (out[h] = []));
    const re = new RegExp('^\\s*[#*]*\\s*(' + heads.join('|') + ')\\s*\\**\\s*:?\\s*\\**\\s*(.*)$', 'i');
    let cur = null;
    String(text).split('\n').forEach((line) => {
      const m = line.match(re);
      if (m) { cur = m[1].toUpperCase(); if (m[2].trim()) out[cur].push(m[2]); return; }
      if (cur) out[cur].push(line);
    });
    return out;
  }
  async function aiReportSummary(r) {
    const btn = document.querySelector('#rp-out [data-act="ai"]');
    const paper = document.querySelector('#rp-out .report-paper');
    if (!btn || !paper) return;
    const live = document.createElement('div');
    live.className = 'ai-live'; live.innerHTML = '<b>✨ AI summary</b><p class="muted">Writing…</p>';
    paper.prepend(live);
    const src = r.mdBefore || r.md;
    const text = await aiRun(btn, `Here is a project status report in Markdown:\n\n<report>\n${src.slice(0, 7000)}\n</report>\n\nWrite a short summary of this report for busy stakeholders: one paragraph of 3 to 5 sentences, plain text, no headings and no lists. Say how far along the work is, what got done, what is blocked or at risk, and what comes next. Use only facts from the report.`,
      { max: 260, onToken: (t) => (live.querySelector('p').textContent = t) });
    live.remove();
    if (!text) return;
    const block = `## Summary\n\n${text.replace(/\s*\n+\s*/g, ' ')}\n\n_✨ Summary drafted by the AI writer: check it before you send the report._\n\n`;
    const re = /## Summary\n\n[\s\S]*?\n\n(?=## |---)/;
    const md = re.test(src) ? src.replace(re, block) : /\n## /.test(src) ? src.replace(/\n## /, '\n' + block + '## ') : src + '\n' + block;
    commit(() => { r.mdBefore = src; r.md = md; log(`✨ AI summary added to ${r.title}`); });
    toast('Summary rewritten by the AI writer', { label: 'Undo', fn: () => commit(() => { r.md = r.mdBefore; delete r.mdBefore; }) });
  }
  function aiSettingsCard() {
    const p = AI.provider(), has = AI.hasKey(), list = has ? AI.models() : [];
    const keyLink = p.keys ? ` <a href="${p.keys}" target="_blank" rel="noopener">Create an API key</a> and paste it below.` : '';
    return `<div class="card" id="s-ai"><h2>✨ AI writer <span class="pill blue">${esc(p.name)}</span></h2>
      <p class="muted">Drafts text for you: a plain-language summary for reports, onboarding guides, the steps for a task, and sorting a stand-up message into finished / next / blockers. Look for the ✨ buttons. It also answers questions in Ask AI.</p>
      <div class="field"><label for="s-ai-prov">Provider</label>
        <select class="input" id="s-ai-prov">${AI.providers().map((q) => `<option value="${q.id}" ${q.id === p.id ? 'selected' : ''}>${esc(q.name)}${q.id === 'groq' ? ' (default)' : ''}${AI.hasKey(q.id) ? ' ✓' : ''}</option>`).join('')}</select>
        <div class="small muted" style="margin-top:8px">${esc(p.name)}: ${esc(p.note)}.${keyLink} Each provider keeps its own key, so you can switch back at any time.</div></div>
      ${p.custom ? `<div class="field"><label for="s-ai-url">Address of the service</label><input class="input" id="s-ai-url" value="${esc(AI.baseUrl())}" placeholder="https://example.com/v1 — or http://localhost:11434/v1 for Ollama" autocomplete="off"></div>` : ''}
      <div class="field"><label for="s-ai-key">${p.custom ? 'API key (if the service needs one)' : esc(p.name) + ' API key'}</label>
        <div class="row"><input class="input" type="password" id="s-ai-key" placeholder="${AI.key() ? 'A key is saved — paste a new one to replace it' : esc(p.hint || 'API key')}" autocomplete="off" style="flex:1"><button class="btn sm" id="s-ai-save">Save</button>${has ? '<button class="btn sm ghost" id="s-ai-clear">Remove</button>' : ''}</div></div>
      ${has ? `<div class="field"><label for="s-ai-model">Model</label>${list.length
        ? `<select class="input" id="s-ai-model">${list.map((id) => `<option value="${esc(id)}" ${id === AI.model() ? 'selected' : ''}>${esc(AI.label(id))}</option>`).join('')}</select>`
        : `<input class="input" id="s-ai-model" value="${esc(AI.model())}" placeholder="Type the model’s name, as the provider writes it" autocomplete="off">`}</div>
      <div class="row"><button class="btn sm" id="s-ai-test">Test</button><span class="small muted" id="s-ai-msg"></span></div>` : ''}
      <p class="small muted mt">When you press a ✨ button or ask a question, the text it needs (for example the report, or the task and the project description) is sent to ${esc(p.name)}; nothing is sent otherwise. Keys are stored only in this browser and never included in backups or the published site.${p.limits ? ` Free-plan limits depend on the model: see <a href="${p.limits}" target="_blank" rel="noopener">your limits</a>.` : ''} AI can get things wrong, so read what it writes.</p>
    </div>`;
  }
  /** Check a pasted key with the chosen provider, then keep it in this browser. Returns true when saved. */
  async function saveAiKey(v, b, url) {
    const p = AI.provider();
    v = String(v || '').trim();
    if (p.custom) {
      url = String(url === undefined ? AI.baseUrl() : url).trim();
      if (!/^https?:\/\//i.test(url)) { toast('Add the address of the service first, starting with http:// or https://'); return false; }
      AI.setBaseUrl(url);
      if (!v) v = AI.key();
    } else if (!v) { toast(`Paste your ${esc(p.name)} API key first`); return false; }
    const label = b.textContent; b.disabled = true; b.textContent = 'Checking…';
    try { const list = await AI.check(v); AI.setKey(v); toast(`${esc(p.name)} saved — ${list.length} model${list.length === 1 ? '' : 's'} available`); return true; }
    catch (e) {
      if (/didn’t accept/.test(e.message)) { toast(esc(e.message)); return false; }
      AI.setKey(v); toast(`Saved, but ${esc(p.name)} couldn’t be reached to check it: ` + esc(e.message)); return true;
    } finally { b.disabled = false; b.textContent = label; }
  }
  function bindAiSettings(root) {
    const $ = (q) => root.querySelector(q);
    $('#s-ai-prov').onchange = () => { AI.setProvider($('#s-ai-prov').value); render(); if (typeof askPaint === 'function') askPaint(); toast('AI writer will use ' + esc(AI.provider().name)); };
    $('#s-ai-save').onclick = async () => { const u = $('#s-ai-url'); if (await saveAiKey($('#s-ai-key').value, $('#s-ai-save'), u ? u.value : undefined)) render(); };
    const clr = $('#s-ai-clear'); if (clr) clr.onclick = () => { const n = AI.provider().name; AI.clear(); render(); toast(esc(n) + ' key removed'); };
    const sel = $('#s-ai-model'); if (sel) sel.onchange = () => { AI.setModel(sel.value); toast('AI writer will use ' + esc(AI.label(AI.model()))); };
    const test = $('#s-ai-test');
    if (test) test.onclick = async () => {
      const msg = $('#s-ai-msg'); msg.textContent = `Asking ${AI.provider().name}…`;
      const t0 = Date.now();
      try { const r = await AI.write([{ role: 'user', content: 'Reply with exactly: Ready to help.' }], { max: 20 }); msg.textContent = `✓ “${r}” in ${((Date.now() - t0) / 1000).toFixed(1)} s`; }
      catch (e) { msg.textContent = '✗ ' + e.message; }
    };
  }

  // ---------------------------------------------------------------- onboarding
  const obUi = { member: '', pick: null, choosing: false, editing: false, repick: false };
  const DEFAULT_STEPS = ['Read the plan on the Plan page', 'Meet the project manager', 'Join the next stand-up'];
  /** The guide is per role: people who share a role share the guide. */
  const guideFor = (m) => { const g = S.onboarding.roles[m.role]; return { intro: (g && g.intro) || '', steps: g && g.steps && g.steps.length ? g.steps : DEFAULT_STEPS }; };
  const progressOf = (mid) => S.onboarding.people[mid] || { done: {}, firstTask: null, finished: null };
  const progressFor = (mid) => (S.onboarding.people[mid] = S.onboarding.people[mid] || { done: {}, firstTask: null, finished: null });
  const leadWs = (mid) => S.workstreams.filter((w) => (w.leads || []).includes(mid));
  /** Tasks that fit someone's role: their own, or unassigned / whole-team tasks in a workstream they lead.
      Only not-started tasks of the current phase, earliest plan weeks first. With all=true: every open task. */
  function starterTasks(mid, all) {
    const lead = new Set(leadWs(mid).map((w) => w.id));
    const open = scoped().filter((t) => t.status === 'todo' && (all || t.owner === mid || ((!t.owner || t.owner === 'team') && lead.has(t.ws))));
    if (all || open.length < 3) return open;
    const wk = (t) => planWeek(t) || 99;
    const first = Math.min(...open.map(wk));
    const early = open.filter((t) => wk(t) <= first + 1);
    return early.length >= 2 ? early : open;
  }
  function obStatus(mid) {
    const g = guideFor(member(mid)), p = progressOf(mid);
    const ticked = g.steps.filter((_, i) => p.done[i]).length;
    const task = p.firstTask ? S.tasks.find((t) => t.id === p.firstTask) : null;
    return { ticked, total: g.steps.length, task, complete: ticked === g.steps.length && !!task };
  }
  function checkFinished(mid) {
    const p = progressFor(mid);
    if (obStatus(mid).complete && !p.finished) { p.finished = Date.now(); log(`✦ ${member(mid).name} is onboarded`); }
  }
  function assignFirst(mid, t, how) {
    commit(() => {
      const p = progressFor(mid);
      // Changing the first task: hand the previous one back if nobody has worked on it.
      const prev = p.firstTask && p.firstTask !== t.id && S.tasks.find((x) => x.id === p.firstTask);
      if (prev && prev.status === 'doing' && p.prev) { prev.owner = p.prev.owner; setStatus(prev, 'todo', 'swapped for another first task'); }
      p.prev = { owner: t.owner };
      t.owner = mid; if (t.status === 'todo') setStatus(t, 'doing');
      p.firstTask = t.id;
      log(`${how === 'random' ? '🎲' : '👉'} ${member(mid).name}’s first task: “${t.title}” (${how === 'random' ? 'picked at random' : 'chosen by the PM'})`);
      checkFinished(mid);
    }, { rerender: false });
    obUi.pick = null; obUi.choosing = false; obUi.repick = false;
    render();
    toast(`${esc(member(mid).name)} starts with “${esc(t.title)}”`);
  }
  function spinFor(mid, root) {
    const cands = starterTasks(mid); if (!cands.length) return;
    const reel = root.querySelector('#ob-reel');
    root.querySelectorAll('.ob-pick button').forEach((b) => (b.disabled = true));
    reel.classList.remove('landed'); reel.classList.add('spinning');
    const final = cands[Math.floor(Math.random() * cands.length)];
    const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const total = calm || cands.length < 2 ? 1 : 18;
    let i = 0, delay = 45;
    const tick = () => {
      const t = i >= total - 1 ? final : cands[Math.floor(Math.random() * cands.length)];
      reel.innerHTML = `<b>${esc(t.title)}</b><span>${esc(wsOf(t.ws).name)}</span>`;
      if (i++ < total - 1) { delay *= 1.14; setTimeout(tick, delay); }
      else { obUi.pick = final; obUi.repick = false; setTimeout(render, 300); }
    };
    tick();
  }
  views.onboard = (params) => {
    if (params.m && S.team.some((x) => x.id === params.m)) obUi.member = params.m;
    if (!S.team.some((x) => x.id === obUi.member)) obUi.member = (S.team.find((x) => x.id !== 'm_pm') || S.team[0]).id;
    const m = member(obUi.member), g = guideFor(m), p = progressOf(m.id), st = obStatus(m.id);
    const pm = S.team.find((x) => x.id === 'm_pm');
    const ws = leadWs(m.id);
    const links = [...new Set(ws.map((w) => w.repo).filter(Boolean))].map(repoOf).filter((r) => r && r.url);
    const cands = starterTasks(m.id);
    const showCurrent = st.task && !obUi.pick && !obUi.repick;
    const others = starterTasks(m.id, true).filter((t) => !cands.includes(t));
    const where = (t) => `${esc(wsOf(t.ws).name)}${t.section ? ' · ' + esc(t.section) : ''}${t.due ? ' · due ' + U.fmt(U.parse(t.due)) : planWeek(t) ? ' · week ' + planWeek(t) : ''}`;
    return `
    <div class="page-head"><div><h1>Onboarding</h1><p>A short welcome for each role on ${esc(S.settings.projectName)}. Pick who’s joining, go through their checklist together, then give them a first task.</p></div></div>
    <div class="card ob-about"><b>${esc(S.settings.projectName)}</b> — ${S.settings.summary ? esc(S.settings.summary) : '<span class="muted">add a one-line description of the project in <a href="#settings">Settings</a>.</span>'}</div>
    <div class="who ob-who" id="ob-who">${S.team.map((x) => { const s = obStatus(x.id); return `<button type="button" class="chip ${x.id === m.id ? 'on' : ''}" data-m="${x.id}">${avatar(x.id)}<span class="ob-name">${esc(x.name)}<small>${esc(x.role)}</small></span>${s.complete ? '<span class="ob-badge done" title="Onboarded">✓</span>' : s.ticked || s.task ? `<span class="ob-badge" title="Checklist progress">${s.ticked}/${s.total}</span>` : ''}</button>`; }).join('')}<a class="chip" href="#team">+ Add a person</a></div>
    <div class="grid-2">
      <div class="card ob-guide">
        <div class="row"><div><h2 style="margin:0">Welcome, ${esc(m.name)}</h2><div class="muted small">${esc(m.role)}</div></div><span class="spacer"></span>${st.complete ? '<span class="pill green">✓ Onboarded</span>' : ''}<button class="btn sm ghost" id="ob-edit">${obUi.editing ? 'Cancel' : '✎ Edit guide'}</button></div>
        ${obUi.editing ? `<div class="mt">
            <div class="field"><label for="ob-intro">The role in a sentence or two</label><textarea class="input" id="ob-intro" rows="3">${esc(g.intro)}</textarea></div>
            <div class="field"><label for="ob-steps">Do these first <span class="hint">one per line — keep it to 3–5</span></label><textarea class="input" id="ob-steps" rows="5">${esc(g.steps.join('\n'))}</textarea></div>
            <div class="row"><button class="btn primary sm" id="ob-save">Save for everyone with the role “${esc(m.role)}”</button><button class="btn sm ai" id="ob-ai" type="button">✨ Draft with AI</button></div></div>` : `
        ${g.intro ? `<p class="ob-intro">${esc(g.intro)}</p>` : '<p class="muted">No guide for this role yet. Use <b>Edit guide</b> to write two lines about it.</p>'}
        <ul class="ob-facts">
          ${ws.length ? `<li><span>Your area</span><div>${ws.map((w) => wsTag(w.id)).join(' ')}</div></li>` : ''}
          ${links.length ? `<li><span>Where the work lives</span><div>${links.map((r) => `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.name)} ↗</a>`).join(' · ')}</div></li>` : ''}
          ${S.settings.standup ? `<li><span>Stand-ups</span><div>${esc(S.settings.standup)}</div></li>` : ''}
          ${pm && pm.id !== m.id ? `<li><span>Questions?</span><div>Ask ${esc(pm.name)}${pm.role.toLowerCase().includes(pm.name.toLowerCase()) ? '' : ` (${esc(pm.role)})`}</div></li>` : ''}
          <li><span>Your tasks</span><div>${S.tasks.filter((t) => t.owner === m.id && inPhase(t) && t.status !== 'done').length} open · <a href="#board?owner=${m.id}">see them on the board</a></div></li>
        </ul>
        <h3 class="mt">Do these first <span class="count">${st.ticked}/${st.total}</span></h3>
        <div class="checks">${g.steps.map((s, i) => `<label class="check ${p.done[i] ? 'on' : ''}"><input type="checkbox" data-step="${i}" ${p.done[i] ? 'checked' : ''}><span class="n">${i + 1}</span><span>${esc(s)}</span></label>`).join('')}</div>`}
      </div>
      <div class="card ob-pick">
        <h2>First task</h2>
        ${showCurrent ? `<p class="muted">${esc(m.name)} is starting with:</p><div class="rows">${taskRow(st.task)}</div><div class="small muted" style="margin:4px 8px">${where(st.task)}</div><div class="row mt"><button class="btn sm ghost" id="ob-again">Choose a different one</button></div>` : `
        <p class="muted small">${cands.length ? `Picked from ${cands.length} not-started task${cands.length === 1 ? '' : 's'} that fit the role${cands.some((t) => planWeek(t)) ? ', from the earliest weeks' : ''}.` : 'No not-started tasks fit this role yet — choose from all open tasks instead.'}${st.ticked < st.total ? ' Tip: go through the checklist first.' : ''}</p>
        <div class="reel ${obUi.pick ? 'landed' : ''}" id="ob-reel">${obUi.pick ? `<b>${esc(obUi.pick.title)}</b><span>${where(obUi.pick)}</span>` : '<span class="muted">🎲 Ready when you are</span>'}</div>
        <div class="row mt">
          ${obUi.pick ? '<button class="btn primary" id="ob-assign">✓ Assign &amp; start</button><button class="btn" id="ob-spin">🎲 Spin again</button>' : `<button class="btn primary" id="ob-spin" ${cands.length ? '' : 'disabled'}>🎲 Pick at random</button>`}
          <button class="btn ghost" id="ob-choose">${obUi.choosing ? 'Close list' : 'I’ll choose'}</button>
          ${st.task ? '<span class="spacer"></span><button class="btn sm ghost" id="ob-keep">Keep the current one</button>' : ''}
        </div>
        ${obUi.choosing ? `<div class="field mt"><label for="ob-list">Choose ${esc(m.name)}’s first task</label><select class="input" id="ob-list">
          ${cands.length ? `<optgroup label="Fits the role">${cands.map((t) => `<option value="${t.id}">${esc(t.title)}</option>`).join('')}</optgroup>` : ''}
          ${others.length ? `<optgroup label="Other open tasks">${others.map((t) => `<option value="${t.id}">${esc(t.title)}</option>`).join('')}</optgroup>` : ''}</select>
          <div class="row mt"><button class="btn primary sm" id="ob-choose-go">Assign &amp; start</button></div></div>` : ''}`}
      </div>
    </div>`;
  };
  views.onboard.mount = (root) => {
    const mid = obUi.member, m = member(mid);
    const $ = (s) => root.querySelector(s);
    root.querySelectorAll('#ob-who [data-m]').forEach((b) => (b.onclick = () => { Object.assign(obUi, { member: b.dataset.m, pick: null, choosing: false, editing: false, repick: false }); history.replaceState(null, '', '#onboard'); render(); }));
    $('#ob-edit').onclick = () => { obUi.editing = !obUi.editing; render(); };
    const sv = $('#ob-save');
    if (sv) sv.onclick = () => {
      const intro = $('#ob-intro').value.trim();
      const steps = $('#ob-steps').value.split('\n').map((x) => x.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, '').trim()).filter(Boolean);
      obUi.editing = false;
      commit(() => { S.onboarding.roles[m.role] = { intro, steps }; log(`✦ Onboarding guide updated for “${m.role}”`); });
      toast('Guide saved');
    };
    const obAi = $('#ob-ai');
    if (obAi) obAi.onclick = async () => {
      const intro = $('#ob-intro'), steps = $('#ob-steps'), before = [intro.value, steps.value];
      const ws = leadWs(mid), first = starterTasks(mid).slice(0, 6).map((t) => t.title);
      const prompt = `${aiAbout()}\nRole: ${m.role}\n${ws.length ? 'This role leads: ' + ws.map((w) => w.name + (w.desc ? ' (' + w.desc + ')' : '')).join('; ') + '\n' : ''}${first.length ? 'Their first tasks include: ' + first.join('; ') + '\n' : ''}${S.settings.standup ? 'Stand-ups: ' + S.settings.standup + '\n' : ''}\nWrite a very short onboarding guide for someone joining this project in this role. Reply in exactly this format:\nINTRO: one or two sentences, speaking to them as "You", about what this role does on this project\nSTEPS:\n- first thing to do in their first days\n- second thing\n- third thing\n- fourth thing\nEach step is a short instruction of at most 12 words.`;
      const text = await aiRun(obAi, prompt, { max: 220, onToken: (t) => { intro.value = t; } });
      if (!text) { [intro.value, steps.value] = before; return; }
      const sec = aiSections(text, ['INTRO', 'STEPS']);
      let i = sec.INTRO.join(' ').replace(/\s+/g, ' ').trim(), st = aiBullets(sec.STEPS.join('\n'));
      if (!st.length) st = aiList(text.split('\n').filter((l) => BULLET.test(l)).join('\n'));
      if (!i) i = text.split('\n').filter((l) => l.trim() && !BULLET.test(l) && !/^\s*steps/i.test(l)).join(' ').trim();
      intro.value = i || before[0];
      steps.value = st.length ? st.slice(0, 6).join('\n') : before[1];
      toast('Draft ready: edit it, then save');
    };
    root.querySelectorAll('[data-step]').forEach((cb) => (cb.onchange = () => commit(() => { progressFor(mid).done[cb.dataset.step] = cb.checked; checkFinished(mid); })));
    const spin = $('#ob-spin'); if (spin) spin.onclick = () => spinFor(mid, root);
    const asg = $('#ob-assign'); if (asg) asg.onclick = () => assignFirst(mid, obUi.pick, 'random');
    const ch = $('#ob-choose'); if (ch) ch.onclick = () => { obUi.choosing = !obUi.choosing; render(); };
    const chGo = $('#ob-choose-go'); if (chGo) chGo.onclick = () => { const t = S.tasks.find((x) => x.id === $('#ob-list').value); if (t) assignFirst(mid, t, 'pm'); };
    const again = $('#ob-again'); if (again) again.onclick = () => { obUi.repick = true; render(); };
    const keep = $('#ob-keep'); if (keep) keep.onclick = () => { Object.assign(obUi, { pick: null, choosing: false, repick: false }); render(); };
    bindRows(root);
  };

  // ---------------------------------------------------------------- quick guide (the "i" button)
  /** A short manual: what each role does, in order. Built from the project itself; a team plan
      document can be added so the AI writer (or any AI, via the copy-ready prompt) writes the steps from it. */
  const guideUi = { member: '', paste: false };
  const DOC_MAX = 60000;
  const G = () => (S.guide = S.guide || { doc: null, roles: {} });
  const runsProject = (m) => m.id === 'm_pm' || /manager|coordinator|\bpm\b|scrum|owner/i.test(m.role || '');
  const nextTasks = (mid, n) => scoped().filter((t) => t.owner === mid && t.status !== 'done').sort((a, b) => dueKey(a).localeCompare(dueKey(b))).slice(0, n);
  const routineFor = (m) => (runsProject(m) ? [
    ['Check <b>Home</b> first: clear what is under “Needs your attention”', 'home'],
    ['Run the stand-up and log each person’s update in <b>Check-ins</b>', 'checkins'],
    ['Record answers and decisions as they are made in <b>Decisions</b>', 'decisions'],
    ['Keep the <b>Risks</b> log current: new risks, mitigations, closed ones', 'risks'],
    ['Send the weekly status from <b>Reports</b>', 'reports']
  ] : [
    ['Open the <b>Task board</b> filtered to you and take the earliest task', 'board?owner=' + m.id],
    ['Read the task’s notes, then move it to In progress when you start', 'board?owner=' + m.id],
    ['Stuck? Mark it Blocked and write why in the notes', 'board?owner=' + m.id],
    ['Tick ✓ as soon as it is finished', 'board?owner=' + m.id],
    ['Give your stand-up update in <b>Check-ins</b>: finished, next, blockers', 'checkins']
  ]);
  /** The prompt, for one person or (m = null) every role. forAi: sent by the ✨ button, so no "paste here" placeholder. */
  function guidePrompt(m, { docChars = DOC_MAX, forAi = false } = {}) {
    const doc = G().doc;
    const person = (x) => {
      const ws = leadWs(x.id), ts = nextTasks(x.id, 10);
      return `Role: ${x.role || x.name}${x.name && x.name !== x.role ? ` (${x.name})` : ''}\n${ws.length ? 'Leads: ' + ws.map((w) => w.name).join(', ') + '\n' : ''}${ts.length ? 'Open tasks, earliest first:\n' + ts.map((t) => `- ${t.title} (${whenOf(t)})`).join('\n') + '\n' : ''}`;
    };
    const plan = doc ? `Team plan document:\n"""\n${doc.text.slice(0, docChars)}\n"""\n\n` : forAi ? '' : 'Team plan document:\n"""\n[paste the team plan here]\n"""\n\n';
    return `${aiAbout()}\n${S.settings.standup ? 'Stand-ups: ' + S.settings.standup + '\n' : ''}\n${m ? person(m) : S.team.map(person).join('\n')}\n${plan}Using ${plan ? 'the team plan' : 'the tasks'} above, write a short instruction manual for ${m ? 'this role' : 'each role, one section per role'}. Give 5 to 8 numbered steps in the order to do them. Each step starts with a verb, is at most 15 words, and names the tool, page or deliverable involved. End ${m ? '' : 'each section '}with one line starting "Done when:". Plain language, no introduction.`;
  }
  /** Text of a .docx: unzip word/document.xml and keep the paragraphs. */
  async function docxText(buf) {
    const v = new DataView(buf), u8 = new Uint8Array(buf), dec = new TextDecoder();
    let e = buf.byteLength - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0 || typeof DecompressionStream === 'undefined') throw new Error('Could not open that Word file: paste the text instead.');
    let p = v.getUint32(e + 16, true);
    for (let i = v.getUint16(e + 10, true); i > 0 && v.getUint32(p, true) === 0x02014b50; i--) {
      const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), off = v.getUint32(p + 42, true);
      if (dec.decode(u8.subarray(p + 46, p + 46 + nl)) === 'word/document.xml') {
        const start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true);
        const raw = u8.subarray(start, start + size);
        const xml = method === 0 ? dec.decode(raw) : await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
        const ent = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
        return xml.replace(/<w:tab\b[^>]*\/>/g, '\t').replace(/<w:br\b[^>]*\/>/g, '\n').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '')
          .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&(amp|lt|gt|quot|apos);/g, (_, k) => ent[k]);
      }
      p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    throw new Error('No text found in that Word file.');
  }
  async function readPlanFile(file) {
    const name = file.name.toLowerCase();
    if (/\.docx$/.test(name)) return docxText(await file.arrayBuffer());
    if (/\.(pdf|doc|pptx?|xlsx?|odt|rtf|pages)$/.test(name)) throw new Error('That file type can’t be read here. Save it as .docx, .txt or .md, or paste the text.');
    return file.text();
  }
  function setPlanDoc(name, text) {
    text = String(text || '').replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    if (!text) { toast('That document has no text in it'); return false; }
    const cut = text.length > DOC_MAX;
    commit(() => { G().doc = { name, text: text.slice(0, DOC_MAX), added: Date.now() }; log(`📄 Team plan added to the quick guide: ${name}`); }, { rerender: false });
    toast(cut ? `Plan added: only the first ${DOC_MAX.toLocaleString()} characters are kept` : 'Team plan added');
    return true;
  }
  function openGuide(mid) {
    if (mid) guideUi.member = mid;
    if (!S.team.some((x) => x.id === guideUi.member)) guideUi.member = S.team.length ? S.team[0].id : '';
    const m = member(guideUi.member), g = guideFor(m), doc = G().doc, mine = G().roles[m.role] || [], next = nextTasks(m.id, 5);
    const link = ([html, href], i) => `<a class="g-step" href="#${href}" data-close><span class="n">${i + 1}</span><span class="tx">${html}</span><span class="go">→</span></a>`;
    const plain = (s, i) => `<div class="g-step"><span class="n">${i + 1}</span><span class="tx">${esc(s)}</span></div>`;
    openDrawer('Quick guide', `
      <p class="muted g-lead">Pick a role to see what to do, in order. Steps with an arrow open the page where they happen.</p>
      <div class="who" id="g-who">${S.team.map((x) => `<button type="button" class="chip ${x.id === m.id ? 'on' : ''}" data-m="${x.id}">${avatar(x.id)}<span class="ob-name">${esc(x.name)}${x.role && x.role !== x.name ? `<small>${esc(x.role)}</small>` : ''}</span></button>`).join('')}</div>
      ${mine.length ? `<h3 class="g-h">From the team plan <span class="count">written by AI — check it</span><span class="spacer"></span><button class="btn sm ghost" id="g-clear">Remove</button></h3><div class="g-steps">${mine.map(plain).join('')}</div>` : ''}
      <h3 class="g-h">1 · First days <span class="spacer"></span><a class="small" href="#onboard?m=${m.id}" data-close>Onboarding checklist →</a></h3>
      <div class="g-steps">${g.steps.map(plain).join('')}</div>
      <h3 class="g-h">2 · Every week</h3>
      <div class="g-steps">${routineFor(m).map(link).join('')}</div>
      <h3 class="g-h">3 · Up next for ${esc(m.name)}</h3>
      ${next.length ? `<div class="rows g-rows">${next.map(taskRow).join('')}</div>` : '<div class="empty">No open tasks for this role in the current phase.</div>'}
      <div class="g-box">
        <h3>📄 Team plan document</h3>
        ${doc ? `<p class="small"><b>${esc(doc.name)}</b> <span class="muted">· ${doc.text.length.toLocaleString()} characters · added ${U.ago(doc.added)}</span></p>` : '<p class="small muted">Add your team plan and the steps for each role can be written from it. It stays in this browser with the project.</p>'}
        <div class="row"><label class="btn sm">⬆ ${doc ? 'Replace' : 'Upload'} (.docx, .txt, .md)<input type="file" id="g-file" accept=".docx,.txt,.md,.markdown,text/plain" hidden></label><button class="btn sm ghost" id="g-paste">${guideUi.paste ? 'Cancel' : 'Paste text'}</button>${doc ? '<button class="btn sm ghost danger" id="g-undoc">Remove</button>' : ''}</div>
        ${guideUi.paste ? '<textarea class="input mt" id="g-text" rows="6" placeholder="Paste the team plan here"></textarea><div class="row mt"><button class="btn sm primary" id="g-text-save">Save plan</button></div>' : ''}
        <div class="row mt"><button class="btn sm ai" id="g-ai" type="button">✨ Write ${esc(m.role || m.name)} steps ${doc ? 'from the plan' : 'with AI'}</button></div>
      </div>
      <div class="g-box ai">
        <h3>✨ Prompt ready to paste</h3>
        <p class="small muted">Works in any AI chat. ${doc ? 'Your team plan is included.' : 'Upload the plan above, or paste it where the prompt says.'}</p>
        <textarea class="input g-prompt" id="g-prompt" rows="7" readonly aria-label="Prompt">${esc(guidePrompt(m, { docChars: 1200 }))}${doc && doc.text.length > 1200 ? '\n… (the copied prompt has the whole plan)' : ''}</textarea>
        <div class="row mt"><button class="btn sm primary" id="g-copy">Copy for ${esc(m.role || m.name)}</button><button class="btn sm" id="g-copy-all">Copy for all roles</button><button class="btn sm ai" id="g-ask">Ask AI here</button></div>
      </div>`, (root) => {
      const $ = (s) => root.querySelector(s);
      root.querySelectorAll('#g-who [data-m]').forEach((b) => (b.onclick = () => openGuide(b.dataset.m)));
      bindRows(root);
      $('#g-file').onchange = async (e) => {
        const f = e.target.files[0]; if (!f) return;
        try { if (setPlanDoc(f.name, await readPlanFile(f))) { guideUi.paste = false; openGuide(); } } catch (err) { toast(esc(err.message)); }
      };
      $('#g-paste').onclick = () => { guideUi.paste = !guideUi.paste; openGuide(); if (guideUi.paste) { const t = document.getElementById('g-text'); t.scrollIntoView({ block: 'center' }); t.focus(); } };
      const ts = $('#g-text-save'); if (ts) ts.onclick = () => { if (setPlanDoc('Pasted team plan', $('#g-text').value)) { guideUi.paste = false; openGuide(); } };
      const un = $('#g-undoc'); if (un) un.onclick = () => { if (confirm('Remove the team plan document from this project?')) { commit(() => { G().doc = null; }, { rerender: false }); openGuide(); } };
      const cl = $('#g-clear'); if (cl) cl.onclick = () => { commit(() => { delete G().roles[m.role]; }, { rerender: false }); openGuide(); };
      $('#g-ai').onclick = async () => {
        const text = await aiRun($('#g-ai'), guidePrompt(m, { docChars: 9000, forAi: true }) + '\nReply with only the numbered steps.', { max: 340 });
        if (!text) return;
        const steps = aiBullets(text).filter((l) => !/^done when/i.test(l)).slice(0, 8);
        if (!steps.length) { toast('The AI did not return any steps: try again'); return; }
        commit(() => { G().roles[m.role] = steps; log(`✨ Quick guide steps written for “${m.role || m.name}”`); }, { rerender: false });
        openGuide(); toast('Steps written: read them through before sharing');
      };
      const copied = async (text, what) => toast((await copy(text)) ? `Prompt for ${what} copied: paste it into any AI chat` : 'Could not copy: select the text in the box instead');
      $('#g-copy').onclick = () => copied(guidePrompt(m), esc(m.role || m.name));
      $('#g-copy-all').onclick = () => copied(guidePrompt(null), 'all roles');
      $('#g-ask').onclick = () => { closeDrawer(); askOpen(`Write a short instruction manual for the ${m.role || m.name} role${m.name && m.name !== m.role ? ` (${m.name})` : ''}: 5 to 8 numbered steps in the order to do them, each starting with a verb and at most 15 words, based on their open tasks, the risks and the open questions in this project. End with one line starting "Done when:".`); };
    });
  }

  // ---------------------------------------------------------------- settings
  views.settings = () => {
    const st = Embed.state();
    const repoSelect = (sel, attrs) => `<select class="input" ${attrs}><option value="">None</option>${S.repos.map((r) => `<option value="${r.id}" ${r.id === sel ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select>`;
    return `
    <div class="page-head"><div><h1>Settings</h1><p>Project dates, repositories, GitHub, smart suggestions and your data.</p></div></div>
    <div class="grid-2 settings-grid">
      <div class="grid" style="align-content:start">
        <div class="card"><h2>Project</h2>
          <div class="field"><label for="s-name">Project name</label><input class="input" id="s-name" value="${esc(S.settings.projectName)}"></div>
          <div class="field"><label for="s-summary">What is this project? <span class="hint">one or two lines, shown on the Onboarding page</span></label><textarea class="input" id="s-summary" rows="2">${esc(S.settings.summary || '')}</textarea></div>
          <div class="two"><div class="field"><label for="s-start">Start date <span class="hint">${started() ? 'everything is dated from this' : 'not set — the plan shows weeks'}</span></label><input type="date" class="input" id="s-start" value="${esc(S.settings.startDate)}"></div>
          <div class="field"><label for="s-launch">Target launch date <span class="hint">${S.settings.launchAuto ? `end of week ${launchWeek()}` : 'set by you — moves with the start date'}</span></label><input type="date" class="input" id="s-launch" value="${esc(S.settings.launchDate)}" ${started() ? '' : 'disabled title="Set the start date first"'}></div></div>
          <p class="small muted" style="margin:-4px 0 10px">Change the start date and every task date and the launch date move with it. Dates you set by hand on a task move by the same number of days.</p>
          <div class="row" style="margin:0 0 14px">${started() ? '<button class="btn sm ghost" id="s-unstart">Clear the start date</button>' : ''}${S.tasks.some((t) => t.dueManual && t.week) || !S.settings.launchAuto ? '<button class="btn sm ghost" id="s-replan">Put hand-set dates back on the plan</button>' : ''}</div>
          <div class="two"><div class="field"><label for="s-phase">Current phase</label><select class="input" id="s-phase">${S.phases.map((p) => `<option value="${p.id}" ${p.id === S.settings.currentPhase ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
          <div class="field"><label for="s-day">Weekly report every</label><select class="input" id="s-day">${DAYS.map((d, i) => `<option value="${i}" ${+S.settings.reportDay === i ? 'selected' : ''}>${d}</option>`).join('')}</select></div></div>
          <div class="field"><label for="s-standup">Stand-up schedule</label><input class="input" id="s-standup" value="${esc(S.settings.standup || '')}"></div>
        </div>
        <div class="card"><h2>Repositories &amp; links</h2>
          <p class="small muted" style="margin-top:-6px">Plug tasks into code and designs. Each workstream has a default; any task can override it.</p>
          <div class="list">${S.repos.map((r) => `<div class="repo-row" data-rid="${r.id}">
            <select class="input" data-f="kind" aria-label="Kind">${[['github', 'GitHub'], ['figma', 'Figma'], ['other', 'Other']].map(([k, n]) => `<option value="${k}" ${r.kind === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
            <input class="input" data-f="name" value="${esc(r.name)}" placeholder="Name" aria-label="Name">
            <input class="input" data-f="url" value="${esc(r.url)}" placeholder="${r.kind === 'github' ? 'https://github.com/owner/repo' : 'https://…'}" aria-label="Link">
            ${r.url ? `<a class="icon-btn" href="${esc(r.url)}" target="_blank" rel="noopener" title="Open">↗</a>` : '<span class="icon-btn" style="visibility:hidden">↗</span>'}<button class="icon-btn" data-rdel="${r.id}" title="Remove">✕</button>
            ${r.note ? `<div class="small muted repo-note">${esc(r.note)}</div>` : ''}</div>`).join('')}</div>
          <button class="btn sm mt" id="s-repo-add">+ Add a repository or link</button>
          <h3 class="mt">Default repository for each workstream</h3>
          <div class="list mt">${S.workstreams.map((w) => `<div class="row"><span style="flex:1">${wsTag(w.id)}</span>${repoSelect(w.repo, `data-wsrepo="${w.id}" style="flex:1.2" aria-label="Repository for ${esc(w.name)}"`)}</div>`).join('')}</div>
          <div class="field mt"><label for="s-reprepo">Save reports to</label>${repoSelect(S.settings.reportRepo, 'id="s-reprepo"')}</div>
          <p class="notice info">Reports and issues in a <b>public</b> repository can be read by anyone. Use a private repository for anything sensitive.</p>
        </div>
      </div>
      <div class="grid" style="align-content:start">
        <div class="card"><h2>GitHub</h2>
          <p class="muted">Linked issues and pull requests show their status on tasks. <b>Sync</b> marks a task done when its issue closes or its PR merges. Public repositories work without a token.</p>
          <label class="row"><input type="checkbox" id="s-autodone" ${S.settings.autoDoneFromGitHub ? 'checked' : ''}> Mark tasks done when their issue closes or PR merges</label>
          <div class="field mt"><label for="s-token">Personal access token <span class="hint">optional — for private repos and one-click issue creation</span></label>
            <div class="row"><input class="input" type="password" id="s-token" placeholder="${GH.token() ? 'A token is saved — paste a new one to replace it' : 'github_pat_…'}" autocomplete="off" style="flex:1"><button class="btn sm" id="s-token-save">Save</button>${GH.token() ? '<button class="btn sm ghost" id="s-token-clear">Remove</button>' : ''}</div>
            <span class="small muted">Use a <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">fine-grained token</a> limited to this project’s repositories, with <i>Issues: read and write</i> and <i>Pull requests: read</i> (and <i>Contents: read and write</i> for team sharing). It’s stored only in this browser and never included in backups.</span></div>
          <div class="row"><button class="btn sm" id="s-sync">⟳ Sync now</button><button class="btn sm" id="s-import">⇩ Import issues</button><span class="small muted">Last sync: ${S.settings.lastSync ? U.ago(S.settings.lastSync) : 'never'}</span></div>
        </div>
        ${shareCard()}
        <div class="card"><h2>Smart suggestions</h2>
          <p class="muted">Autocomplete uses <b>sentence embeddings</b> (${esc(Embed.MODEL)}) to suggest phrases that <i>mean</i> the same as what you type. The same model files new tasks into the right workstream and feature area, spots duplicates, matches check-in lines and GitHub issues to tasks, powers <kbd>Ctrl K</kbd> search, and groups recurring blockers in reports.</p>
          <p class="muted small">The model (~23 MB) downloads once and runs entirely in your browser. What you type is never sent anywhere.</p>
          <div class="row"><span class="pill ${st.status === 'ready' ? 'green' : st.status === 'error' ? 'red' : st.status === 'loading' ? 'amber' : 'grey'}">${st.status === 'ready' ? '● Ready' : st.status === 'loading' ? '● Loading ' + Math.round(st.progress * 100) + '%' : st.status === 'error' ? '● Could not load' : '● Off'}</span>
            <span class="small muted">${Embed.cacheSize()} phrases cached${st.mode ? ' · ' + (st.mode === 'worker' ? 'background worker' : 'main thread') : ''}</span></div>
          ${st.error ? `<p class="notice">${esc(st.error)} — suggestions fall back to word matching. Check your internet connection and reload.</p>` : ''}
          <label class="row mt"><input type="checkbox" id="s-smart" ${S.settings.smart ? 'checked' : ''}> Use smart suggestions</label>
          <button class="btn sm mt" id="s-clear-cache">Clear embedding cache</button>
        </div>
        ${aiSettingsCard()}
        <div class="card" id="s-columns"><h2>Board columns</h2>
          <p class="small muted clist-note">Rename, reorder or add columns. Each one counts as to do, in progress, blocked or done, so progress and reports stay right.</p>
          <div class="list">${COLS().map((c, i) => { const only = COLS().filter((x) => x.kind === c.kind).length < 2; return `<div class="row" data-colid="${c.id}"><input class="input" data-f="name" value="${esc(c.name)}" style="flex:1.4" aria-label="Column name"><select class="input" data-f="kind" style="flex:1.2" aria-label="Counts as" ${only ? 'disabled title="The only column of its kind"' : ''}>${STATUSES.map(([k, n]) => `<option value="${k}" ${k === c.kind ? 'selected' : ''}>Counts as ${n.toLowerCase()}</option>`).join('')}</select><button class="icon-btn" data-colmove="-1" title="Move left" ${i ? '' : 'disabled'}>←</button><button class="icon-btn" data-colmove="1" title="Move right" ${i < COLS().length - 1 ? '' : 'disabled'}>→</button><button class="icon-btn" data-coldel title="${only ? 'The board needs one column of this kind' : 'Remove this column'}" ${only ? 'disabled' : ''}>✕</button></div>`; }).join('')}</div>
          <button class="btn sm mt" id="s-col-add">+ Add a column</button>
        </div>
        <div class="card" id="s-fields"><h2>Task fields</h2>
          <p class="small muted clist-note">Extra details to keep on every task, such as an estimate, a reviewer or a link. They appear in the task form and on board cards.</p>
          ${FIELDS().length ? `<div class="list">${FIELDS().map((f) => `<div class="row" data-fid="${f.id}"><input class="input" data-f="name" value="${esc(f.name)}" style="flex:1.2" aria-label="Field name"><select class="input" data-f="type" style="flex:1" aria-label="Type">${FIELD_TYPES.map(([k, n]) => `<option value="${k}" ${k === f.type ? 'selected' : ''}>${n}</option>`).join('')}</select>${f.type === 'select' ? `<input class="input" data-f="options" value="${esc((f.options || []).join(', '))}" style="flex:1.6" placeholder="Choices, separated by commas" aria-label="Choices">` : ''}<button class="icon-btn" data-fdel title="Remove this field">✕</button></div>`).join('')}</div>` : ''}
          <button class="btn sm ${FIELDS().length ? 'mt' : ''}" id="s-field-add">+ Add a field</button>
        </div>
        <div class="card"><h2>Phases</h2>
          <p class="small muted clist-note">The stages of the project. Tasks belong to one phase; the current phase is chosen under Project.</p>
          <div class="list">${S.phases.map((p) => `<div class="row" data-phid="${p.id}"><input class="input" data-f="name" value="${esc(p.name)}" style="flex:1" aria-label="Phase name"><input class="input" data-f="when" value="${esc(p.when || '')}" style="flex:1.6" placeholder="When, e.g. in production within 2 months" aria-label="When"><button class="icon-btn" data-phdel="${p.id}" title="${p.id === S.settings.currentPhase ? 'This is the current phase' : 'Remove this phase'}" ${p.id === S.settings.currentPhase || S.phases.length < 2 ? 'disabled' : ''}>✕</button></div>`).join('')}</div>
          <button class="btn sm mt" id="s-ph-add">+ Add a phase</button>
        </div>
        <div class="card"><h2>Workstreams</h2>
          <div class="list">${S.workstreams.map((w) => `<div class="row" data-wsid="${w.id}"><input type="color" value="${w.color}" data-f="color" style="width:34px;height:34px;border:0;background:none;padding:0" aria-label="Colour"><input class="input" data-f="name" value="${esc(w.name)}" style="flex:1" aria-label="Name"><input class="input" data-f="desc" value="${esc(w.desc)}" style="flex:2" title="Key deliverables" placeholder="Key deliverables" aria-label="Key deliverables"><button class="icon-btn" data-wsdel="${w.id}" title="Remove this workstream" ${S.workstreams.length < 2 ? 'disabled' : ''}>✕</button></div>`).join('')}</div>
          <button class="btn sm mt" id="s-ws-add">+ Add a workstream</button>
        </div>
        <div class="card"><h2>Projects <span class="count">${IDX.list.length}</span></h2>
          <div class="list">${IDX.list.map((p) => `<div class="row proj-row ${p.id === IDX.current ? 'on' : ''}"><b style="flex:1">${esc(p.name)}</b>${p.id === IDX.current ? '<span class="pill green">Open now</span>' : `<button class="btn sm" data-proj-open="${p.id}">Open</button>`}${IDX.list.length > 1 ? `<button class="icon-btn" data-proj-del="${p.id}" title="Delete project">🗑</button>` : ''}</div>`).join('')}</div>
          <button class="btn sm mt" id="s-proj-new">+ New project</button>
        </div>
        <div class="card"><h2>Your data</h2>
          <p class="muted">Everything is saved in this browser, separately for each project. Turn on <b>Team sharing</b> to keep a project in step with everyone else; otherwise export a backup regularly, or to move to another computer.</p>
          <div class="row"><button class="btn" id="s-export">⬇ Export this project (.json)</button><label class="btn">⬆ Import into this project<input type="file" id="s-import-file" accept=".json,application/json" hidden></label></div>
          <div class="row mt"><button class="btn ghost danger" id="s-reset">${S.template === 'minzo' ? 'Reset to the Minzo plan' : 'Reset this project'}</button></div>
        </div>
      </div>
    </div>`;
  };
  views.settings.mount = (root) => {
    // Simple view: Settings is a list of headings; each opens on its own and stays open.
    root.querySelectorAll('.card').forEach((c) => { const h = c.querySelector(':scope > h2'); if (h && !c.dataset.fold) c.dataset.fold = 'settings.' + (c.id || h.childNodes[0].textContent.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')); });
    const bind = (sel, key, fn = (v) => v, rer = false) => (root.querySelector(sel).onchange = (e) => { commit(() => (S.settings[key] = fn(e.target.value)), { rerender: rer }); renderChrome(); toast('Saved'); });
    bind('#s-name', 'projectName', (v) => v.trim() || 'My project');
    bind('#s-summary', 'summary', (v) => v.trim());
    root.querySelectorAll('[data-proj-open]').forEach((b) => (b.onclick = () => switchProject(b.dataset.projOpen)));
    root.querySelectorAll('[data-proj-del]').forEach((b) => (b.onclick = () => deleteProject(b.dataset.projDel)));
    root.querySelector('#s-proj-new').onclick = openNewProject;
    bind('#s-day', 'reportDay', Number); bind('#s-standup', 'standup', (v) => v.trim());
    bind('#s-reprepo', 'reportRepo');
    root.querySelector('#s-phase').onchange = (e) => { commit(() => (S.settings.currentPhase = e.target.value)); boardFilter.phase = planUi.phase = null; planUi.open = null; toast('Saved'); };
    root.querySelector('#s-start').onchange = (e) => {
      const v = e.target.value;
      if (!v) { if (confirm('Clear the start date? Tasks go back to showing their plan week instead of a date.')) { commit(() => setStart('')); toast('Start date cleared'); } else e.target.value = S.settings.startDate; return; }
      let n = 0; commit(() => { n = setStart(v); }); startToast(n);
    };
    root.querySelector('#s-launch').onchange = (e) => {
      const v = e.target.value;
      commit(() => { if (v) { S.settings.launchDate = v; S.settings.launchAuto = false; } else { S.settings.launchAuto = true; S.settings.launchDate = planDue(launchWeek(), S.settings.startDate); } });
      toast(v ? 'Launch date saved — it now moves with the start date' : 'Launch date back on the plan');
    };
    const un = root.querySelector('#s-unstart'); if (un) un.onclick = () => { if (confirm('Clear the start date? Tasks go back to showing their plan week instead of a date.')) { commit(() => setStart('')); toast('Start date cleared'); } };
    const rp = root.querySelector('#s-replan'); if (rp) rp.onclick = () => {
      const n = S.tasks.filter((t) => t.dueManual && t.week).length;
      if (!confirm(`Put ${n} hand-set task date${n === 1 ? '' : 's'}${S.settings.launchAuto ? '' : ' and the launch date'} back on the plan?`)) return;
      commit(() => { S.tasks.forEach((t) => { if (t.dueManual && t.week) { t.dueManual = false; t.due = planDue(t.week, S.settings.startDate); } }); S.settings.launchAuto = true; if (started()) S.settings.launchDate = planDue(launchWeek(), S.settings.startDate); log('🗓 Hand-set dates put back on the plan'); });
      toast('Dates are back on the plan');
    };
    root.querySelectorAll('[data-rid] [data-f]').forEach((inp) => (inp.onchange = () => {
      const r = S.repos.find((x) => x.id === inp.closest('[data-rid]').dataset.rid);
      const v = inp.value.trim();
      if (inp.dataset.f === 'url' && v && r.kind === 'github' && !GH.repoPath(v)) { toast('That doesn’t look like a GitHub repository link (https://github.com/owner/repo)'); return; }
      if (inp.dataset.f === 'url' && v && !/^https?:\/\//i.test(v) && r.kind !== 'github') { toast('Links need to start with https://'); return; }
      commit(() => (r[inp.dataset.f] = v), { rerender: inp.dataset.f !== 'name' }); toast('Saved');
    }));
    root.querySelectorAll('[data-rdel]').forEach((b) => (b.onclick = () => { if (confirm('Remove this repository? Tasks keep their issue links.')) commit(() => { S.repos = S.repos.filter((r) => r.id !== b.dataset.rdel); S.workstreams.forEach((w) => { if (w.repo === b.dataset.rdel) w.repo = ''; }); }); }));
    root.querySelector('#s-repo-add').onclick = () => commit(() => S.repos.push({ id: 'r_' + uid(), name: 'New repository', url: '', kind: 'github', note: '' }));
    root.querySelectorAll('[data-wsrepo]').forEach((sel) => (sel.onchange = () => { commit(() => (wsOf(sel.dataset.wsrepo).repo = sel.value), { rerender: false }); toast('Saved'); }));
    root.querySelector('#s-autodone').onchange = (e) => commit(() => (S.settings.autoDoneFromGitHub = e.target.checked), { rerender: false });
    root.querySelector('#s-token-save').onclick = async () => {
      const v = root.querySelector('#s-token').value.trim();
      if (!v) return;
      GH.setToken(v);
      try { const u = await GH.call('/user'); toast(`Token saved — connected as ${esc(u.login)}`); } catch (e) { toast('Token saved, but GitHub said: ' + esc(e.message)); }
      render();
    };
    const tc = root.querySelector('#s-token-clear'); if (tc) tc.onclick = () => { GH.setToken(''); render(); toast('Token removed'); };
    root.querySelector('#s-sync').onclick = () => syncGitHub();
    root.querySelector('#s-import').onclick = openImport;
    root.querySelectorAll('[data-wsid] [data-f]').forEach((inp) => (inp.onchange = () => {
      const w = S.workstreams.find((x) => x.id === inp.closest('[data-wsid]').dataset.wsid);
      if (!inp.value.trim()) return;
      commit(() => (w[inp.dataset.f] = inp.value.trim()), { rerender: false }); toast('Saved');
    }));
    const focusLast = (sel) => setTimeout(() => { const all = document.querySelectorAll(sel); const n = all[all.length - 1]; if (n) { n.focus(); n.select(); } }, 0);
    root.querySelector('#s-ws-add').onclick = () => {
      commit(() => { S.workstreams.push({ id: 'ws_' + uid(), name: 'New workstream', color: AV_COLORS[S.workstreams.length % AV_COLORS.length], leads: [], repo: '', desc: '' }); log('＋ Workstream added'); });
      focusLast('[data-wsid] [data-f=name]');
    };
    root.querySelectorAll('[data-wsdel]').forEach((b) => (b.onclick = () => {
      const w = S.workstreams.find((x) => x.id === b.dataset.wsdel), n = S.tasks.filter((t) => t.ws === w.id).length, r = S.risks.filter((x) => x.ws === w.id).length;
      if (!confirm(`Remove the workstream “${w.name}”?${n || r ? ` Its ${n} task${n === 1 ? '' : 's'} and ${r} risk${r === 1 ? '' : 's'} are kept, with no workstream.` : ''}`)) return;
      commit(() => {
        S.workstreams = S.workstreams.filter((x) => x.id !== w.id);
        S.tasks.forEach((t) => { if (t.ws === w.id) t.ws = ''; }); S.risks.forEach((x) => { if (x.ws === w.id) x.ws = ''; });
        if (boardFilter.ws === w.id) boardFilter.ws = '';
        log(`🗑 Workstream removed: ${w.name}`);
      });
    }));
    root.querySelectorAll('[data-phid] [data-f]').forEach((inp) => (inp.onchange = () => {
      const p = S.phases.find((x) => x.id === inp.closest('[data-phid]').dataset.phid), v = inp.value.trim();
      if (inp.dataset.f === 'name' && !v) { inp.value = p.name; return; }
      commit(() => (p[inp.dataset.f] = v), { rerender: false }); toast('Saved');
    }));
    root.querySelectorAll('[data-colid]').forEach((row) => {
      const c = COLS().find((x) => x.id === row.dataset.colid), inCol = () => S.tasks.filter((t) => colOf(t) === c.id);
      row.querySelector('[data-f=name]').onchange = (e) => { const v = e.target.value.trim(); if (!v) { e.target.value = c.name; return; } commit(() => (c.name = v), { rerender: false }); toast('Saved'); };
      row.querySelector('[data-f=kind]').onchange = (e) => { const mine = inCol(); commit(() => { c.kind = e.target.value; mine.forEach((t) => { setStatus(t, c.kind); t.col = c.id; }); }); };
      row.querySelectorAll('[data-colmove]').forEach((b) => (b.onclick = () => commit(() => { const cs = COLS(), i = cs.indexOf(c), j = i + +b.dataset.colmove; [cs[i], cs[j]] = [cs[j], cs[i]]; })));
      row.querySelector('[data-coldel]').onclick = () => {
        const n = inCol().length, to = COLS().find((x) => x.kind === c.kind && x !== c);
        if (!confirm(`Remove the column “${c.name}”?${n ? ` Its ${n} task${n === 1 ? '' : 's'} move to “${to.name}”.` : ''}`)) return;
        commit(() => { inCol().forEach((t) => (t.col = to.id)); S.columns = COLS().filter((x) => x !== c); log(`🗑 Board column removed: ${c.name}`); });
      };
    });
    root.querySelector('#s-col-add').onclick = () => {
      const cs = COLS(), at = cs.map((x) => x.kind).lastIndexOf('doing') + 1 || cs.length;
      commit(() => { cs.splice(at, 0, { id: 'c_' + uid(), name: 'New column', kind: 'doing' }); log('＋ Board column added'); });
      setTimeout(() => { const n = document.querySelectorAll('[data-colid] [data-f=name]')[at]; if (n) { n.focus(); n.select(); } }, 0);
    };
    root.querySelectorAll('[data-fid]').forEach((row) => {
      const f = FIELDS().find((x) => x.id === row.dataset.fid);
      row.querySelector('[data-f=name]').onchange = (e) => { const v = e.target.value.trim(); if (!v) { e.target.value = f.name; return; } commit(() => (f.name = v), { rerender: false }); toast('Saved'); };
      row.querySelector('[data-f=type]').onchange = (e) => commit(() => { f.type = e.target.value; if (f.type === 'select' && !f.options) f.options = []; });
      const op = row.querySelector('[data-f=options]');
      if (op) op.onchange = () => { commit(() => (f.options = [...new Set(op.value.split(',').map((x) => x.trim()).filter(Boolean))]), { rerender: false }); toast('Saved'); };
      row.querySelector('[data-fdel]').onclick = () => {
        const n = S.tasks.filter((t) => t.custom && t.custom[f.id] !== undefined).length;
        if (!confirm(`Remove the field “${f.name}”?${n ? ` Its value on ${n} task${n === 1 ? '' : 's'} is deleted.` : ''}`)) return;
        commit(() => { S.fields = FIELDS().filter((x) => x !== f); S.tasks.forEach((t) => { if (t.custom) delete t.custom[f.id]; }); log(`🗑 Task field removed: ${f.name}`); });
      };
    });
    root.querySelector('#s-field-add').onclick = () => {
      commit(() => { FIELDS().push({ id: 'f_' + uid(), name: 'New field', type: 'text', options: [] }); log('＋ Task field added'); });
      focusLast('[data-fid] [data-f=name]');
    };
    root.querySelector('#s-ph-add').onclick = () => {
      commit(() => { S.phases.push({ id: 'p_' + uid(), name: 'New phase', when: '' }); log('＋ Phase added'); });
      focusLast('[data-phid] [data-f=name]');
    };
    root.querySelectorAll('[data-phdel]').forEach((b) => (b.onclick = () => {
      const p = S.phases.find((x) => x.id === b.dataset.phdel), n = S.tasks.filter((t) => t.phase === p.id).length, cur = phaseOf(S.settings.currentPhase);
      if (!confirm(`Remove the phase “${p.name}”?${n ? ` Its ${n} task${n === 1 ? '' : 's'} move to “${cur.name}”.` : ''}`)) return;
      commit(() => {
        S.phases = S.phases.filter((x) => x.id !== p.id);
        S.tasks.forEach((t) => { if (t.phase === p.id) t.phase = cur.id; });
        boardFilter.phase = null; planUi.phase = null; planUi.open = null;
        log(`🗑 Phase removed: ${p.name}`);
      });
    }));
    bindAiSettings(root.querySelector('#s-ai'));
    bindShare(root.querySelector('#s-share'));
    root.querySelector('#s-smart').onchange = (e) => { commit(() => (S.settings.smart = e.target.checked)); if (e.target.checked) startSmart(); else toast('Smart suggestions turn off fully after a reload'); };
    root.querySelector('#s-clear-cache').onclick = async () => { await Embed.clearCache(); render(); toast('Cache cleared'); };
    root.querySelector('#s-export').onclick = () => U.download(`pm-reports-backup-${U.today()}.json`, JSON.stringify(S, null, 2), 'application/json');
    root.querySelector('#s-import-file').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const data = upgrade(JSON.parse(await f.text()));
        if (!data) throw new Error('Not a ' + APP_NAME + ' backup');
        if (!confirm(`Replace everything in “${S.settings.projectName}” with the backup “${data.settings.projectName}”?`)) return;
        S = data; save(); resetUi(); render(); renderChrome(); toast('Backup imported');
      } catch (err) { toast('Could not import: ' + esc(err.message)); }
    };
    root.querySelector('#s-reset').onclick = () => {
      if (!confirm(`Erase everything in “${S.settings.projectName}” and start it again${S.template === 'minzo' ? ' from the Minzo plan' : ' empty'}? Export a backup first if you need it.`)) return;
      S = freshFor(S.template, S.settings.projectName); save(); resetUi(); render(); renderChrome();
    };
  };

  // ================================================================== Ask AI: answers from the whole project (RAG) and proposes changes
  // Every piece of project data becomes a short line with a reference like [T12]. For each question the most
  // relevant lines are found (sentence embeddings + word matching) and sent to Groq with a snapshot of the project.
  // The model answers with those references (shown as links) and may propose changes, which wait for Apply.
  const askUi = { msgs: [], busy: false, open: false };
  const askEl = document.getElementById('ask');
  const KIND_ICON = { T: '▢', R: '⚠', D: '◆', Q: '?', A: '☑', C: '✓', P: '☺', W: '▦', G: '✦', B: '▤', K: '⌥' };
  const cut = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const whenOf = (t) => (t.due ? 'due ' + U.fmtLong(U.parse(t.due)) : t.week ? 'plan week ' + t.week : 'no date');

  function askCorpus() {
    const docs = [], byKey = new Map();
    const add = (ref, kind, id, key, text, label) => { const d = { ref, kind, id, key, text, label }; docs.push(d); byKey.set(kind + ':' + id, d); };
    const pref = new Map(S.team.map((m, i) => [m.id, 'P' + (i + 1)]));
    const wref = new Map(S.workstreams.map((w, i) => [w.id, 'W' + (i + 1)]));
    const who = (id) => (id === 'team' ? 'whole team' : id && pref.has(id) ? `${member(id).name} [${pref.get(id)}]` : 'unassigned');
    const wsn = (id) => (wref.has(id) ? `${wsOf(id).name} [${wref.get(id)}]` : 'no workstream');
    S.team.forEach((m) => {
      const open = openTasksOf(m.id), lead = S.workstreams.filter((w) => (w.leads || []).includes(m.id)).map((w) => w.name);
      add(pref.get(m.id), 'P', m.id, `${m.name} ${m.role}`, `[${pref.get(m.id)}] Person: ${m.name} — ${m.role}${m.tz ? ', time zone ' + m.tz : ''}${lead.length ? '; leads ' + lead.join(', ') : ''}; ${open.length} open tasks in this phase (${open.filter((t) => t.status === 'doing').length} in progress, ${open.filter((t) => t.status === 'blocked').length} blocked)`, m.name);
    });
    S.workstreams.forEach((w) => {
      const h = Reports.health(S, w.id);
      add(wref.get(w.id), 'W', w.id, `${w.name} ${w.desc || ''}`, `[${wref.get(w.id)}] Workstream: ${w.name}${w.desc ? ' — ' + cut(w.desc, 140) : ''}; led by ${(w.leads || []).map(who).join(', ') || 'nobody'}; ${h.pct}% done (${h.done}/${h.total}); status ${h.rag}${h.reasons.length ? ' (' + h.reasons.join(', ') + ')' : ''}`, w.name);
    });
    S.tasks.forEach((t, i) => add('T' + (i + 1), 'T', t.id, `${t.title} ${t.section || ''}`,
      `[T${i + 1}] Task: “${t.title}” — ${STATUS_NAME[t.status]}; ${who(t.owner)}; ${wsn(t.ws)}; ${phaseOf(t.phase).name}${t.section ? ', ' + t.section : ''}; ${whenOf(t)}${t.priority === 'high' ? '; high priority' : ''}${t.gh ? '; GitHub ' + t.gh.replace(/^https?:\/\/github\.com\//, '') + (t.ghState && t.ghState.state ? ' (' + t.ghState.state + ')' : '') : ''}${t.notes ? '; notes: ' + cut(t.notes, 160) : ''}`, t.title));
    S.risks.forEach((r, i) => add('R' + (i + 1), 'R', r.id, r.title, `[R${i + 1}] Risk: “${r.title}” — ${r.status === 'closed' ? 'closed' : 'open'}; likelihood ${r.likelihood}/3 × impact ${r.impact}/3 = ${Reports.riskScore(r)}/9; owner ${who(r.owner)}; ${wsn(r.ws)}; mitigation: ${r.mitigation ? cut(r.mitigation, 160) : 'none yet'}`, r.title));
    S.decisions.forEach((d, i) => add('D' + (i + 1), 'D', d.id, d.text, `[D${i + 1}] Decision (${d.date || 'no date'}${d.by ? ', by ' + member(d.by).name : ''}): ${cut(d.text, 200)}${d.why ? ' — why: ' + cut(d.why, 140) : ''}`, d.text));
    S.questions.forEach((q, i) => add('Q' + (i + 1), 'Q', q.id, q.text, q.answer ? `[Q${i + 1}] Answered question: ${cut(q.text, 180)} — answer: ${cut(q.answer, 160)}` : `[Q${i + 1}] Open question, waiting for an answer: ${cut(q.text, 200)}`, q.text));
    S.checks.forEach((c, i) => add('A' + (i + 1), 'A', c.id, c.text, `[A${i + 1}] Acceptance check (${c.passed ? 'passed' : 'not passed yet'}): ${cut(c.text, 200)}`, c.text));
    S.checkins.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 40).forEach((c, i) => add('C' + (i + 1), 'C', c.id, `${member(c.member).name} ${c.done} ${c.next} ${c.blockers}`,
      `[C${i + 1}] Check-in from ${who(c.member)} on ${c.date}: finished: ${cut(c.done, 140) || '—'}; next: ${cut(c.next, 120) || '—'}; blockers: ${cut(c.blockers, 120) || 'none'}`, `${member(c.member).name}, ${U.fmt(U.parse(c.date))}`));
    Object.entries(S.onboarding.roles || {}).forEach(([role, g], i) => add('G' + (i + 1), 'G', role, `onboarding guide ${role} ${g.intro || ''}`, `[G${i + 1}] Onboarding guide for the role “${role}”: ${cut(g.intro, 160)}; first steps: ${(g.steps || []).join('; ')}`, 'Guide: ' + role));
    S.reports.slice(0, 4).forEach((r, i) => { const m = r.md.match(/## Summary\n\n([\s\S]*?)\n\n/); add('B' + (i + 1), 'B', r.id, r.title + ' report summary', `[B${i + 1}] Report “${r.title}” (${r.periodLabel}, made ${U.fmt(r.created)}): ${cut(m ? m[1] : r.md, 400)}`, r.title); });
    S.repos.forEach((r, i) => add('K' + (i + 1), 'K', r.id, `${r.name} repository link`, `[K${i + 1}] Repository or link: ${r.name}${r.url ? ' — ' + r.url : ' (no link yet)'}`, r.name));
    return { docs, byKey, who, pref, wref, ref: (kind, id) => (byKey.get(kind + ':' + id) || {}).ref };
  }

  /** What every answer can rely on: dates, progress, people, and this week's work. */
  function askSnapshot(C) {
    const st = S.settings, today = U.today(), scope = scoped(), h = Reports.health(S, null);
    const by = (s) => scope.filter((x) => x.status === s);
    const wk = currentWeek() || 1;
    const soon = scope.filter((x) => x.status !== 'done' && (started() ? x.due && x.due >= today && x.due <= U.iso(U.addDays(new Date(), 7)) : planWeek(x) === wk));
    const list = (arr, n) => arr.slice(0, n).map((x) => `[${C.ref('T', x.id)}] ${cut(x.title, 70)} (${C.who(x.owner)})`).join('; ') + (arr.length > n ? `; and ${arr.length - n} more` : '');
    return [
      `Today is ${U.fmtLong(new Date())}.`,
      `Project: ${st.projectName}${st.summary ? ' — ' + st.summary : ''}`,
      started() ? `Work started on ${U.fmtLong(U.parse(st.startDate))}; this is plan week ${currentWeek()}.` : 'Work has not started: no start date is set yet, so tasks have plan weeks (week 1, week 2…) instead of dates.',
      st.launchDate ? `Target launch: ${U.fmtLong(U.parse(st.launchDate))}.` : '',
      `Current phase: ${phaseOf(st.currentPhase).name}. ${h.done} of ${h.total} tasks done (${h.pct}%), ${by('doing').length} in progress, ${by('blocked').length} blocked, ${h.overdue.length} overdue. Overall status: ${Reports.overallRag(S)}.`,
      S.phases.length > 1 ? 'Other phases: ' + S.phases.filter((p) => p.id !== st.currentPhase).map((p) => `${p.name} (${S.tasks.filter((x) => x.phase === p.id).length} tasks)`).join(', ') + '.' : '',
      st.standup ? `Stand-ups: ${st.standup}.` : '',
      'Team: ' + S.team.map((m) => `${m.name} [${C.pref.get(m.id)}]${m.role !== m.name ? ' (' + m.role + ')' : ''}: ${openTasksOf(m.id).length} open`).join('; ') + '.',
      'Workstreams: ' + S.workstreams.map((w) => { const x = Reports.health(S, w.id); return `${w.name} [${C.wref.get(w.id)}] ${x.pct}% done, ${x.rag}`; }).join('; ') + '.',
      `${started() ? 'Due in the next 7 days' : 'Planned for week ' + wk}: ${list(soon, 12) || 'nothing'}.`,
      h.overdue.length ? `Overdue: ${list(h.overdue, 10)}.` : '',
      by('blocked').length ? `Blocked: ${list(by('blocked'), 10)}.` : '',
      by('doing').length ? `In progress: ${list(by('doing'), 12)}.` : '',
      `Open questions: ${S.questions.filter((q) => !q.answer).length}. Open risks: ${S.risks.filter((r) => r.status !== 'closed').length} (${S.risks.filter((r) => r.status !== 'closed' && Reports.riskScore(r) >= 6).length} high). Acceptance checks passed: ${S.checks.filter((c) => c.passed).length} of ${S.checks.length}. Check-ins logged: ${S.checkins.length}. Saved reports: ${S.reports.length}.`,
      S.activity.length ? 'Recent activity: ' + S.activity.slice(0, 8).map((a) => `${U.fmt(a.ts)}: ${cut(a.text, 80)}`).join(' | ') : ''
    ].filter(Boolean).join('\n');
  }

  /** The project lines most relevant to a question: meaning (embeddings) + words, nudged by what the question is about. */
  async function askRetrieve(C, q) {
    const hints = [[/risk|danger|worr|threat|could go wrong/i, 'R'], [/decid|decision|agreed|chose/i, 'D'], [/question|unanswered|waiting|ask the client|clarif/i, 'Q'], [/accept|checklist|criteria|definition of done|ready to launch/i, 'A'],
      [/check.?in|stand.?up|said|yesterday|update from/i, 'C'], [/onboard|new joiner|new member|first day|welcome/i, 'G'], [/report|summary/i, 'B'], [/repo|github|figma|link|code/i, 'K'], [/who|team|people|person|member|overload|busy|capacity|plate/i, 'P'], [/workstream|area|stream/i, 'W']];
    const boost = new Set(hints.filter(([re]) => re.test(q)).map(([, k]) => k));
    let sem = null;
    if (Embed.ready()) {
      try { const [qv] = await Embed.embed([q]); const vs = await Embed.embed(C.docs.map((d) => d.key)); sem = vs.map((v) => Embed.sim(qv, v)); } catch (e) { sem = null; }
    }
    const scored = C.docs.map((d, i) => { const l = Smart.lexScore(q, d.text), s = sem ? sem[i] || 0 : 0; return { d, score: (sem ? 0.6 * s + 0.4 * l : l) + (boost.has(d.kind) ? 0.12 : 0) }; })
      .sort((a, b) => b.score - a.score);
    const out = []; let chars = 0;
    for (const r of scored) {
      if (out.length >= 28 || chars > 6500) break;
      if (r.score < 0.2 && out.length >= 8) break;
      out.push(r.d); chars += r.d.text.length;
    }
    return out;
  }

  const tool = (name, description, props, required) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties: props, required } } });
  const str = (d) => ({ type: 'string', description: d });
  const ASK_TOOLS = [
    tool('add_task', 'Propose adding a new task to the plan.', { title: str('What needs doing, as a short task title'), workstream: str('Workstream reference such as W2'), owner: str('Person reference such as P3, or "team"'), week: { type: 'integer', description: 'Plan week number' }, due: str('Due date as YYYY-MM-DD, only if a specific date is wanted'), priority: { type: 'string', enum: ['low', 'med', 'high'] }, notes: str('Details') }, ['title']),
    tool('update_task', 'Propose changing an existing task: its status, owner, date, priority, or adding a note.', { task: str('Task reference such as T12'), status: { type: 'string', enum: ['todo', 'doing', 'blocked', 'done'] }, owner: str('Person reference such as P3, or "team"'), week: { type: 'integer', description: 'New plan week' }, due: str('New due date as YYYY-MM-DD'), priority: { type: 'string', enum: ['low', 'med', 'high'] }, add_note: str('Text to add to the task notes') }, ['task']),
    tool('add_risk', 'Propose logging a new risk.', { title: str('The risk'), likelihood: { type: 'integer', description: '1 low, 2 medium, 3 high' }, impact: { type: 'integer', description: '1 low, 2 medium, 3 high' }, mitigation: str('How to reduce it'), owner: str('Person reference such as P3'), workstream: str('Workstream reference such as W2') }, ['title']),
    tool('record_decision', 'Propose adding a decision to the decision log.', { text: str('What was decided'), why: str('Why') }, ['text']),
    tool('answer_question', 'Propose recording the answer to an open question.', { question: str('Question reference such as Q4'), answer: str('The answer') }, ['question', 'answer']),
    tool('log_checkin', 'Propose logging a stand-up check-in for a person.', { person: str('Person reference such as P3'), finished: str('What they finished, one item per line'), next: str('What they will do next, one item per line'), blockers: str('Blockers, one per line') }, ['person']),
    tool('create_report', 'Propose generating a report.', { type: { type: 'string', enum: ['weekly', 'workstream', 'person', 'risks', 'plan'] }, target: str('For a workstream or person report: W or P reference'), period: { type: 'string', enum: ['this', 'last', 'two', 'all'] } }, ['type'])
  ];

  /** Turn a proposed tool call into a card the user can apply. */
  function askAction(call, refs) {
    const a = call.args || {};
    const res = (v, kind) => { const d = refs.get(String(v || '').replace(/[[\]\s]/g, '').toUpperCase()); return d && d.kind === kind ? d : null; };
    const person = (v) => {
      if (v === undefined || v === null || v === '') return undefined;
      if (/^(team|whole team|everyone)$/i.test(v)) return 'team';
      if (/^(none|unassigned)$/i.test(v)) return '';
      const d = res(v, 'P'); if (d) return d.id;
      const m = S.team.find((x) => [x.name, x.role].some((n) => n.toLowerCase() === String(v).toLowerCase()));
      return m ? m.id : null;
    };
    const stream = (v) => { if (!v) return undefined; const d = res(v, 'W'); if (d) return d.id; const w = S.workstreams.find((x) => x.name.toLowerCase() === String(v).toLowerCase()); return w ? w.id : null; };
    const isoOk = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
    const bad = (msg) => ({ label: msg, error: true, state: 'error' });
    const parts = [];
    switch (call.name) {
      case 'add_task': {
        if (!a.title) return bad('A task was proposed without a title');
        const ws = stream(a.workstream), owner = person(a.owner);
        if (ws) parts.push('in ' + wsOf(ws).name);
        if (owner !== undefined && owner !== null) parts.push('for ' + member(owner).name);
        if (isoOk(a.due)) parts.push('due ' + U.fmtLong(U.parse(a.due))); else if (a.week) parts.push('week ' + a.week);
        if (a.priority === 'high') parts.push('high priority');
        return { state: 'new', label: `Add task “${a.title}”${parts.length ? ' — ' + parts.join(', ') : ''}`, run: async () => {
          const wsId = ws || ((await suggestWs(a.title)) || {}).id || S.workstreams[0].id;
          const t = newTask({ title: String(a.title).trim(), ws: wsId, owner: owner == null ? suggestOwner(wsId) : owner, priority: ['low', 'med', 'high'].includes(a.priority) ? a.priority : 'med', notes: a.notes || '', section: (await suggestSection(a.title, wsId)) || '' });
          if (isoOk(a.due)) { t.due = a.due; t.dueManual = true; } else if (+a.week > 0) { t.week = +a.week; if (started()) t.due = planDue(t.week, S.settings.startDate); }
          S.tasks.push(t); log(`✨ Added “${t.title}” (suggested by Ask AI)`);
          return { kind: 'T', id: t.id };
        } };
      }
      case 'update_task': {
        const d = res(a.task, 'T'); if (!d) return bad(`Couldn’t find the task ${a.task || ''}`);
        const t = S.tasks.find((x) => x.id === d.id); if (!t) return bad('That task no longer exists');
        const owner = person(a.owner), st = ['todo', 'doing', 'blocked', 'done'].includes(a.status) ? a.status : null;
        if (st && st !== t.status) parts.push('status → ' + STATUS_NAME[st]);
        if (owner !== undefined && owner !== null && owner !== t.owner) parts.push('owner → ' + member(owner).name);
        if (isoOk(a.due)) parts.push('due → ' + U.fmtLong(U.parse(a.due))); else if (+a.week > 0 && +a.week !== t.week) parts.push('week → ' + a.week);
        if (['low', 'med', 'high'].includes(a.priority) && a.priority !== t.priority) parts.push('priority → ' + a.priority);
        if (a.add_note) parts.push(`add note “${cut(a.add_note, 80)}”`);
        if (!parts.length) return bad(`No change to “${cut(t.title, 60)}”`);
        return { state: 'new', label: `Update “${cut(t.title, 70)}”: ${parts.join(', ')}`, run: () => {
          if (st) setStatus(t, st, 'via Ask AI');
          if (owner !== undefined && owner !== null) t.owner = owner;
          if (isoOk(a.due)) { t.due = a.due; t.dueManual = true; } else if (+a.week > 0) { t.week = +a.week; if (started() && !t.dueManual) t.due = planDue(t.week, S.settings.startDate); }
          if (['low', 'med', 'high'].includes(a.priority)) t.priority = a.priority;
          if (a.add_note) t.notes = (t.notes ? t.notes + '\n' : '') + a.add_note;
          t.updated = Date.now(); log(`✨ Updated “${t.title}” (via Ask AI)`);
          return { kind: 'T', id: t.id };
        } };
      }
      case 'add_risk': {
        if (!a.title) return bad('A risk was proposed without a title');
        const L = Math.min(3, Math.max(1, +a.likelihood || 2)), I = Math.min(3, Math.max(1, +a.impact || 2)), owner = person(a.owner), ws = stream(a.workstream);
        return { state: 'new', label: `Log risk “${a.title}” — score ${L * I}/9${a.mitigation ? '; mitigation: ' + cut(a.mitigation, 80) : ''}`, run: () => {
          const r = { id: uid(), title: String(a.title).trim(), ws: ws || S.workstreams[0].id, likelihood: L, impact: I, owner: owner || '', mitigation: a.mitigation || '', status: 'open', created: Date.now() };
          S.risks.push(r); log(`⚠ Risk logged: “${r.title}” (via Ask AI)`);
          return { kind: 'R', id: r.id };
        } };
      }
      case 'record_decision': {
        if (!a.text) return bad('A decision was proposed without any text');
        return { state: 'new', label: `Record decision: “${cut(a.text, 120)}”`, run: () => {
          const d = { id: uid(), text: String(a.text).trim(), why: a.why || '', by: S.team.some((m) => m.id === 'm_pm') ? 'm_pm' : '', date: U.today(), created: Date.now() };
          S.decisions.push(d); log(`◆ Decision: “${d.text}” (via Ask AI)`);
          return { kind: 'D', id: d.id };
        } };
      }
      case 'answer_question': {
        const d = res(a.question, 'Q'); if (!d) return bad(`Couldn’t find the question ${a.question || ''}`);
        const q = S.questions.find((x) => x.id === d.id); if (!q || !a.answer) return bad('No answer was given');
        return { state: 'new', label: `Answer “${cut(q.text, 70)}”: ${cut(a.answer, 100)}`, run: () => {
          q.answer = String(a.answer).trim(); q.answeredAt = Date.now();
          S.decisions.push({ id: uid(), text: q.answer, why: 'Answers: ' + q.text, by: S.team.some((m) => m.id === 'm_pm') ? 'm_pm' : '', date: U.today(), created: Date.now() });
          log(`◆ Answered: “${q.text}” (via Ask AI)`);
          return { kind: 'Q', id: q.id };
        } };
      }
      case 'log_checkin': {
        const mid = person(a.person); if (!mid || mid === 'team') return bad(`Couldn’t tell who the check-in is for (${a.person || 'nobody given'})`);
        const lines = (v) => String(v || '').split(/\n|;\s*/).map((x) => x.replace(/^\s*[-•*]\s*/, '').trim()).filter((x) => x && !/^none\.?$/i.test(x)).join('\n');
        const c = { done: lines(a.finished), next: lines(a.next), blockers: lines(a.blockers) };
        if (!c.done && !c.next && !c.blockers) return bad('The check-in was empty');
        return { state: 'new', label: `Log a check-in for ${member(mid).name} — finished: ${cut(c.done.replace(/\n/g, '; '), 60) || '—'}; next: ${cut(c.next.replace(/\n/g, '; '), 50) || '—'}${c.blockers ? '; blockers: ' + cut(c.blockers.replace(/\n/g, '; '), 50) : ''}`, run: () => {
          const x = Object.assign({ id: uid(), member: mid, date: U.today(), created: Date.now() }, c);
          S.checkins.push(x); log(`✓ Check-in from ${member(mid).name} (via Ask AI)`);
          return { kind: 'C', id: x.id };
        } };
      }
      case 'create_report': {
        const type = Reports.TYPES.find((x) => x.id === a.type); if (!type) return bad('Unknown report type');
        let target = '';
        if (type.id === 'workstream') { target = stream(a.target); if (!target) return bad('Which workstream should the report cover?'); }
        if (type.id === 'person') { target = person(a.target); if (!target || target === 'team') return bad('Who should the report cover?'); }
        const per = ['this', 'last', 'two', 'all'].includes(a.period) ? a.period : 'this';
        const name = type.id === 'workstream' ? wsOf(target).name + ' report' : type.id === 'person' ? member(target).name + ' — report' : type.name + (type.id === 'weekly' ? ' report' : '');
        return { state: 'new', label: `Generate “${name}”`, run: async () => {
          const p = Reports.period(type.id === 'risks' || type.id === 'plan' ? 'all' : per, '', '');
          const md = await Reports.generate(S, type.id, p, { target, note: '' });
          const r = { id: uid(), type: type.id, title: name, periodLabel: p.label, start: p.start, end: p.end, md, created: Date.now(), auto: false };
          S.reports.unshift(r); S.reports.length = Math.min(S.reports.length, 60); log(`▤ Generated ${name} (via Ask AI)`);
          return { kind: 'B', id: r.id };
        } };
      }
      default: return bad(`The AI suggested something the app can’t do (${call.name || 'unknown'})`);
    }
  }

  function askOpenItem(kind, id) {
    if (window.innerWidth < 760) askClose();
    if (kind === 'T') openTask(id);
    else if (kind === 'R') { go('risks'); setTimeout(() => openRisk(id), 30); }
    else if (kind === 'D' || kind === 'Q') go('decisions');
    else if (kind === 'A') go('plan');
    else if (kind === 'C') go('checkins');
    else if (kind === 'P') go('team');
    else if (kind === 'W') go('board?ws=' + id);
    else if (kind === 'G') { const m = S.team.find((x) => x.role === id); go(m ? 'onboard?m=' + m.id : 'onboard'); }
    else if (kind === 'B') go('reports?id=' + id);
    else if (kind === 'K') go('settings');
  }
  const refChip = (d) => `<button type="button" class="ref" data-ref="${d.ref}" title="${esc(d.text.replace(/^\[\w+\]\s*/, ''))}"><span>${KIND_ICON[d.kind] || '•'}</span>${esc(cut(d.label, 46))}</button>`;
  function askHtml(m) {
    return U.md2html(m.text).replace(/\[([A-Z]\d{1,4})\]/g, (all, ref) => { const d = m.refs.get(ref); return d ? refChip(d) : all; });
  }

  // Who is asking: chosen once per project in this browser (never shared), so answers start from that person's own work.
  const meKey = () => 'pm.me.' + IDX.current;
  const askMeId = () => { try { return localStorage.getItem(meKey()) || ''; } catch (e) { return ''; } };
  const askMe = () => S.team.find((m) => m.id === askMeId()) || null;
  const setAskMe = (id) => { try { if (id) localStorage.setItem(meKey(), id); else localStorage.removeItem(meKey()); } catch (e) {} };

  function askSuggestions() {
    const r = route(), out = [], me = askMe();
    if (me) out.push('Brief me: what have I finished, what am I on, and what should I do next?', 'Is anyone waiting on me, or am I waiting on anyone?');
    if (r.view === 'onboard' && obUi.member) out.push(`What should the ${member(obUi.member).role} do in their first week?`);
    if (r.view === 'risks') out.push('Which risks need attention first, and what should we do about them?');
    if (r.view === 'checkins') out.push('Who hasn’t checked in this week, and what did the others say?');
    out.push(started() ? 'What’s due this week, and is anything late?' : 'What happens in week 1?', 'What’s blocked or at risk right now?', 'Who has the most on their plate?',
      'Which open questions should we chase first?', 'Write a short update for the client about where we are', 'Add a task to set up the staging server in week 2');
    return [...new Set(out)].slice(0, me ? 5 : 7);
  }
  /** A person's work at a glance, straight from the plan (no AI needed). Tasks can be ticked off right here. */
  function askBrief(me) {
    const mine = scoped().filter((t) => t.owner === me.id);
    if (!mine.length) return `<p class="muted small">Nothing in ${esc(phaseOf(S.settings.currentPhase).name)} is assigned to you yet. Ask what needs an owner, or what comes next in your area.</p>`;
    const by = (st) => mine.filter((t) => t.status === st);
    const done = by('done').sort((x, y) => (y.doneAt || 0) - (x.doneAt || 0)), doing = by('doing'), blocked = by('blocked'), todo = by('todo').length;
    const next = nextTasks(me.id, 40).filter((t) => t.status === 'todo').slice(0, 5);
    const row = (t, tick) => `<div class="ab-row">${tick ? `<button type="button" class="ab-tick" data-tick="${t.id}" title="Mark as done" aria-label="Mark “${esc(t.title)}” as done"></button>` : '<span class="ab-tick on" aria-hidden="true">✓</span>'}<button type="button" class="ab-t" data-open="${t.id}">${esc(t.title)}</button><span class="ab-when">${esc(tick ? whenOf(t).replace(/^plan /, '') : t.doneAt ? U.ago(t.doneAt) : '')}</span></div>`;
    const sec = (title, list, tick, more) => (list.length ? `<div class="ab-h">${title}${more ? `<span>${more}</span>` : ''}</div>${list.map((t) => row(t, tick)).join('')}` : '');
    return `<div class="ask-brief"><div class="ab-stats"><b>${done.length}</b> done · <b>${doing.length}</b> in progress · <b>${todo}</b> to do${blocked.length ? ` · <b class="bad">${blocked.length}</b> blocked` : ''}</div>
      ${sec('In progress', doing, true)}${sec('Blocked', blocked, true)}${sec('Up next', next, true, todo > next.length ? `${todo - next.length} more after these` : '')}${sec('Finished recently', done.slice(0, 3), false)}</div>`;
  }

  function askPaint() {
    const body = document.getElementById('ask-body');
    const me = askMe(), hasKey = AI.hasKey();
    document.getElementById('ask-sub').textContent = [S.settings.projectName, me ? me.name : '', hasKey ? AI.label(AI.model()).split(':')[0] : ''].filter(Boolean).join(' · ');
    document.getElementById('ask-input').placeholder = me ? 'Ask, or say what you finished…' : 'Ask about this project, or ask for a change…';
    const send = document.getElementById('ask-send');
    send.textContent = askUi.busy ? '■ Stop' : 'Send';
    if (!askUi.msgs.length) {
      const askP = AI.provider();
      let html;
      if (me) html = `<div class="ask-intro"><h3>Hi, ${esc(me.name)}</h3>
          <p class="small muted">${me.role && me.role !== me.name ? esc(me.role) + ' · ' : ''}Here is your work in ${esc(S.settings.projectName)}. <button type="button" class="ask-link" id="ask-me-change">Not you?</button></p></div>
        ${askBrief(me)}
        <p class="ask-tip">Tell me what you got done, for example <i>“I finished the wireframes and started on the profile page”</i>, and I’ll find the tasks and update them for you to approve.</p>`;
      else if (askMeId() !== 'skip' && S.team.length) html = `<div class="ask-intro"><h3>Who are you?</h3>
          <p class="muted">Pick yourself and Ask AI starts from your own work: what’s done, what’s next, and it ticks things off when you say what you finished.</p></div>
        <div class="ask-who">${S.team.map((m) => `<button type="button" data-me="${m.id}">${avatar(m.id, 'sm')}<span><b>${esc(m.name)}</b>${m.role && m.role !== m.name ? `<small>${esc(m.role)}</small>` : ''}</span></button>`).join('')}</div>
        <p><button type="button" class="ask-link" id="ask-skip">Skip: just ask about the whole project</button></p>`;
      else html = `<div class="ask-intro"><h3>✨ Ask AI about ${esc(S.settings.projectName)}</h3>
        <p class="muted">It searches all of this project (tasks, plan, risks, decisions, open questions, check-ins, reports, team and onboarding) and answers with links. It can also add or change things; you approve each change.</p>
        ${S.team.length ? '<p><button type="button" class="ask-link" id="ask-me-change">Choose who you are to see your own work first</button></p>' : ''}</div>`;
      if (hasKey) html += me || askMeId() === 'skip' || !S.team.length ? `<div class="ask-sugs">${askSuggestions().map((q) => `<button type="button" class="ask-sug">${esc(q)}</button>`).join('')}</div>` : '';
      else html += `<div class="ask-keybox"><p class="small muted"><b>To ask questions, add an AI key.</b> ${askP.custom ? 'Your AI service isn’t set up yet.' : `It runs on ${esc(askP.name)}: ${esc(askP.note)}. <a href="${askP.keys}" target="_blank" rel="noopener">Create an API key</a> and paste it here; it stays in this browser only.`} <a href="#settings" id="ask-setup">Other providers are in Settings</a>.</p>
        ${askP.custom ? '' : `<div class="row"><input class="input" type="password" id="ask-key" placeholder="${esc(askP.hint || 'API key')}" autocomplete="off" style="flex:1"><button class="btn primary sm" id="ask-key-save" type="button">Save</button></div>`}</div>`;
      body.innerHTML = html;
      const on = (sel, fn) => body.querySelectorAll(sel).forEach((el) => (el.onclick = (e) => fn(el, e)));
      const focus = () => document.getElementById('ask-input').focus();
      on('[data-me]', (el) => { setAskMe(el.dataset.me); askPaint(); body.scrollTop = 0; focus(); });
      on('#ask-skip', () => { setAskMe('skip'); askPaint(); focus(); });
      on('#ask-me-change', () => { setAskMe(''); askPaint(); });
      on('[data-open]', (el) => askOpenItem('T', el.dataset.open));
      on('[data-tick]', (el) => {
        const t = S.tasks.find((x) => x.id === el.dataset.tick); if (!t) return;
        const was = t.status;
        setStatus(t, 'done', 'ticked off in Ask AI'); save(); render(); askPaint();
        toast(`Done: “${esc(cut(t.title, 60))}”`, { label: 'Undo', fn: () => { setStatus(t, was, 'undone'); save(); render(); askPaint(); } });
      });
      on('.ask-sug', (el) => askSend(el.textContent));
      on('#ask-setup', (el, e) => { e.preventDefault(); askClose(); settingsCard('s-ai'); });
      const kb = body.querySelector('#ask-key-save');
      if (kb) kb.onclick = async () => { if (await saveAiKey(body.querySelector('#ask-key').value, kb)) { askPaint(); focus(); } };
      return;
    }
    body.innerHTML = askUi.msgs.map((m, i) => m.role === 'user' ? `<div class="ask-msg user">${esc(m.text)}</div>`
      : `<div class="ask-msg bot" data-i="${i}"><div class="ask-text">${m.pending && !m.text ? '<span class="muted">Searching the project…</span>' : askHtml(m)}</div>
        ${m.error ? `<p class="notice">${esc(m.error)}</p>` : ''}
        ${(m.actions || []).map((x, j) => `<div class="ask-act ${x.state}" data-i="${i}" data-j="${j}"><span class="ask-act-t">${x.error ? '⚠ ' : '✎ '}${esc(x.label)}</span>${x.state === 'new' ? '<span class="spacer"></span><button class="btn sm primary" data-apply>Apply</button><button class="btn sm ghost" data-dismiss>Dismiss</button>' : x.state === 'applied' ? '<span class="spacer"></span><span class="pill green">✓ Done</span>' + (x.result ? '<button class="btn sm ghost" data-show>Open</button>' : '') : x.state === 'dismissed' ? '<span class="spacer"></span><span class="pill grey">Dismissed</span>' : ''}</div>`).join('')}
        ${m.sources && m.sources.length && !m.pending ? `<details class="ask-src"><summary>Based on ${m.sources.length} items from the project</summary><div>${m.sources.map((r) => m.refs.get(r)).filter(Boolean).map(refChip).join(' ')}</div></details>` : ''}</div>`).join('');
    body.querySelectorAll('.ask-msg.bot').forEach((el) => {
      const m = askUi.msgs[+el.dataset.i];
      el.querySelectorAll('[data-ref]').forEach((b) => (b.onclick = () => { const d = m.refs.get(b.dataset.ref); if (d) askOpenItem(d.kind, d.id); }));
    });
    body.querySelectorAll('.ask-act').forEach((el) => {
      const x = askUi.msgs[+el.dataset.i].actions[+el.dataset.j];
      const ap = el.querySelector('[data-apply]'), dm = el.querySelector('[data-dismiss]'), sh = el.querySelector('[data-show]');
      if (ap) ap.onclick = async () => {
        ap.disabled = true;
        try { x.result = await x.run(); x.state = 'applied'; save(); render(); toast('Done: ' + esc(cut(x.label, 80))); }
        catch (e) { ap.disabled = false; toast('Couldn’t apply that: ' + esc(e.message)); }
        askPaint();
      };
      if (dm) dm.onclick = () => { x.state = 'dismissed'; askPaint(); };
      if (sh) sh.onclick = () => askOpenItem(x.result.kind, x.result.id);
    });
    body.scrollTop = body.scrollHeight;
  }
  function askPaintLast() {
    const i = askUi.msgs.length - 1, el = document.querySelector(`#ask-body .ask-msg.bot[data-i="${i}"] .ask-text`);
    if (!el) { askPaint(); return; }
    el.innerHTML = askHtml(askUi.msgs[i]);
    const body = document.getElementById('ask-body'); body.scrollTop = body.scrollHeight;
  }

  const ASK_CUES = [
    ['done', /\b(finished|finish(?:ed)? off|done with|completed?|shipped|merged|delivered|wrapped up|closed|fixed|(?:is|are|all) done)\b/gi],
    ['blocked', /\b(blocked(?: on| by)?|stuck(?: on)?|waiting (?:on|for)|held up(?: on| by)?|can(?:'|’)?t (?:start|finish|continue))\b/gi],
    ['doing', /\b(started(?: on)?|starting(?: on)?|working on|began|begun|in progress|pick(?:ed|ing) up|continuing(?: with)?|halfway (?:through|on))\b/gi]
  ];
  const ASK_FILLER = /\b(i|i(?:'|’)ve|i(?:'|’)m|im|we|we(?:'|’)ve|have|has|had|just|now|today|yesterday|this morning|already|the|my|our|am|it|is|are|was|were|been|still|also|too|with|that|to|a|an)\b/gi;
  /** Statements such as "I finished the wireframes and started the profile page" → the tasks they are about,
      found by meaning among this person's open tasks (or all open tasks when nobody is chosen). Questions are left alone. */
  async function askPick(text, me) {
    if (!ASK_CUES.some(([, re]) => { re.lastIndex = 0; return re.test(text); })) return [];
    const own = scoped().filter((t) => t.status !== 'done' && me && (t.owner === me.id || t.owner === 'team'));
    const cands = own.length ? own : scoped().filter((t) => t.status !== 'done');
    if (!cands.length) return [];
    const tv = Embed.ready() ? await Embed.embed(cands.map((t) => t.title)) : null;
    const picks = new Map();
    for (const sent of String(text).split(/(?<=[.\n;!?])/)) {
      if (/\?\s*$/.test(sent) || /^\s*(what|who|which|when|where|how|why|is|are|did|do|does|can|could|should|will|would)\b/i.test(sent)) continue;
      let cue = null;
      for (const part of sent.split(/,|\band\b|\bthen\b|\bbut\b|\bwhile\b/i)) {
        const hit = ASK_CUES.find(([, re]) => { re.lastIndex = 0; return re.test(part); });
        if (hit) cue = hit[0];
        if (!cue) continue;
        let line = part; ASK_CUES.forEach(([, re]) => (line = line.replace(re, ' ')));
        line = line.replace(ASK_FILLER, ' ').replace(/[.\n;!?]/g, ' ').replace(/\s+/g, ' ').trim();
        if (line.length < 4) continue;
        let best = cands.find((t) => Smart.lexScore(line, t.title) >= 0.85 && Smart.lexScore(t.title, line) >= 0.6) || null;
        if (!best && tv) {
          const [lv] = await Embed.embed([line]);
          const sims = cands.map((t, i) => ({ t, s: Embed.sim(lv, tv[i]) })).sort((x, y) => y.s - x.s);
          if (sims[0].s >= 0.4 && sims[0].s - (sims[1] ? sims[1].s : 0) >= 0.06) best = sims[0].t;
        } else if (!best) {
          const lex = cands.map((t) => ({ t, s: Smart.lexScore(line, t.title) })).sort((x, y) => y.s - x.s);
          if (lex[0].s >= 0.75 && lex[0].s - (lex[1] ? lex[1].s : 0) >= 0.15) best = lex[0].t;
        }
        if (best && !picks.has(best.id) && best.status !== cue) picks.set(best.id, { t: best, status: cue });
      }
    }
    return [...picks.values()];
  }

  async function askSend(text) {
    text = String(text || '').trim();
    if (!text || askUi.busy) return;
    const input = document.getElementById('ask-input'); input.value = '';
    const C = askCorpus(), me = askMe();
    const prev = [...askUi.msgs].reverse().find((m) => m.role === 'user');
    const history = askUi.msgs.slice(-6).map((m) => ({ role: m.role, content: cut(m.text + (m.actions && m.actions.length ? '\n(Proposed changes: ' + m.actions.map((x) => x.label + (x.state === 'applied' ? ' — applied' : x.state === 'dismissed' ? ' — dismissed' : x.state === 'new' ? ' — not applied yet' : '')).join('; ') + ')' : ''), 1500) })).filter((m) => m.content);
    askUi.msgs.push({ role: 'user', text });
    const bot = { role: 'assistant', text: '', pending: true, refs: new Map(C.docs.map((d) => [d.ref, d])), actions: [], sources: [] };
    askUi.msgs.push(bot); askUi.busy = true; askPaint();
    // First, without waiting for the AI: what did they say they finished, started or are stuck on?
    let picked = [];
    try { picked = await askPick(text, me); } catch (e) {}
    const pickActs = picked.map((p) => Object.assign(askAction({ name: 'update_task', args: { task: C.ref('T', p.t.id), status: p.status } }, bot.refs), { taskId: p.t.id })).filter((x) => !x.error);
    if (pickActs.length) { bot.actions = pickActs; askPaint(); }
    if (!AI.hasKey()) {
      bot.pending = false; askUi.busy = false;
      bot.text = pickActs.length ? 'I matched what you said to ' + (pickActs.length === 1 ? 'this task' : 'these tasks') + '. Press **Apply** on what’s right.\n\n_For answers to questions, add an AI key in Settings → AI writer._'
        : 'To answer questions I need an AI key: add one in **Settings → AI writer**. Without one I can still update your tasks when you tell me what you finished, started or are stuck on.';
      askPaint(); return;
    }
    try {
      const found = await askRetrieve(C, text.length < 60 && prev ? prev.text + ' ' + text : text);
      // The person's own work is always in view: what they have open, and what they finished last.
      const own = me ? scoped().filter((t) => t.owner === me.id) : [];
      const ownDocs = own.filter((t) => t.status !== 'done').sort((x, y) => dueKey(x).localeCompare(dueKey(y))).slice(0, 30)
        .concat(own.filter((t) => t.status === 'done').sort((x, y) => (y.doneAt || 0) - (x.doneAt || 0)).slice(0, 6)).map((t) => C.byKey.get('T:' + t.id)).filter(Boolean);
      const ownRefs = new Set(ownDocs.map((d) => d.ref));
      bot.sources = [...new Set(found.map((d) => d.ref).concat(me ? [C.pref.get(me.id)] : []))];
      const system = [
        `You are the assistant inside "${APP_NAME}", a project management app, helping with the project "${S.settings.projectName}".`,
        'Answer from the project data below. If it does not contain the answer, say so plainly and suggest where in the app to record or find it. Never make up tasks, people, dates or numbers.',
        'Mention items by their reference in square brackets exactly as given, for example [T12] or [R3]; the app turns them into links. Only use references that appear below.',
        'Be brief and practical: a sentence or two, or a short list using "- " bullets. Plain language, no tables.',
        'When the user asks you to change something (add or update a task, log a risk, record a decision, answer a question, log a check-in, make a report), call the matching tool, one call per change. The user approves each change in the app, so describe it as a suggestion, not as done.',
        `The app's pages: Home, Plan, Task board, Check-ins, Risks, Decisions (with open questions), Reports, Team, Onboarding, Settings.`,
        me ? `You are talking with ${me.name} [${C.pref.get(me.id)}]${me.role && me.role !== me.name ? ', the ' + me.role : ''}. "I", "me" and "my" mean this person. Start from their own work (THEIR TASKS below) before the rest of the project. When they ask what is done or what to do next, say what they finished, what they have in progress or blocked, and then the next two or three tasks in order, with a reason when one clearly comes first.` : '',
        `When ${me ? 'they say' : 'the user says'} they finished, started or are stuck on something, find the task it is about${me ? ' in THEIR TASKS' : ''} and call update_task with status done, doing or blocked: one call per task. If you cannot tell which task they mean, ask instead of guessing.${me ? ` When they report progress, also call log_checkin once for ${C.pref.get(me.id)} with what they finished, what comes next and any blockers.` : ''}`,
        pickActs.length ? `The app has already matched what they said to these tasks and is showing the changes for approval: ${picked.map((p) => `[${C.ref('T', p.t.id)}] → ${STATUS_NAME[p.status]}`).join('; ')}. Do not call update_task for those again; confirm them in a few words and cover anything they mentioned that is not in that list.` : '',
        '', 'PROJECT SNAPSHOT', askSnapshot(C),
        me ? '\nTHEIR TASKS (' + me.name + ')\n' + (ownDocs.map((d) => d.text).join('\n') || '(nothing is assigned to them in this phase)') : '',
        '', 'PROJECT ITEMS MOST RELEVANT TO THE QUESTION', found.filter((d) => !ownRefs.has(d.ref)).map((d) => d.text).join('\n') || '(none found)'
      ].filter((x) => x !== '' || true).join('\n');
      const messages = [{ role: 'system', content: system }, ...history, { role: 'user', content: text }];
      const opts = { max: 800, temperature: 0.3, onToken: (t) => { bot.text = t; bot.pending = false; askPaintLast(); } };
      let r;
      try { r = await AI.chat(messages, Object.assign({ tools: ASK_TOOLS }, opts)); }
      catch (e) { if (/tool|function/i.test(e.message)) { bot.text = ''; r = await AI.chat(messages, opts); } else throw e; }
      bot.text = r.text; bot.pending = false;
      // The AI's own proposals, without repeating what the app already picked out.
      const norm = (v) => String(v || '').replace(/[[\]\s]/g, '').toUpperCase();
      const aiActs = r.calls.map((c) => Object.assign(askAction(c, bot.refs), { taskId: c.name === 'update_task' ? (bot.refs.get(norm((c.args || {}).task)) || {}).id : undefined }))
        .filter((x) => !(x.error && /^No change/.test(x.label)));
      const again = new Set(aiActs.filter((x) => !x.error && x.taskId).map((x) => x.taskId));
      bot.actions = pickActs.filter((x) => x.state !== 'new' || !again.has(x.taskId)).concat(aiActs);
      if (!bot.text && bot.actions.length) bot.text = bot.actions.length === 1 ? 'Here’s the change I suggest. Press **Apply** to make it.' : 'Here are the changes I suggest. Apply the ones you want.';
      if (!bot.text && !bot.actions.length) bot.text = r.stopped ? '_Stopped._' : 'I couldn’t find an answer to that. Try asking another way.';
    } catch (e) { bot.pending = false; bot.error = e.message; }
    askUi.busy = false;
    askPaint();
  }

  function askOpen(q, sendNow) {
    askUi.open = true;
    askEl.classList.add('open'); askEl.setAttribute('aria-hidden', 'false'); document.body.classList.add('ask-open');
    askPaint();
    if (Embed.ready()) Embed.warm(askCorpus().docs.map((d) => d.key));
    const input = document.getElementById('ask-input');
    if (q && sendNow) askSend(q); else { if (q) input.value = q; setTimeout(() => input.focus(), 60); }
  }
  function askClose() { askUi.open = false; askEl.classList.remove('open'); askEl.setAttribute('aria-hidden', 'true'); document.body.classList.remove('ask-open'); }
  document.getElementById('ask-close').onclick = askClose;
  document.getElementById('ask-new').onclick = () => { if (askUi.busy) AI.stop(); askUi.msgs = []; askPaint(); document.getElementById('ask-input').focus(); };
  document.getElementById('ask-fab').onclick = () => askOpen();
  document.getElementById('ask-side').onclick = () => (askUi.open ? askClose() : askOpen());
  document.getElementById('ask-form').onsubmit = (e) => { e.preventDefault(); if (askUi.busy) AI.stop(); else askSend(document.getElementById('ask-input').value); };
  document.getElementById('ask-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!askUi.busy) askSend(e.target.value); }
    if (e.key === 'Escape') { e.preventDefault(); askClose(); }
  });

  // ================================================================== search everything (Ctrl+K)
  const PAGES = [['home', 'Home'], ['plan', 'Plan'], ['board', 'Task board'], ['checkins', 'Check-ins'], ['risks', 'Risks'], ['decisions', 'Decisions & open questions'], ['reports', 'Reports'], ['team', 'Team'], ['onboard', 'Onboarding'], ['settings', 'Settings']];
  const pal = document.getElementById('palette');
  function openPalette() {
    pal.classList.add('open');
    const input = pal.querySelector('input'), out = pal.querySelector('.pal-results');
    input.value = '';
    const all = [
      ...PAGES.map(([id, n]) => ({ kind: 'Page', text: n, sub: '', go: () => go(id) })),
      ...S.tasks.map((t) => ({ kind: 'Task', text: t.title, sub: `${wsOf(t.ws).name} · ${member(t.owner).name} · ${STATUS_NAME[t.status]}`, go: () => openTask(t.id) })),
      ...S.risks.map((r) => ({ kind: 'Risk', text: r.title, sub: r.mitigation || '', go: () => { go('risks'); setTimeout(() => openRisk(r.id), 30); } })),
      ...S.decisions.map((d) => ({ kind: 'Decision', text: d.text, sub: U.fmt(U.parse(d.date)), go: () => go('decisions') })),
      ...S.questions.map((q) => ({ kind: 'Question', text: q.text, sub: q.answer || 'open', go: () => go('decisions') }))
    ];
    let sel = 0, shown = [], seq = 0;
    const paint = () => {
      out.innerHTML = shown.length ? shown.map((it, i) => `<div class="pal-item ${i === sel ? 'sel' : ''}" data-i="${i}"><span class="pal-kind ${it.kind.toLowerCase().replace(/\W+/g, '-')}">${it.kind}</span><div style="min-width:0;flex:1"><div class="pal-t">${esc(it.text)}</div>${it.sub ? `<div class="small muted pal-t">${esc(it.sub)}</div>` : ''}</div>${it.sim ? '<span class="tag-sim" title="Found by meaning">≈ similar</span>' : ''}</div>`).join('')
        : `<div class="pal-empty">${input.value.trim() ? 'Nothing found' : 'Search tasks, risks, decisions, questions and pages — by meaning, not just exact words.'}</div>`;
      out.querySelectorAll('[data-i]').forEach((el) => (el.onmousedown = (e) => { e.preventDefault(); pick(+el.dataset.i); }));
      const s = out.querySelector('.sel'); if (s) s.scrollIntoView({ block: 'nearest' });
    };
    const pick = (i) => { const it = shown[i]; if (!it) return; closePalette(); it.go(); };
    const askItem = (q) => ({ kind: 'Ask AI', text: q, sub: 'Answer from everything in this project', go: () => askOpen(q, true) });
    const withAsk = (list, q) => { if (q.length < 3) return list; const question = /\?$|^(what|who|whom|when|where|why|how|which|is|are|can|could|should|do|does|did|list|show|summari[sz]e|write|draft|add|create|make|tell|explain|give)\b/i.test(q); return question ? [askItem(q), ...list.slice(0, 9)] : [...list.slice(0, 9), askItem(q)]; };
    const update = debounce(async () => {
      const my = ++seq, q = input.value.trim();
      if (!q) { shown = []; paint(); return; }
      const lex = all.map((x) => ({ x, l: Smart.lexScore(q, x.text) })).filter((r) => r.l >= 0.5).sort((a, b) => b.l - a.l);
      shown = withAsk(lex.slice(0, 10).map((r) => r.x), q); sel = 0; paint();
      if (!Embed.ready() || q.length < 3) return;
      const [qv] = await Embed.embed([q]);
      const vs = await Embed.embed(all.map((x) => x.text));
      if (my !== seq) return;
      const lexMap = new Map(lex.map((r) => [r.x, r.l]));
      const scored = all.map((x, i) => { const s = Embed.sim(qv, vs[i]), l = lexMap.get(x) || 0; return { x, s, l, score: 0.55 * s + 0.45 * l }; })
        .filter((r) => r.l >= 0.5 || r.s >= 0.3).sort((a, b) => b.score - a.score);
      const top = scored.length ? scored[0].score : 0;
      shown = withAsk(scored.filter((r) => r.score >= top * 0.6).slice(0, 10).map((r) => Object.assign({}, r.x, { sim: r.l < 0.34 })), q);
      sel = 0; paint();
    }, 120);
    input.oninput = update;
    input.onkeydown = (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(sel + 1, shown.length - 1); paint(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(sel - 1, 0); paint(); }
      else if (e.key === 'Enter') { e.preventDefault(); pick(sel); }
      else if (e.key === 'Escape') { e.preventDefault(); closePalette(); }
    };
    shown = []; paint();
    input.focus();
  }
  function closePalette() { pal.classList.remove('open'); }
  pal.addEventListener('mousedown', (e) => { if (e.target === pal) closePalette(); });

  // ================================================================== chrome: drawer, toast, segment, router
  const $main = document.getElementById('main');
  const drawer = document.getElementById('drawer'), backdrop = document.getElementById('drawer-backdrop');
  function openDrawer(title, html, mount) {
    document.getElementById('drawer-title').textContent = title;
    const body = document.getElementById('drawer-body');
    body.innerHTML = html;
    drawer.classList.add('open'); backdrop.classList.add('open'); drawer.setAttribute('aria-hidden', 'false');
    body.querySelectorAll('[data-close]').forEach((b) => (b.onclick = closeDrawer));
    mount && mount(body);
  }
  function closeDrawer() { drawer.classList.remove('open'); backdrop.classList.remove('open'); drawer.setAttribute('aria-hidden', 'true'); }
  backdrop.onclick = closeDrawer;
  document.getElementById('drawer-close').onclick = closeDrawer;

  function toast(html, action) {
    const box = document.getElementById('toasts');
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `<span>${html}</span>`;
    if (action) { const b = document.createElement('button'); b.textContent = action.label; b.onclick = () => { action.fn(); el.remove(); }; el.appendChild(b); }
    box.appendChild(el);
    setTimeout(() => el.remove(), action ? 6000 : 3200);
  }
  function segment(el, onChange) {
    el.querySelectorAll('button').forEach((b) => (b.onclick = () => { el.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); onChange(b.dataset.v); }));
  }
  function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

  function route() {
    const h = location.hash.slice(1) || 'home';
    const [view, qs] = h.split('?');
    return { view: views[view] ? view : 'home', params: Object.fromEntries(new URLSearchParams(qs || '')) };
  }
  function go(h) { if (location.hash.slice(1) === h) render(); else location.hash = h; }
  function badge(view, n, cls, title) {
    const a = document.querySelector(`#nav a[data-view=${view}]`); if (!a) return;
    const old = a.querySelector('.badge'); if (old) old.remove();
    if (n) a.insertAdjacentHTML('beforeend', `<span class="badge ${cls}" title="${title}">${n}</span>`);
  }
  function render() {
    const { view, params } = route();
    const y = window.scrollY;
    $main.innerHTML = views[view](params);
    views[view].mount && views[view].mount($main, params);
    applyFolds($main);
    if (render.last === view) window.scrollTo(0, y);
    render.last = view;
    document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.view === view));
    badge('board', S.tasks.filter((t) => t.status === 'blocked').length, '', 'Blocked tasks');
    badge('decisions', S.questions.filter((q) => !q.answer).length, 'amber', 'Open questions');
    paintMore();
  }
  // Phones: the bottom tab bar shows the main pages; "More" opens a sheet with the rest.
  const $more = document.getElementById('nav-more'), $moreSheet = document.getElementById('more-sheet');
  function paintMore() {
    const secs = [...document.querySelectorAll('#nav a.sec')];
    $more.classList.toggle('active', secs.some((a) => a.classList.contains('active')));
    const n = secs.reduce((sum, a) => sum + (+((a.querySelector('.badge') || {}).textContent) || 0), 0);
    const old = $more.querySelector('.badge'); if (old) old.remove();
    if (n) $more.insertAdjacentHTML('beforeend', `<span class="badge amber">${n}</span>`);
    if (document.body.classList.contains('more-open')) document.getElementById('more-grid').innerHTML = secs.map((a) => a.outerHTML).join('');
  }
  function moreOpen(open) {
    document.body.classList.toggle('more-open', open);
    $more.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) paintMore();
  }
  $more.onclick = () => moreOpen(!document.body.classList.contains('more-open'));
  $moreSheet.onclick = (e) => { if (e.target === $moreSheet || e.target.closest('a')) moreOpen(false); };
  function renderChrome() {
    const sel = document.getElementById('project-switch');
    sel.innerHTML = IDX.list.map((p) => `<option value="${p.id}" ${p.id === IDX.current ? 'selected' : ''}>${esc(p.id === IDX.current ? S.settings.projectName : p.name)}</option>`).join('') + '<option value="__new">＋ New project…</option>';
    document.title = S.settings.projectName + ' · ' + APP_NAME;
  }
  document.getElementById('project-switch').onchange = (e) => {
    const v = e.target.value;
    if (v === '__new') { e.target.value = IDX.current; openNewProject(); } else switchProject(v);
  };

  // ================================================================== projects
  /** Forget per-page choices (filters, open report…) that belong to the previous project. */
  function resetUi() {
    if (askUi.busy) AI.stop();
    askUi.msgs = []; askUi.busy = false;
    if (askUi.open) setTimeout(askPaint, 0);
    planUi.phase = null; planUi.open = null;
    Object.assign(boardFilter, { ws: '', owner: '', q: '', phase: null, due: '', showAll: {} });
    rep.current = null; rep.target = '';
    ci.member = '';
    riskFilter.cell = null;
    obUi.member = ''; obUi.pick = null; obUi.choosing = false;
  }
  function switchProject(id) {
    if (id === IDX.current || !IDX.list.some((p) => p.id === id)) return;
    save();
    IDX.current = id;
    S = loadProject(id) || blankState(curEntry().name);
    save();
    resetUi(); closeDrawer(); renderChrome();
    if (location.hash.slice(1) === 'home') render(); else location.hash = 'home';
    if (Embed.ready()) { Embed.warm([...new Set(Object.values(pools).flatMap((f) => f()))]); Embed.warm(protos().flatMap((p) => p.texts)); }
    toast(`Opened <b>${esc(S.settings.projectName)}</b>`);
    paintShare(); if (shareCfg()) shareSoon(800);
  }
  function createProject(name, template) {
    const id = 'p_' + uid();
    const state = freshFor(template, name);
    IDX.list.push({ id, name });
    try { localStorage.setItem(pkey(id), JSON.stringify(state)); } catch (e) { toast('Could not save — browser storage is full'); return; }
    saveIndex();
    switchProject(id);
  }
  function deleteProject(id) {
    const p = IDX.list.find((x) => x.id === id); if (!p || IDX.list.length < 2) return;
    const name = id === IDX.current ? S.settings.projectName : p.name;
    if (!confirm(`Delete the project “${name}” and everything in it from this browser? This can’t be undone — export a backup first if you need it.`)) return;
    if (id === IDX.current) switchProject(IDX.list.find((x) => x.id !== id).id);
    IDX.list = IDX.list.filter((x) => x.id !== id);
    try { localStorage.removeItem(pkey(id)); } catch (e) {}
    setShareCfg(null, id);
    saveIndex(); renderChrome(); render();
    toast(`Deleted “${esc(name)}”`);
  }
  function openNewProject() {
    openDrawer('New project', `
      <div class="field"><label for="np-name">Project name</label><input class="input big" id="np-name" placeholder="e.g. Clinic booking app"></div>
      <div class="field"><span class="label">Start from</span><div class="rtype">
        <label><input type="radio" name="np-tpl" value="blank" checked><div><b>Blank project</b><span>Just you as PM, four workstreams and no tasks. Add the team and tasks as you go.</span></div></label>
        <label><input type="radio" name="np-tpl" value="minzo"><div><b>Copy of the Minzo Health plan</b><span>All its tasks, roles, checklist, risks and onboarding guides, as a starting point you can edit.</span></div></label>
      </div></div>
      <p class="small muted">Each project keeps its own team, tasks, check-ins and reports. Switch between projects from the menu at the top left.</p>
      <div class="drawer-actions"><button class="btn primary" id="np-go">Create project</button><button class="btn ghost" data-close>Cancel</button></div>`, (root) => {
      const name = root.querySelector('#np-name');
      const go = () => { const v = name.value.trim(); if (!v) { name.focus(); return; } closeDrawer(); createProject(v, root.querySelector('[name=np-tpl]:checked').value); };
      root.querySelector('#np-go').onclick = go;
      name.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      setTimeout(() => name.focus(), 60);
    });
  }
  window.addEventListener('hashchange', () => { moreOpen(false); closeDrawer(); closePalette(); render.last = null; render(); $main.focus({ preventScroll: true }); window.scrollTo(0, 0); });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); pal.classList.contains('open') ? closePalette() : openPalette(); return; }
    if (e.target.closest('input, textarea, select, [contenteditable]')) { if (e.key === 'Escape' && !pal.classList.contains('open')) e.target.blur(); return; }
    if (e.key === 'Escape') { if (document.body.classList.contains('more-open')) moreOpen(false); else if (drawer.classList.contains('open') || pal.classList.contains('open')) { closeDrawer(); closePalette(); } else askClose(); }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'n') { e.preventDefault(); openTask(null); }
    if (e.key === 'a') { e.preventDefault(); askOpen(); }
    if (e.key === 'i' || e.key === '?') { e.preventDefault(); openGuide(); }
    if (e.key === '/') { const q = document.getElementById('qa'); e.preventDefault(); if (q) q.focus(); else { go('board'); setTimeout(() => document.getElementById('qa').focus(), 50); } }
  });
  document.getElementById('search-btn').onclick = openPalette;
  document.getElementById('guide-btn').onclick = () => openGuide();
  document.querySelectorAll('.view-seg button').forEach((b) => (b.onclick = () => { setView(b.dataset.v); moreOpen(false); }));
  paintView();


  // ================================================================== team sharing (the project as a file in a GitHub repository)
  // What is shared is the whole project except this person's own screen choices (S.ui). The set-up, and a copy of the
  // project as it was at the last sync (needed to tell who changed what), stay in this browser beside the project.
  const skey = (id) => 'pm.share.' + id;
  const DEFAULT_SHARE = { repo: 'supportminzoafrica/pmdata', path: 'pm/minzo-health.json' };
  const DEFAULT_PROXY = ''; // set to your Vercel URL (e.g. https://pmreports-sync.vercel.app) so teammates need zero setup
  Share.setDefaultProxy(DEFAULT_PROXY, DEFAULT_SHARE.repo);
  const SHARE_OPTOUT_KEY = 'pm.share.optout.minzo';
  const minzoUntouched = (s) => s && !(s.checkins || []).length && !(s.reports || []).length && !s.settings.startDate && !(s.tasks || []).some((t) => t.status !== 'todo');
  function ensureDefaultShare() {
    if (!IDX.list.some((p) => p.id === 'minzo')) return;
    if (shareCfg('minzo') || sharedHere(DEFAULT_SHARE)) return;
    try { if (localStorage.getItem(SHARE_OPTOUT_KEY)) return; } catch (e) {}
    const cur = IDX.current === 'minzo' ? S : loadProject('minzo');
    if (hadMinzo && !minzoUntouched(cur)) return;
    setShareCfg({ repo: DEFAULT_SHARE.repo, path: DEFAULT_SHARE.path, sha: '', at: 0 }, 'minzo');
  }
  const lsJson = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const shareCfg = (id = IDX.current) => lsJson(skey(id));
  function setShareCfg(c, id = IDX.current) {
    try { if (c) localStorage.setItem(skey(id), JSON.stringify(c)); else { localStorage.removeItem(skey(id)); localStorage.removeItem(skey(id) + '.base'); } } catch (e) {}
  }
  const shareBase = (id) => lsJson(skey(id) + '.base');
  const setShareBase = (id, state) => { try { localStorage.setItem(skey(id) + '.base', JSON.stringify(state)); } catch (e) { toast('Could not save — browser storage is full'); } };
  const sharedPart = (state) => { const o = Object.assign({}, state); delete o.ui; return o; };
  const shareUi = { busy: false, again: false, applying: false, timer: null, last: 0, etag: {}, state: '', msg: '', askedPass: false };
  const shareFile = (c) => `${c.repo}/${c.path}`;
  const shareSlug = () => (S.settings.projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project');
  const inviteLink = (c) => location.origin + location.pathname + '#join=' + encodeURI(shareFile(c));
  /** Other people's changes replace the project in memory, so they wait while a form is open or being typed in. */
  const shareIdle = () => !drawer.classList.contains('open') && !pal.classList.contains('open') && !askUi.busy
    && !(document.activeElement && document.activeElement.closest && document.activeElement.closest('input, textarea, select, [contenteditable]'));

  function paintShare(state, msg) {
    const c = shareCfg();
    if (state !== undefined) { shareUi.state = state; shareUi.msg = msg || ''; }
    const text = !c ? '' : shareUi.state === 'syncing' ? 'Shared · saving…' : shareUi.state === 'offline' ? 'Shared · offline, will catch up'
      : shareUi.state === 'error' ? 'Shared · not saving' : shareUi.state === 'waiting' ? 'Shared · updates waiting' : 'Shared · up to date';
    const el = document.getElementById('share-status');
    if (el) {
      el.hidden = !c;
      el.className = 'smart-status share-status ' + (shareUi.state === 'error' ? 'error' : shareUi.state === 'ok' || !shareUi.state ? 'ready' : 'loading');
      el.querySelector('.txt').textContent = text; el.title = shareUi.msg || 'Team sharing: open its settings';
    }
    const line = document.getElementById('s-share-state');
    if (line && c) line.textContent = shareUi.state === 'error' ? '✗ ' + shareUi.msg : shareUi.state === 'syncing' ? 'Saving…' : shareUi.state === 'offline' ? 'Offline: changes are kept here and sent when you are back online'
      : shareUi.state === 'waiting' ? 'Your team has changes; they appear when you finish typing' : c.at ? '✓ In step with the file · checked ' + U.ago(c.at) : '';
  }
  function shareSoon(ms = 800) { clearTimeout(shareUi.timer); shareUi.timer = setTimeout(shareSync, ms); }
  /** Called on every save: send the change shortly (a pause, so a burst of edits goes as one). */
  function shareTouch() { if (!shareUi.applying && shareCfg()) shareSoon(); }

  /** Read the shared file, merge it with this browser's changes, show what others changed, save what is new here. */
  async function shareSync(opts) {
    const manual = !!(opts && opts.manual);
    const id = IDX.current, c = shareCfg(id);
    if (!c) return;
    if (shareUi.busy) { shareUi.again = true; return; }
    if (navigator.onLine === false) { paintShare('offline'); return; }
    shareUi.busy = true; shareUi.last = Date.now(); paintShare('syncing');
    try {
      for (let tries = 0; tries < 4; tries++) {
        const r = await Share.read(c, c.sha ? shareUi.etag[id] : '');
        if (IDX.current !== id) return;
        const base = shareBase(id);
        let remote = null;
        if (r.unchanged) remote = base;
        else if (!r.missing) {
          let parsed = null; try { parsed = upgrade(JSON.parse(r.text)); } catch (e) {}
          if (!parsed) throw new Error('The shared file can’t be read as a project. If the app was updated, reload this page.');
          remote = sharedPart(parsed);
        }
        const mine = sharedPart(S);
        const merged = !remote ? mine : base ? Share.merge3(base, mine, remote) : remote;
        const fromOthers = !Share.same(merged, mine);
        if (fromOthers) {
          if (!shareIdle()) { paintShare('waiting'); shareSoon(5000); return; }
          const ui = S.ui;
          S = Object.assign({}, merged); if (ui) S.ui = ui;
          shareUi.applying = true; try { save(); } finally { shareUi.applying = false; }
          if (rep.current) rep.current = S.reports.find((x) => x.id === rep.current.id) || null;
        }
        if (remote && Share.same(merged, remote)) { c.sha = r.sha || c.sha; if (r.etag) shareUi.etag[id] = r.etag; } // remember this version only once it has been taken in
        else {
          const w = await Share.write(c, JSON.stringify(merged, null, 1), r.missing ? '' : (r.sha || c.sha), `pm: update ${merged.settings.projectName}`);
          if (w.conflict) { shareUi.etag[id] = ''; continue; } // someone saved in the same moment: read theirs and merge again
          c.sha = w.sha; shareUi.etag[id] = '';
        }
        setShareBase(id, merged); c.at = Date.now(); setShareCfg(c, id);
        if (IDX.current === id && fromOthers) { render(); renderChrome(); if (base) toast('Updated with your team’s changes'); }
        paintShare('ok');
        return;
      }
      throw new Error('Several people are saving at once. It will try again in a moment.');
    } catch (e) {
      paintShare('error', e.message);
      if (e.code === 'PASSCODE' && !shareUi.askedPass && !drawer.classList.contains('open')) {
        shareUi.askedPass = true;
        openPasscodePrompt();
      } else if (manual) toast(esc(e.message));
    } finally {
      shareUi.busy = false;
      if (shareUi.again) { shareUi.again = false; shareSoon(1500); }
    }
  }
  /** Add a shared project to this browser as its own project, exactly as it is in the file. */
  function shareJoin(c, r) {
    let state = null; try { state = upgrade(JSON.parse(r.text)); } catch (e) {}
    if (!state) { toast('That file isn’t a project from this app'); return false; }
    const id = 'p_' + uid();
    try { localStorage.setItem(pkey(id), JSON.stringify(state)); } catch (e) { toast('Could not save — browser storage is full'); return false; }
    IDX.list.push({ id, name: state.settings.projectName });
    setShareCfg({ repo: c.repo, path: c.path, sha: r.sha, at: Date.now() }, id);
    setShareBase(id, sharedPart(state));
    saveIndex();
    switchProject(id);
    return true;
  }
  function openPasscodePrompt() {
    openDrawer('Team passcode', `
      <p>Enter the shared team passcode once for this browser so your changes save automatically to the team file.</p>
      <div class="field"><label for="sp-code">Team passcode</label><input class="input" type="password" id="sp-code" placeholder="Enter team passcode" autocomplete="off"></div>
      <div class="drawer-actions"><button class="btn primary" id="sp-save">Save &amp; sync</button><button class="btn ghost" data-close>View only</button></div>`, (root) => {
      const inp = root.querySelector('#sp-code'), go = root.querySelector('#sp-save');
      const submit = async () => {
        const v = inp.value.trim(); if (!v) { inp.focus(); return; }
        go.disabled = true; go.textContent = 'Checking…';
        try {
          await Share.verifyPasscode(v);
          Share.setPasscode(v);
          closeDrawer();
          await shareSync({ manual: true });
          if (route().view === 'settings') render();
          toast('Passcode saved — syncing automatically');
        } catch (e) { toast(esc(e.message)); go.disabled = false; go.textContent = 'Save & sync'; inp.focus(); }
      };
      go.onclick = submit;
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
      setTimeout(() => inp.focus(), 60);
    });
  }
  const sharedHere = (c) => IDX.list.find((p) => { const x = shareCfg(p.id); return x && x.repo.toLowerCase() === c.repo.toLowerCase() && x.path === c.path; });

  function shareCard() {
    const c = shareCfg(), proxy = Share.activeProxy(c || { repo: DEFAULT_SHARE.repo }), hasPass = !!Share.passcode();
    const proxyBox = `<div class="field"><label for="s-share-proxy">Sync service URL <span class="hint">optional — lets teammates save with a team passcode instead of GitHub tokens</span></label>
      <div class="row"><input class="input" id="s-share-proxy" value="${esc(Share.proxyUrl())}" placeholder="https://your-sync-service.example.com" autocomplete="off"><button class="btn sm" type="button" id="s-share-proxy-save">Save URL</button></div></div>`;
    if (!c) return `<div class="card" id="s-share"><h2>Team sharing</h2>
      <p class="muted">Keep this project in a file in a GitHub repository, so everyone sees the same plan. Each person’s changes are saved to the file in about a second and reach the others within seconds.</p>
      <div class="field"><label for="s-share-repo">Repository <span class="hint">owner/name, or its link</span></label><input class="input" id="s-share-repo" placeholder="e.g. ${esc(DEFAULT_SHARE.repo)}" autocomplete="off"></div>
      <div class="field"><label for="s-share-path">File</label><input class="input" id="s-share-path" value="pm/${esc(shareSlug())}.json" autocomplete="off"></div>
      <div class="row"><button class="btn primary sm" id="s-share-start">Start sharing</button></div>
      ${DEFAULT_PROXY ? `<details class="mt"><summary class="small muted">Sync service URL</summary>${proxyBox}</details>` : proxyBox}
      <p class="small muted mt">Use a <b>private</b> repository (or protect edits with the Vercel sync service passcode): anyone who can see the repository can read the project.</p>
    </div>`;
    const canSave = proxy ? hasPass : !!GH.token();
    const warn = canSave ? '' : proxy
      ? '<p class="notice">You can see the project, but your changes are not being saved yet: enter the team passcode below.</p>'
      : '<p class="notice">You can see the project, but your changes are not being saved for others: add a GitHub token in the GitHub card above (or connect a Vercel sync service below).</p>';
    return `<div class="card" id="s-share"><h2>Team sharing <span class="pill green">On</span></h2>
      <p class="muted">This project is kept in <a href="https://github.com/${esc(c.repo)}/blob/HEAD/${esc(encodeURI(c.path))}" target="_blank" rel="noopener">${esc(shareFile(c))}</a>. Changes made here are saved there in about a second, and other people’s changes appear here within seconds.</p>
      ${warn}
      ${proxy ? `<div class="field"><label for="s-share-pass">Team passcode <span class="hint">${hasPass ? 'saved in this browser' : 'entered once per browser'}</span></label>
        <div class="row"><input class="input" type="password" id="s-share-pass" value="${esc(Share.passcode())}" placeholder="Enter team passcode" autocomplete="off"><button class="btn primary sm" type="button" id="s-share-pass-save">Save passcode</button></div></div>` : ''}
      <div class="row"><button class="btn sm" id="s-share-link">Copy invite link</button><button class="btn sm" id="s-share-now">⟳ Sync now</button></div>
      <p class="small muted mt" id="s-share-state"></p>
      <p class="small muted">${proxy ? 'Teammates only need the site link and the team passcode — no GitHub tokens required.' : 'Send the invite link to your team. It opens this project in their browser; they need a GitHub token that can reach the repository.'}</p>
      ${DEFAULT_PROXY ? `<details class="mt"><summary class="small muted">Sync service URL</summary>${proxyBox}</details>` : `<div class="mt">${proxyBox}</div>`}
      <div class="row mt"><button class="btn ghost sm" id="s-share-stop">Stop sharing in this browser</button></div>
    </div>`;
  }
  function bindShare(root) {
    if (!root) return;
    const $ = (q) => root.querySelector(q);
    paintShare();
    const pSave = $('#s-share-proxy-save');
    if (pSave) pSave.onclick = () => {
      Share.setProxyUrl($('#s-share-proxy').value);
      shareUi.askedPass = false;
      render();
      if (shareCfg()) shareSoon(200);
      toast(Share.proxyUrl() ? 'Sync service URL saved' : 'Sync service URL cleared');
    };
    const passSave = $('#s-share-pass-save');
    if (passSave) passSave.onclick = async () => {
      const val = $('#s-share-pass').value.trim();
      if (!val) { Share.setPasscode(''); render(); toast('Team passcode cleared'); return; }
      const label = passSave.textContent; passSave.disabled = true; passSave.textContent = 'Checking…';
      try {
        await Share.verifyPasscode(val);
        Share.setPasscode(val);
        shareUi.askedPass = false;
        await shareSync({ manual: true });
        render();
        toast('Team passcode saved — syncing automatically');
      } catch (e) { toast(esc(e.message)); passSave.disabled = false; passSave.textContent = label; }
    };
    const start = $('#s-share-start');
    if (start) start.onclick = async () => {
      const repo = GH.repoPath($('#s-share-repo').value);
      let path = $('#s-share-path').value.trim().replace(/^\/+/, '');
      if (!repo) { toast('Type the repository as owner/name, or paste its link'); $('#s-share-repo').focus(); return; }
      if (!path) { toast('Give the file a name'); return; }
      if (!/\.json$/i.test(path)) path += '.json';
      if (!GH.token() && !Share.activeProxy({ repo })) { toast('Add a GitHub token (or a Vercel sync service URL) first'); return; }
      const c = { repo, path }, label = start.textContent;
      start.disabled = true; start.textContent = 'Checking…';
      try {
        const info = await Share.repo(repo);
        if (!info.viaProxy && !info.private && !confirm(`“${repo}” is a public repository, so anyone on the internet could read this project. Share it there anyway?`)) return;
        const r = await Share.read(c);
        if (!r.missing) {
          const there = sharedHere(c);
          if (there) { toast('That shared project is already in this browser'); switchProject(there.id); return; }
          if (confirm('A shared project is already saved in that file. Open it here as a separate project? (This project stays as it is; to share this one too, choose another file name.)')) shareJoin(c, r);
          return;
        }
        if (IDX.current === 'minzo') { try { localStorage.removeItem(SHARE_OPTOUT_KEY); } catch (e) {} }
        setShareCfg({ repo, path, sha: '', at: 0 });
        await shareSync({ manual: true });
        if (shareUi.state === 'error') setShareCfg(null); else { log('🔗 Team sharing turned on'); toast('Sharing is on. Copy the invite link for your team.'); }
        render(); paintShare();
      } catch (e) { toast(esc(e.message)); }
      finally { start.disabled = false; start.textContent = label; }
    };
    const link = $('#s-share-link');
    if (link) link.onclick = async () => {
      const p = Share.proxyUrl();
      const u = inviteLink(shareCfg()) + (p && p !== DEFAULT_PROXY ? '&sync=' + encodeURIComponent(p) : '');
      if (await copy(u)) toast('Invite link copied'); else prompt('Copy this link:', u);
    };
    const now = $('#s-share-now'); if (now) now.onclick = async () => { await shareSync({ manual: true }); if (shareUi.state === 'ok') toast('In step with the shared file'); };
    const stop = $('#s-share-stop');
    if (stop) stop.onclick = () => {
      if (!confirm('Stop sharing this project in this browser? It stays here as your own copy, and the shared file and everyone else are not affected.')) return;
      if (IDX.current === 'minzo') { try { localStorage.setItem(SHARE_OPTOUT_KEY, '1'); } catch (e) {} }
      setShareCfg(null); paintShare(''); render(); toast('Sharing stopped in this browser');
    };
  }
  /** An invite link (#join=owner/repo/path/to/file.json) opens the shared project here. */
  function openJoin(repo, path) {
    const c = { repo, path }, there = sharedHere(c), proxy = Share.activeProxy(c);
    if (there) { if (there.id !== IDX.current) switchProject(there.id); else toast('You already have this shared project open'); return; }
    openDrawer('Join a shared project', `
      <p>You’ve been invited to a project kept in <b>${esc(shareFile(c))}</b> on GitHub. Joining adds it to your projects here and keeps it in step with everyone else.</p>
      ${proxy ? (Share.passcode() ? '<p class="small muted">Your saved team passcode will be used.</p>' : `<div class="field"><label for="j-pass">Team passcode <span class="hint">optional for viewing</span></label><input class="input" type="password" id="j-pass" placeholder="Enter team passcode" autocomplete="off">
        <span class="small muted">Entered once in this browser so your edits save automatically for the team.</span></div>`)
      : GH.token() ? '<p class="small muted">Your saved GitHub token will be used.</p>' : `<div class="field"><label for="j-token">Your GitHub token</label><input class="input" type="password" id="j-token" placeholder="github_pat_…" autocomplete="off">
        <span class="small muted">Create a <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">fine-grained token</a> limited to that repository, with <i>Contents: read and write</i>. It is stored only in this browser. Without one you can only look at a public project.</span></div>`}
      <div class="drawer-actions"><button class="btn primary" id="j-go">Join project</button><button class="btn ghost" data-close>Not now</button></div>`, (root) => {
      const go = root.querySelector('#j-go');
      go.onclick = async () => {
        const p = root.querySelector('#j-pass'); if (p && p.value.trim()) Share.setPasscode(p.value.trim());
        const t = root.querySelector('#j-token'); if (t && t.value.trim()) GH.setToken(t.value.trim());
        go.disabled = true; go.textContent = 'Opening…';
        try {
          if (p && p.value.trim()) await Share.verifyPasscode(p.value.trim());
          const r = await Share.read(c);
          if (r.missing) throw new Error('There is no project file there yet. Ask whoever invited you to check the link.');
          closeDrawer();
          if (shareJoin(c, r)) toast('Joined: this project now stays in step with your team');
        } catch (e) { toast(esc(e.message)); go.disabled = false; go.textContent = 'Join project'; }
      };
    });
  }
  function checkJoin() {
    const m = location.hash.match(/^#join=([\w.-]+\/[\w.-]+)\/(.+?)(?:&sync=([^&]+))?$/);
    if (!m) return;
    if (m[3]) Share.setProxyUrl(decodeURIComponent(m[3]));
    history.replaceState(null, '', location.pathname + location.search + '#home');
    setTimeout(() => openJoin(m[1], decodeURI(m[2])), 50);
  }
  window.addEventListener('hashchange', checkJoin);
  window.addEventListener('storage', (e) => {
    if (e.key !== pkey(IDX.current) || !e.newValue || !shareIdle()) return;
    const next = loadProject(IDX.current); if (!next) return;
    const ui = S.ui; S = next; if (ui) S.ui = ui;
    renderChrome(); render();
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && shareCfg()) shareSoon(200); });
  window.addEventListener('online', () => { if (shareCfg()) shareSoon(500); });
  // Look for other people's changes every few seconds while the page is in view (ETag 304 responses don't use GitHub's rate limit).
  setInterval(() => { const c = shareCfg(); if (c && document.visibilityState === 'visible' && Date.now() - shareUi.last > (GH.token() || Share.activeProxy(c) ? 8000 : 15000)) shareSync(); }, 5000);
  document.getElementById('share-status').onclick = () => settingsCard('s-share');

  // ================================================================== smart status
  function paintSmart(st) {
    const el = document.getElementById('smart-status');
    el.className = 'smart-status ' + st.status;
    el.querySelector('.txt').textContent = st.status === 'ready' ? 'Smart suggestions on' : st.status === 'loading' ? `Loading smart suggestions… ${Math.round(st.progress * 100)}%` : st.status === 'error' ? 'Smart suggestions unavailable' : 'Smart suggestions off';
    el.querySelector('.bar i').style.width = Math.round(st.progress * 100) + '%';
  }
  Embed.onChange(paintSmart);
  function startSmart() {
    Embed.start().then((ok) => {
      if (!ok) return;
      Embed.warm([...new Set(Object.values(pools).flatMap((f) => f()))]);
      Embed.warm(protos().flatMap((p) => p.texts));
      if (route().view === 'settings') render();
      autoReport();
    });
  }

  // ================================================================== boot
  window.PMApp = { suggestWs, suggestSection, state: () => S, projects: () => IDX, render, syncGitHub, switchProject, createProject }; // handy for debugging in the console
  save(); // makes sure the project index exists (and finishes moving old single-project data)
  renderChrome();
  render();
  paintSmart(Embed.state());
  if (S.settings.smart) startSmart();
  setTimeout(autoReport, 1500);
  setInterval(autoReport, 60 * 60 * 1000);
  ensureDefaultShare(); paintShare(); checkJoin(); if (shareCfg()) shareSoon(200);
  // quietly refresh GitHub status at most every 30 minutes
  if (S.tasks.some((t) => t.gh) && (!S.settings.lastSync || Date.now() - S.settings.lastSync > 30 * 60 * 1000)) setTimeout(() => syncGitHub({ quiet: true }), 4000);
})();
