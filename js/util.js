(function () {
  const U = {};
  U.uid = () => Math.random().toString(36).slice(2, 10);
  U.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---- dates (local time, YYYY-MM-DD strings) ----
  const pad = (n) => String(n).padStart(2, '0');
  U.iso = (d) => { d = new Date(d); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  U.today = () => U.iso(new Date());
  U.parse = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
  U.addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  U.startOfWeek = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); const day = (x.getDay() + 6) % 7; return U.addDays(x, -day); };
  U.endOfDay = (d) => { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; };
  U.fmt = (d, opts) => new Date(d).toLocaleDateString(undefined, opts || { day: 'numeric', month: 'short' });
  U.fmtLong = (d) => U.fmt(d, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  U.daysBetween = (a, b) => Math.round((U.parse(U.iso(b)) - U.parse(U.iso(a))) / 86400000);
  U.ago = (ts) => {
    const s = (Date.now() - ts) / 1000;
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + ' min ago';
    if (s < 86400) return Math.floor(s / 3600) + ' h ago';
    const d = Math.floor(s / 86400);
    return d === 1 ? 'yesterday' : d + ' days ago';
  };
  U.initials = (name) => String(name || '?').replace(/\(.*?\)/g, '').trim().split(/[\s/]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

  // ---- tiny markdown → HTML for the reports we generate ----
  function inline(s) {
    return U.esc(s)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|\W)_(.+?)_(?=\W|$)/g, '$1<em>$2</em>')
      .replace(/`(.+?)`/g, '<code>$1</code>')
      .replace(/\[(.+?)\]\((https?:[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  }
  U.md2html = (md) => {
    const lines = md.replace(/\r/g, '').split('\n');
    let html = '', i = 0;
    while (i < lines.length) {
      const l = lines[i];
      if (!l.trim()) { i++; continue; }
      let m;
      if ((m = l.match(/^(#{1,4})\s+(.*)/))) { html += `<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`; i++; continue; }
      if (/^---+$/.test(l.trim())) { html += '<hr>'; i++; continue; }
      if (l.startsWith('|')) {
        const rows = [];
        while (i < lines.length && lines[i].startsWith('|')) { rows.push(lines[i]); i++; }
        const cells = (r) => r.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
        const head = cells(rows[0]);
        const body = rows.slice(2).map(cells);
        html += '<div class="table-wrap"><table><thead><tr>' + head.map((c) => `<th>${inline(c)}</th>`).join('') + '</tr></thead><tbody>' +
          body.map((r) => '<tr>' + r.map((c) => `<td>${inline(c)}</td>`).join('') + '</tr>').join('') + '</tbody></table></div>';
        continue;
      }
      if (/^\s*[-*]\s+/.test(l)) {
        html += '<ul>';
        while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
          const sub = /^\s{2,}/.test(lines[i]);
          html += `<li${sub ? ' class="sub"' : ''}>${inline(lines[i].replace(/^\s*[-*]\s+/, ''))}</li>`;
          i++;
        }
        html += '</ul>'; continue;
      }
      if (l.startsWith('>')) {
        let q = '';
        while (i < lines.length && lines[i].startsWith('>')) { q += lines[i].replace(/^>\s?/, '') + ' '; i++; }
        html += `<blockquote>${inline(q.trim())}</blockquote>`; continue;
      }
      let p = '';
      while (i < lines.length && lines[i].trim() && !/^(#|\||>|\s*[-*]\s|---)/.test(lines[i])) { p += lines[i] + ' '; i++; }
      html += `<p>${inline(p.trim())}</p>`;
    }
    return html;
  };

  U.download = (name, text, type = 'text/markdown') => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  window.U = U;
})();
