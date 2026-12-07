/* Report generation. Every report is built from what's on the board, the check-ins, the risk log
   and the decisions log, so there's nothing extra to fill in. Output is Markdown (GitHub-friendly). */
(function () {
  const RAG = {
    green: { icon: '🟢', label: 'On track' },
    amber: { icon: '🟡', label: 'Needs attention' },
    red: { icon: '🔴', label: 'At risk' }
  };
  const LV = ['', 'Low', 'Medium', 'High'];
  const plural = (n, w, p) => n + ' ' + (n === 1 ? w : (p || w + 's'));

  function helpers(S) {
    const member = (id) => id === 'team' ? { id: 'team', name: 'Whole team' } : (S.team.find((m) => m.id === id) || { id: '', name: 'Unassigned' });
    const ws = (id) => S.workstreams.find((w) => w.id === id) || { id: '', name: 'No workstream', leads: [] };
    const lead = (w) => w.ownerLabel || (w.leads || []).map((id) => member(id).name).join(', ');
    const phase = (id) => (S.phases || []).find((p) => p.id === id) || { id: '', name: 'Unplanned' };
    return { member, ws, lead, phase };
  }

  function lines(text) {
    return String(text || '').split('\n').map((l) => l.replace(/^[-•*]\s*/, '').trim()).filter(Boolean);
  }

  const riskScore = (r) => (r.likelihood || 1) * (r.impact || 1);
  /** Tasks in the current phase (MVP by default); later-phase ideas don't count against progress. */
  const scoped = (S) => S.tasks.filter((t) => !t.phase || !S.settings.currentPhase || t.phase === S.settings.currentPhase);
  /** 'owner/repo#12' style reference for a linked issue or PR. */
  function ghRef(t) {
    const m = String(t.gh || '').match(/github\.com\/([\w.-]+\/[\w.-]+)\/(issues|pull)\/(\d+)/i);
    if (!m) return '';
    return ` [${m[2] === 'pull' ? 'PR ' : ''}#${m[3]}](https://github.com/${m[1]}/${m[2]}/${m[3]})`;
  }

  function progressAt(tasks, ts) {
    const existing = tasks.filter((t) => (t.created || 0) <= ts);
    if (!existing.length) return 0;
    const done = existing.filter((t) => t.status === 'done' && t.doneAt && t.doneAt <= ts).length;
    return Math.round((100 * done) / existing.length);
  }

  /** Health of one workstream (or the whole project when wsId is null). */
  function health(S, wsId, asOf) {
    const today = asOf || U.today();
    const tasks = scoped(S).filter((t) => !wsId || t.ws === wsId);
    const blocked = tasks.filter((t) => t.status === 'blocked');
    const overdue = tasks.filter((t) => t.status !== 'done' && t.due && t.due < today);
    const risks = S.risks.filter((r) => r.status !== 'closed' && (!wsId || r.ws === wsId));
    const highRisks = risks.filter((r) => riskScore(r) >= 6);
    const reasons = [];
    if (blocked.length) reasons.push(plural(blocked.length, 'blocked task'));
    if (overdue.length) reasons.push(plural(overdue.length, 'overdue task'));
    if (highRisks.length) reasons.push(plural(highRisks.length, 'high risk'));
    const medRisks = risks.filter((r) => riskScore(r) >= 4 && riskScore(r) < 6);
    if (medRisks.length) reasons.push(plural(medRisks.length, 'medium risk'));
    let rag = 'green';
    if (blocked.length + overdue.length >= 3 || highRisks.length >= 2 || (highRisks.length && blocked.length)) rag = 'red';
    else if (blocked.length || overdue.length || highRisks.length || risks.some((r) => riskScore(r) >= 4)) rag = 'amber';
    const done = tasks.filter((t) => t.status === 'done').length;
    return { rag, reasons, blocked, overdue, risks, highRisks, done, total: tasks.length, pct: tasks.length ? Math.round((100 * done) / tasks.length) : 0 };
  }

  function overallRag(S) {
    const hs = S.workstreams.map((w) => health(S, w.id).rag);
    const reds = hs.filter((h) => h === 'red').length;
    if (reds >= 2) return 'red';
    if (reds || hs.includes('amber')) return 'amber';
    return 'green';
  }

  function period(kind, from, to) {
    const now = new Date();
    let start, end, label;
    if (kind === 'last') {
      start = U.addDays(U.startOfWeek(now), -7); end = U.endOfDay(U.addDays(start, 6));
    } else if (kind === 'two') {
      start = U.addDays(U.startOfWeek(now), -7); end = U.endOfDay(U.addDays(start, 13));
    } else if (kind === 'all') {
      start = new Date(2000, 0, 1); end = U.endOfDay(now); label = 'All time to ' + U.fmt(now, { day: 'numeric', month: 'short', year: 'numeric' });
    } else if (kind === 'custom' && from && to) {
      start = U.parse(from); end = U.endOfDay(U.parse(to));
    } else {
      start = U.startOfWeek(now); end = U.endOfDay(U.addDays(start, 6));
    }
    label = label || U.fmt(start, { weekday: 'short', day: 'numeric', month: 'short' }) + ' – ' + U.fmt(end, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    return { kind, start: start.getTime(), end: end.getTime(), startIso: U.iso(start), endIso: U.iso(end), label };
  }

  function inPeriod(ts, p) { return ts && ts >= p.start && ts <= p.end; }
  function isoInPeriod(d, p) { return d && d >= p.startIso && d <= p.endIso; }

  function narrative(S, p, tasks, h, opts = {}) {
    const asOf = Math.min(Date.now(), p.end);
    const pctNow = progressAt(tasks, asOf);
    const pctBefore = progressAt(tasks, p.start - 1);
    const delta = pctNow - pctBefore;
    const doneN = tasks.filter((t) => inPeriod(t.doneAt, p) && t.status === 'done').length;
    const doing = tasks.filter((t) => t.status === 'doing').length;
    const out = [];
    out.push(`${opts.subject || 'Overall the project'} is **${pctNow}% complete**` +
      (delta > 0 ? ` (up ${delta} point${delta === 1 ? '' : 's'} this period)` : delta < 0 ? ` (down ${-delta} points as new work was added)` : '') + '.');
    out.push(doneN ? `**${plural(doneN, 'task')}** completed this period, with ${doing} in progress` + (h.blocked.length ? ` and **${h.blocked.length} blocked**.` : '.')
      : `No tasks were marked done this period; ${doing} in progress` + (h.blocked.length ? ` and **${h.blocked.length} blocked**.` : '.'));
    if (!opts.single) {
      const hs = S.workstreams.map((w) => ({ w, h: health(S, w.id) }));
      const good = hs.filter((x) => x.h.rag === 'green').map((x) => x.w.name);
      const bad = hs.filter((x) => x.h.rag !== 'green');
      if (good.length) out.push(`${good.join(', ')} ${good.length === 1 ? 'is' : 'are'} on track.`);
      if (bad.length) out.push(bad.map((x) => `${x.w.name} ${x.h.rag === 'red' ? 'is at risk' : 'needs attention'} (${x.h.reasons.join(', ') || 'open risks'})`).join('; ') + '.');
    }
    const top = h.risks.slice().sort((a, b) => riskScore(b) - riskScore(a))[0];
    if (top) out.push(`The biggest open risk is “${top.title}” (score ${riskScore(top)}/9).`);
    const st = S.settings;
    if (!st.startDate && !opts.single) out.push('The project hasn’t started yet — the plan is laid out in weeks and gets its dates once the start date is set.');
    else if (st.startDate && U.parse(st.startDate) > new Date() && !opts.single) out.push(`Work starts on **${U.fmtLong(U.parse(st.startDate))}**.`);
    if (st.launchDate && !opts.single) {
      const days = U.daysBetween(new Date(), U.parse(st.launchDate));
      out.push(days >= 0 ? `Target launch is in **${plural(days, 'day')}** (${U.fmtLong(U.parse(st.launchDate))}).` : `The target launch date (${U.fmtLong(U.parse(st.launchDate))}) has passed.`);
      if (st.startDate && days >= 0) {
        const total = U.daysBetween(U.parse(st.startDate), U.parse(st.launchDate));
        const elapsed = U.daysBetween(U.parse(st.startDate), new Date());
        if (total > 0 && elapsed > 0) {
          const expected = Math.min(100, Math.round((100 * elapsed) / total));
          if (pctNow + 15 < expected) out.push(`⚠️ Progress is behind the timeline — about ${expected}% would be expected by now.`);
          else if (pctNow >= expected) out.push('Progress is in line with or ahead of the timeline.');
        }
      }
    }
    return { text: out.join(' '), pctNow, delta, doneN };
  }

  async function themes(texts) {
    if (texts.length < 2 || !window.Smart) return [];
    try {
      const groups = await Smart.cluster(texts);
      return groups.filter((g) => g.items.length >= 2);
    } catch (e) { return []; }
  }

  function footer(S) {
    const r = (S.repos || []).find((x) => x.id === S.settings.reportRepo);
    const repo = ((r && r.url) || S.settings.repo || '').replace(/\/$/, '');
    return '\n---\n_Generated automatically by pm on ' + U.fmtLong(new Date()) + '_' + (repo ? ` · [${repo.replace(/^https?:\/\/github.com\//, '')}](${repo})` : '') + '\n';
  }

  // ------------------------------------------------------------------ weekly status
  async function weekly(S, p, opts = {}) {
    const { member, ws, lead } = helpers(S);
    const h = health(S, null);
    const tasks = scoped(S);
    const n = narrative(S, p, tasks, h, { subject: `Overall the ${helpers(S).phase(S.settings.currentPhase).name}` });
    const rag = RAG[overallRag(S)];
    const pm = S.team.find((m) => m.id === 'm_pm');
    let md = `# ${S.settings.projectName} — Weekly status report\n\n`;
    md += `**Period:** ${p.label}  \n**Prepared by:** ${pm ? pm.name.replace(/\s*\(PM\)/, '') + ' (PM)' : 'PM'}  \n**Overall status:** ${rag.icon} ${rag.label}\n\n`;
    md += `## Summary\n\n${n.text}\n\n`;
    if (opts.note && opts.note.trim()) md += `## Notes from the PM\n\n${opts.note.trim().split('\n').map((l) => '> ' + l).join('\n')}\n\n`;

    md += `## Progress by workstream\n\n| Workstream | Lead | Progress | Done this period | Status |\n|---|---|---|---|---|\n`;
    S.workstreams.forEach((w) => {
      const wh = health(S, w.id);
      const doneP = tasks.filter((t) => t.ws === w.id && t.status === 'done' && inPeriod(t.doneAt, p)).length;
      md += `| ${w.name} | ${lead(w)} | ${wh.pct}% (${wh.done}/${wh.total}) | ${doneP} | ${RAG[wh.rag].icon} ${RAG[wh.rag].label}${wh.reasons.length ? ' — ' + wh.reasons.join(', ') : ''} |\n`;
    });

    md += featureTable(S, tasks, p);

    const done = S.tasks.filter((t) => t.status === 'done' && inPeriod(t.doneAt, p));
    md += `\n## Completed this period\n\n`;
    if (!done.length) md += '_Nothing marked done yet this period._\n';
    S.workstreams.forEach((w) => {
      const list = done.filter((t) => t.ws === w.id);
      if (list.length) md += `**${w.name}**\n\n` + list.map((t) => `- ${t.title} — _${member(t.owner).name}_${ghRef(t)}`).join('\n') + '\n\n';
    });

    const cis = S.checkins.filter((c) => isoInPeriod(c.date, p));
    const doing = S.tasks.filter((t) => t.status === 'doing');
    const nexts = cis.flatMap((c) => lines(c.next).map((l) => `${l} — _${member(c.member).name}_`));
    md += `\n## In progress & next up\n\n`;
    if (!doing.length && !nexts.length) md += '_Nothing in progress yet._\n';
    doing.forEach((t) => { md += `- ${t.title} — _${member(t.owner).name}_ (${ws(t.ws).name}${t.due ? ', due ' + U.fmt(U.parse(t.due)) : ''})${ghRef(t)}\n`; });
    if (nexts.length) md += `\nFrom check-ins:\n\n` + nexts.map((x) => '- ' + x).join('\n') + '\n';

    const blockerTexts = cis.flatMap((c) => lines(c.blockers).map((l) => ({ text: l, who: member(c.member).name })));
    md += `\n## Blockers & issues\n\n`;
    if (!h.blocked.length && !blockerTexts.length) md += '_No blockers reported._ ✅\n';
    h.blocked.forEach((t) => {
      const days = t.blockedAt ? Math.max(0, Math.floor((Date.now() - t.blockedAt) / 86400000)) : null;
      md += `- **Blocked:** ${t.title} — _${member(t.owner).name}_${days ? ` (for ${plural(days, 'day')})` : ''}${t.notes ? ' · ' + t.notes.split('\n')[0] : ''}\n`;
    });
    blockerTexts.forEach((b) => { md += `- ${b.text} — _${b.who}_\n`; });
    const th = await themes([...blockerTexts.map((b) => b.text), ...h.blocked.map((t) => t.title)]);
    if (th.length) md += `\n**Recurring themes** (grouped by meaning):\n\n` + th.map((g) => `- “${g.label}” — raised ${g.items.length}×`).join('\n') + '\n';

    md += riskSection(S, p, h.risks);

    const dec = S.decisions.filter((d) => isoInPeriod(d.date, p));
    if (dec.length) md += `\n## Decisions\n\n` + dec.map((d) => `- **${U.fmt(U.parse(d.date))}** — ${d.text}${d.by ? ' _(' + member(d.by).name + ')_' : ''}`).join('\n') + '\n';
    md += questionSection(S);
    md += checksSection(S, true);

    md += deadlines(S, tasks);
    md += checkinTable(S, p, cis);
    md += footer(S);
    return md;
  }

  function featureTable(S, tasks, p) {
    const secs = [...new Set(tasks.map((t) => t.section).filter(Boolean))];
    if (secs.length < 2) return '';
    let md = `\n## Progress by feature area\n\n| Feature area | Done | Progress | This period | Late |\n|---|---|---|---|---|\n`;
    const today = U.today();
    secs.forEach((s) => {
      const l = tasks.filter((t) => t.section === s);
      const d = l.filter((t) => t.status === 'done').length;
      const pct = Math.round((100 * d) / l.length);
      const bar = '▰'.repeat(Math.round(pct / 20)) + '▱'.repeat(5 - Math.round(pct / 20));
      const late = l.filter((t) => t.status !== 'done' && t.due && t.due < today).length;
      md += `| ${s} | ${d}/${l.length} | ${bar} ${pct}% | ${l.filter((t) => t.status === 'done' && inPeriod(t.doneAt, p)).length || '—'} | ${late ? '🔴 ' + late : '—'} |\n`;
    });
    return md;
  }

  function questionSection(S) {
    const open = (S.questions || []).filter((q) => !q.answer);
    if (!open.length) return '';
    return `\n## Open questions (need an answer)\n\n` + open.map((q, i) => `${i + 1}. ${q.text}`).join('\n') + '\n';
  }

  function checksSection(S, compact) {
    const checks = S.checks || [];
    // Checklists the team added on the Plan page follow the acceptance checklist.
    const extra = (S.lists || []).filter((l) => l.items.length).map((l) => {
      const done = l.items.filter((c) => c.done).length;
      const head = `\n## ${l.name} — ${done}/${l.items.length} done\n\n`;
      return compact && !done ? head + '_Nothing ticked off yet._\n' : head + l.items.map((c) => `- ${c.done ? '✅' : '⬜'} ${c.text}`).join('\n') + '\n';
    }).join('');
    if (!checks.length) return extra;
    const passed = checks.filter((c) => c.passed).length;
    let md = `\n## Acceptance checklist — ${passed}/${checks.length} passed\n\n`;
    if (compact && !passed) return md + '_None of the acceptance checks have been signed off yet._\n' + extra;
    return md + checks.map((c) => `- ${c.passed ? '✅' : '⬜'} ${c.text}`).join('\n') + '\n' + extra;
  }

  // ------------------------------------------------------------------ plan & acceptance
  async function planReport(S) {
    const { member, phase } = helpers(S);
    const st = S.settings;
    let md = `# ${st.projectName} — Plan & acceptance\n\n**As of:** ${U.fmtLong(new Date())}  \n**Start date:** ${st.startDate ? U.fmtLong(U.parse(st.startDate)) : 'not set yet'}  \n**Target launch:** ${st.launchDate ? U.fmtLong(U.parse(st.launchDate)) : 'not set yet'}\n\n`;
    md += `## Phases\n\n| Phase | When | Tasks | Done |\n|---|---|---|---|\n`;
    (S.phases || []).forEach((ph) => {
      const l = S.tasks.filter((t) => t.phase === ph.id);
      const d = l.filter((t) => t.status === 'done').length;
      md += `| ${ph.name}${ph.id === st.currentPhase ? ' (current)' : ''} | ${ph.when || ''} | ${l.length} | ${l.length ? Math.round((100 * d) / l.length) : 0}% |\n`;
    });
    const tasks = scoped(S);
    md += featureTable(S, tasks, period('all'));
    md += checksSection(S, false);
    md += questionSection(S);
    const secs = [...new Set(tasks.map((t) => t.section || 'Other'))];
    md += `\n## ${phase(st.currentPhase).name} tasks\n\n`;
    secs.forEach((s) => {
      md += `### ${s}\n\n` + tasks.filter((t) => (t.section || 'Other') === s).sort((a, b) => (a.due || 'w' + String(a.week || 99).padStart(2, '0')).localeCompare(b.due || 'w' + String(b.week || 99).padStart(2, '0')))
        .map((t) => `- ${t.status === 'done' ? '✅' : t.status === 'blocked' ? '🔴' : t.status === 'doing' ? '▶️' : '⬜'} ${t.title} — _${member(t.owner).name}_${t.due ? ' · ' + U.fmt(U.parse(t.due)) : t.week ? ' · week ' + t.week : ''}${ghRef(t)}`).join('\n') + '\n\n';
    });
    md += footer(S);
    return md;
  }

  function riskSection(S, p, risks) {
    const { member, ws } = helpers(S);
    let md = `\n## Risks\n\n`;
    if (!risks.length) return md + '_No open risks logged._\n';
    const sorted = risks.slice().sort((a, b) => riskScore(b) - riskScore(a));
    md += `| Risk | Workstream | Likelihood × Impact | Owner | Mitigation |\n|---|---|---|---|---|\n`;
    sorted.slice(0, 8).forEach((r) => {
      const s = riskScore(r);
      md += `| ${inPeriod(r.created, p) ? '🆕 ' : ''}${r.title} | ${ws(r.ws).name} | ${s >= 6 ? '🔴' : s >= 3 ? '🟡' : '🟢'} ${LV[r.likelihood]} × ${LV[r.impact]} (${s}) | ${member(r.owner).name} | ${r.mitigation || '_none yet_'} |\n`;
    });
    if (sorted.length > 8) md += `\n_…and ${sorted.length - 8} lower-scored risks._\n`;
    return md;
  }

  function deadlines(S, tasks) {
    const { member } = helpers(S);
    const today = U.today(), soon = U.iso(U.addDays(new Date(), 14));
    const overdue = tasks.filter((t) => t.status !== 'done' && t.due && t.due < today).sort((a, b) => a.due.localeCompare(b.due));
    const upcoming = tasks.filter((t) => t.status !== 'done' && t.due && t.due >= today && t.due <= soon).sort((a, b) => a.due.localeCompare(b.due));
    if (!overdue.length && !upcoming.length) return '';
    let md = `\n## Deadlines\n\n`;
    overdue.forEach((t) => { md += `- 🔴 **Overdue** (${U.fmt(U.parse(t.due))}): ${t.title} — _${member(t.owner).name}_\n`; });
    upcoming.forEach((t) => { md += `- ${U.fmt(U.parse(t.due), { weekday: 'short', day: 'numeric', month: 'short' })}: ${t.title} — _${member(t.owner).name}_\n`; });
    return md;
  }

  function checkinTable(S, p, cis) {
    let md = `\n## Team check-ins\n\n| Team member | Role | Check-ins this period | Last check-in |\n|---|---|---|---|\n`;
    const missing = [];
    S.team.filter((m) => m.id !== 'm_pm').forEach((m) => {
      const mine = cis.filter((c) => c.member === m.id);
      const last = S.checkins.filter((c) => c.member === m.id).map((c) => c.date).sort().pop();
      if (!mine.length) missing.push(m.name);
      md += `| ${m.name} | ${m.role} | ${mine.length || '—'} | ${last ? U.fmt(U.parse(last)) : 'never'} |\n`;
    });
    if (missing.length) md += `\n_No check-in this period from: ${missing.join(', ')}._\n`;
    return md;
  }

  // ------------------------------------------------------------------ workstream
  async function workstream(S, p, wsId, opts = {}) {
    const { member, ws, lead } = helpers(S);
    const w = ws(wsId);
    const tasks = scoped(S).filter((t) => t.ws === wsId);
    const h = health(S, wsId);
    const n = narrative(S, p, tasks, h, { single: true, subject: w.name });
    let md = `# ${S.settings.projectName} — ${w.name} report\n\n**Period:** ${p.label}  \n**Lead:** ${lead(w)}  \n**Key deliverables:** ${w.desc}  \n**Status:** ${RAG[h.rag].icon} ${RAG[h.rag].label}\n\n`;
    md += `## Summary\n\n${n.text}\n\n`;
    if (opts.note && opts.note.trim()) md += `## Notes\n\n> ${opts.note.trim().replace(/\n/g, ' ')}\n\n`;
    const groups = [['done', 'Done'], ['doing', 'In progress'], ['blocked', 'Blocked'], ['todo', 'To do']];
    md += `## Tasks\n\n| Task | Owner | Status | Due |\n|---|---|---|---|\n`;
    groups.forEach(([st, label]) => tasks.filter((t) => t.status === st).forEach((t) => {
      md += `| ${t.title}${ghRef(t)} | ${member(t.owner).name} | ${label}${st === 'done' && inPeriod(t.doneAt, p) ? ' 🆕' : ''} | ${t.due ? U.fmt(U.parse(t.due)) : '—'} |\n`;
    }));
    md += riskSection(S, p, h.risks);
    md += deadlines(S, tasks);
    md += footer(S);
    return md;
  }

  // ------------------------------------------------------------------ person
  async function person(S, p, memberId, opts = {}) {
    const { member, ws } = helpers(S);
    const m = member(memberId);
    const tasks = scoped(S).filter((t) => t.owner === memberId);
    const cis = S.checkins.filter((c) => c.member === memberId && isoInPeriod(c.date, p)).sort((a, b) => a.date.localeCompare(b.date));
    const done = tasks.filter((t) => t.status === 'done' && inPeriod(t.doneAt, p));
    let md = `# ${S.settings.projectName} — ${m.name}\n\n**Role:** ${m.role || '—'}  \n**Period:** ${p.label}\n\n`;
    md += `## At a glance\n\n${plural(tasks.length, 'task')} assigned: ${tasks.filter((t) => t.status === 'done').length} done, ${tasks.filter((t) => t.status === 'doing').length} in progress, ${tasks.filter((t) => t.status === 'blocked').length} blocked, ${tasks.filter((t) => t.status === 'todo').length} to do. ${plural(done.length, 'task')} completed and ${plural(cis.length, 'check-in')} this period.\n\n`;
    if (opts.note && opts.note.trim()) md += `## Notes\n\n> ${opts.note.trim().replace(/\n/g, ' ')}\n\n`;
    md += `## Completed this period\n\n` + (done.length ? done.map((t) => `- ${t.title} (${ws(t.ws).name})`).join('\n') : '_None yet._') + '\n\n';
    md += `## Current work\n\n` + (tasks.filter((t) => t.status !== 'done').map((t) => `- ${t.status === 'blocked' ? '🔴 ' : t.status === 'doing' ? '▶️ ' : ''}${t.title} — ${ws(t.ws).name}${t.due ? ', due ' + U.fmt(U.parse(t.due)) : ''}`).join('\n') || '_All tasks done._') + '\n\n';
    if (cis.length) {
      md += `## Check-ins\n\n`;
      cis.forEach((c) => {
        md += `### ${U.fmtLong(U.parse(c.date))}\n\n`;
        if (lines(c.done).length) md += '**Finished:**\n\n' + lines(c.done).map((l) => '- ' + l).join('\n') + '\n\n';
        if (lines(c.next).length) md += '**Next:**\n\n' + lines(c.next).map((l) => '- ' + l).join('\n') + '\n\n';
        if (lines(c.blockers).length) md += '**Blockers:**\n\n' + lines(c.blockers).map((l) => '- ' + l).join('\n') + '\n\n';
      });
    }
    const risks = S.risks.filter((r) => r.owner === memberId && r.status !== 'closed');
    if (risks.length) md += riskSection(S, p, risks);
    md += footer(S);
    return md;
  }

  // ------------------------------------------------------------------ risk register
  async function riskRegister(S, p) {
    const { member, ws } = helpers(S);
    const open = S.risks.filter((r) => r.status !== 'closed');
    const closed = S.risks.filter((r) => r.status === 'closed');
    let md = `# ${S.settings.projectName} — Risk register\n\n**As of:** ${U.fmtLong(new Date())}  \n**Open risks:** ${open.length} · **High (score ≥ 6):** ${open.filter((r) => riskScore(r) >= 6).length} · **Closed:** ${closed.length}\n\n`;
    md += `## Heat map (open risks)\n\n| Likelihood ↓ / Impact → | Low | Medium | High |\n|---|---|---|---|\n`;
    [3, 2, 1].forEach((l) => {
      md += `| **${LV[l]}** | ` + [1, 2, 3].map((i) => { const n = open.filter((r) => r.likelihood === l && r.impact === i).length; const s = l * i; return (n ? (s >= 6 ? '🔴 ' : s >= 3 ? '🟡 ' : '🟢 ') + n : '·'); }).join(' | ') + ' |\n';
    });
    md += `\n## Open risks\n\n`;
    if (!open.length) md += '_None._\n';
    else {
      md += `| # | Risk | Workstream | Score | Owner | Mitigation | Logged |\n|---|---|---|---|---|---|---|\n`;
      open.slice().sort((a, b) => riskScore(b) - riskScore(a)).forEach((r, i) => {
        md += `| ${i + 1} | ${r.title} | ${ws(r.ws).name} | ${riskScore(r)} (${LV[r.likelihood][0]}×${LV[r.impact][0]}) | ${member(r.owner).name} | ${r.mitigation || '_none yet_'} | ${U.fmt(r.created)} |\n`;
      });
    }
    if (closed.length) md += `\n## Closed risks\n\n` + closed.map((r) => `- ✅ ${r.title}${r.mitigation ? ' — ' + r.mitigation : ''}`).join('\n') + '\n';
    md += footer(S);
    return md;
  }

  const TYPES = [
    { id: 'weekly', name: 'Weekly status', desc: 'Everything stakeholders need: progress, wins, blockers, risks, decisions, check-ins.' },
    { id: 'workstream', name: 'Workstream', desc: 'Deep-dive on one workstream with every task and its risks.' },
    { id: 'person', name: 'Team member', desc: 'One person’s work, check-ins and blockers — great for 1:1s.' },
    { id: 'risks', name: 'Risk register', desc: 'Heat map and the full risk log, sorted by score.' },
    { id: 'plan', name: 'Plan & acceptance', desc: 'Phases, progress by feature area, the acceptance checklist and open questions.' }
  ];

  async function generate(S, type, p, opts = {}) {
    if (type === 'workstream') return workstream(S, p, opts.target || S.workstreams[0].id, opts);
    if (type === 'person') return person(S, p, opts.target || S.team[1].id, opts);
    if (type === 'risks') return riskRegister(S, p, opts);
    if (type === 'plan') return planReport(S, p, opts);
    return weekly(S, p, opts);
  }

  window.Reports = { TYPES, RAG, generate, period, health, overallRag, riskScore, progressAt, lines };
})();
