// Small dependency-free SVG charts. Colours come from CSS custom properties.
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
};

function niceMax(v) {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

let tip;
let tipTimer;
function tooltip() {
  if (!tip) {
    tip = document.createElement('div');
    tip.className = 'chart-tip';
    tip.setAttribute('aria-hidden', 'true'); // bars carry their own accessible names
    document.body.appendChild(tip);
    // Touch: a tap shows the tip until the next tap elsewhere or a scroll.
    document.addEventListener('pointerdown', (e) => { if (!e.target.closest?.('.chart .hit')) hideTip(); }, true);
    window.addEventListener('scroll', hideTip, { passive: true });
  }
  return tip;
}
function showTip(evt, html) {
  const t = tooltip();
  clearTimeout(tipTimer);
  t.innerHTML = html;
  t.style.opacity = '1';
  const r = t.getBoundingClientRect();
  const gap = evt.touch ? 28 : 10; // keep it clear of a fingertip
  let x = evt.clientX + 14;
  let y = evt.clientY - r.height - gap;
  if (evt.touch) x = evt.clientX - r.width / 2;
  if (x + r.width > window.innerWidth - 8) x = evt.clientX - r.width - 14;
  x = Math.max(8, Math.min(x, window.innerWidth - r.width - 8));
  if (y < 8) y = evt.clientY + 16;
  t.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}
function hideTip() { if (tip) tip.style.opacity = '0'; }
const plain = (html) => html.replace(/<br\s*\/?>/g, ', ').replace(/<[^>]+>/g, '');

/**
 * Vertical bar chart.
 * data: [{label, value, tone?: 'past'|'now'|undefined, tip?: string}]
 */
export function barChart(container, data, { height = 220, unit = 'bottles', emptyText = 'Nothing to show yet.' } = {}) {
  container.innerHTML = '';
  if (!data.length || data.every((d) => !d.value)) {
    container.innerHTML = `<p class="empty-chart">${emptyText}</p>`;
    return;
  }
  const width = Math.max(280, container.clientWidth || 600);
  const max = niceMax(Math.max(...data.map((d) => d.value)));
  const tickText = (v) => (max >= 10000 ? v.toLocaleString(undefined, { notation: 'compact', maximumFractionDigits: 1 }) : v.toLocaleString());
  // Left margin fits the widest y tick label.
  const m = { top: 22, right: 8, bottom: 28, left: Math.max(30, tickText(max).length * 6.5 + 14) };
  const w = width - m.left - m.right;
  const h = height - m.top - m.bottom;
  const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, width: '100%', height, role: 'group', class: 'chart', 'aria-label': `Bar chart of ${unit}. Use the arrow keys to read each bar.` }, container);
  const g = el('g', { transform: `translate(${m.left},${m.top})` }, svg);

  // Recessive grid
  const ticks = 4;
  for (let i = 0; i <= ticks; i++) {
    const y = h - (h * i) / ticks;
    el('line', { x1: 0, x2: w, y1: y, y2: y, class: i === 0 ? 'axis' : 'grid', 'aria-hidden': 'true' }, g);
    const t = el('text', { x: -8, y: y + 4, class: 'tick', 'text-anchor': 'end', 'aria-hidden': 'true' }, g);
    t.textContent = tickText(Math.round((max * i) / ticks));
  }

  const n = data.length;
  const band = w / n;
  const bw = Math.max(4, Math.min(44, band - 2 - band * 0.25));
  const cx = (i) => i * band + band / 2;

  // X labels: always the first, the last (e.g. "2050+") and highlighted bars (e.g. this year),
  // then every k-th bar wherever it doesn't collide with one already placed.
  const labelW = (d) => String(d.label).length * 6.5 + 8;
  const chosen = [];
  const fits = (i) => chosen.every((j) => Math.abs(cx(i) - cx(j)) >= (labelW(data[i]) + labelW(data[j])) / 2);
  const forced = [0, n - 1, ...data.map((d, i) => (d.tone ? i : -1)).filter((i) => i >= 0)];
  for (const i of [...new Set(forced)]) if (fits(i)) chosen.push(i);
  const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(w / 42))));
  for (let i = 0; i < n; i += every) if (!chosen.includes(i) && fits(i)) chosen.push(i);

  // Value labels: the peak and highlighted bars, skipping any that would overlap.
  const maxV = Math.max(...data.map((d) => d.value));
  const maxIdx = data.findIndex((d) => d.value === maxV);
  const valued = [];
  const valueAt = [maxIdx, ...data.map((d, i) => (d.tone ? i : -1)).filter((i) => i >= 0)];
  for (const i of [...new Set(valueAt)]) {
    if (!data[i].value) continue;
    if (valued.every((j) => Math.abs(cx(i) - cx(j)) >= 20 || Math.abs(data[i].value - data[j].value) / max > 0.12)) valued.push(i);
  }

  const hits = [];
  data.forEach((d, i) => {
    const x = i * band + (band - bw) / 2;
    const bh = (d.value / max) * h;
    const r = Math.min(4, bw / 2, bh);
    // Rounded top only, anchored square on the baseline.
    const path = bh > 0
      ? `M${x},${h} V${h - bh + r} Q${x},${h - bh} ${x + r},${h - bh} H${x + bw - r} Q${x + bw},${h - bh} ${x + bw},${h - bh + r} V${h} Z`
      : '';
    if (path) el('path', { d: path, class: `bar ${d.tone ? `bar-${d.tone}` : ''}`, 'aria-hidden': 'true' }, g);
    if (valued.includes(i)) {
      const vt = el('text', { x: x + bw / 2, y: h - bh - 6, class: 'bar-value', 'text-anchor': 'middle', 'aria-hidden': 'true' }, g);
      vt.textContent = d.value.toLocaleString();
    }
    if (chosen.includes(i)) {
      const anchor = n > 1 && i === n - 1 && cx(i) + labelW(d) / 2 > w + m.right ? 'end' : 'middle';
      const lt = el('text', { x: anchor === 'end' ? w + m.right - 2 : x + bw / 2, y: h + 18, class: 'tick', 'text-anchor': anchor, 'aria-hidden': 'true' }, g);
      lt.textContent = d.label;
    }
    // Hit target bigger than the mark; one tab stop for the chart, arrow keys between bars.
    const html = d.tip || `<strong>${d.label}</strong><br>${d.value.toLocaleString()} ${unit}`;
    const hit = el('rect', { x: i * band, y: 0, width: band, height: h, class: 'hit', tabindex: i === 0 ? 0 : -1, role: 'img', 'aria-label': plain(html) }, g);
    hits.push(hit);
    const at = (touch) => {
      const b = hit.getBoundingClientRect();
      return { clientX: b.left + b.width / 2, clientY: b.top + b.height - ((d.value / max) * b.height), touch };
    };
    hit.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') showTip(e, html); });
    hit.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') showTip(at(true), html); });
    hit.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hideTip(); });
    hit.addEventListener('focus', () => showTip(at(false), html));
    hit.addEventListener('blur', hideTip);
    hit.addEventListener('keydown', (e) => {
      const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: n - 1 }[e.key];
      if (e.key === 'Escape') { hideTip(); return; }
      if (to === undefined || to < 0 || to >= n) return;
      e.preventDefault();
      hit.tabIndex = -1;
      hits[to].tabIndex = 0;
      hits[to].focus();
    });
  });
}
/**
 * Horizontal proportion bars with direct labels (identity never by colour alone).
 * data: [{label, value, color}]
 */
export function proportionBars(container, data, { unit = 'bottles' } = {}) {
  container.innerHTML = '';
  const total = data.reduce((s, d) => s + d.value, 0);
  if (!total) {
    container.innerHTML = '<p class="empty-chart">Add bottles to see your mix.</p>';
    return;
  }
  const max = Math.max(...data.map((d) => d.value));
  const list = document.createElement('ul');
  list.className = 'prop-bars';
  for (const d of data) {
    if (!d.value) continue;
    const li = document.createElement('li');
    const raw = (d.value / total) * 100;
    const pct = raw > 0 && raw < 1 ? '<1' : Math.round(raw);
    li.innerHTML = `
      <span class="prop-label"><i class="swatch" style="background:${d.color}"></i>${d.label}</span>
      <span class="prop-track"><span class="prop-fill" style="width:${(d.value / max) * 100}%;background:${d.color}"></span></span>
      <span class="prop-value">${d.value.toLocaleString()} <small>${pct}%</small></span>`;
    li.title = `${d.label}: ${d.value} ${unit} (${pct}%)`;
    list.appendChild(li);
  }
  container.appendChild(list);
}

/** Accessible table alternative for a chart. */
export function dataTable(container, headers, rows) {
  container.innerHTML = `<table class="data-table"><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
