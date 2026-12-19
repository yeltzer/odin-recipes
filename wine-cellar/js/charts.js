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
function tooltip() {
  if (!tip) {
    tip = document.createElement('div');
    tip.className = 'chart-tip';
    tip.setAttribute('role', 'status');
    document.body.appendChild(tip);
  }
  return tip;
}
function showTip(evt, html) {
  const t = tooltip();
  t.innerHTML = html;
  t.style.opacity = '1';
  const r = t.getBoundingClientRect();
  let x = evt.clientX + 14;
  let y = evt.clientY - r.height - 10;
  if (x + r.width > window.innerWidth - 8) x = evt.clientX - r.width - 14;
  if (y < 8) y = evt.clientY + 16;
  t.style.transform = `translate(${x}px, ${y}px)`;
}
function hideTip() { if (tip) tip.style.opacity = '0'; }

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
  const width = Math.max(320, container.clientWidth || 600);
  const m = { top: 22, right: 8, bottom: 28, left: 34 };
  const w = width - m.left - m.right;
  const h = height - m.top - m.bottom;
  const max = niceMax(Math.max(...data.map((d) => d.value)));
  const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, width: '100%', height, role: 'img', class: 'chart' }, container);
  el('title', {}, svg).textContent = `Bar chart of ${unit}`;
  const g = el('g', { transform: `translate(${m.left},${m.top})` }, svg);

  // Recessive grid
  const ticks = 4;
  for (let i = 0; i <= ticks; i++) {
    const y = h - (h * i) / ticks;
    el('line', { x1: 0, x2: w, y1: y, y2: y, class: i === 0 ? 'axis' : 'grid' }, g);
    const t = el('text', { x: -8, y: y + 4, class: 'tick', 'text-anchor': 'end' }, g);
    t.textContent = Math.round((max * i) / ticks);
  }

  const band = w / data.length;
  const bw = Math.max(4, Math.min(44, band - 2 - band * 0.25));
  const labelEvery = Math.ceil(data.length / Math.max(1, Math.floor(w / 42)));
  const maxV = Math.max(...data.map((d) => d.value));
  const maxIdx = data.findIndex((d) => d.value === maxV); // label the peak once, not every bar
  data.forEach((d, i) => {
    const x = i * band + (band - bw) / 2;
    const bh = (d.value / max) * h;
    const r = Math.min(4, bw / 2, bh);
    // Rounded top only, anchored square on the baseline.
    const path = bh > 0
      ? `M${x},${h} V${h - bh + r} Q${x},${h - bh} ${x + r},${h - bh} H${x + bw - r} Q${x + bw},${h - bh} ${x + bw},${h - bh + r} V${h} Z`
      : '';
    if (path) el('path', { d: path, class: `bar ${d.tone ? `bar-${d.tone}` : ''}` }, g);
    if (d.value && (i === maxIdx || d.tone)) {
      const vt = el('text', { x: x + bw / 2, y: h - bh - 6, class: 'bar-value', 'text-anchor': 'middle' }, g);
      vt.textContent = d.value;
    }
    if (i % labelEvery === 0) {
      const lt = el('text', { x: x + bw / 2, y: h + 18, class: 'tick', 'text-anchor': 'middle' }, g);
      lt.textContent = d.label;
    }
    // Hit target bigger than the mark.
    const hit = el('rect', { x: i * band, y: 0, width: band, height: h, class: 'hit', tabindex: 0 }, g);
    const html = d.tip || `<strong>${d.label}</strong><br>${d.value} ${unit}`;
    hit.addEventListener('pointermove', (e) => showTip(e, html));
    hit.addEventListener('pointerleave', hideTip);
    hit.addEventListener('focus', (e) => {
      const b = e.target.getBoundingClientRect();
      showTip({ clientX: b.left + b.width / 2, clientY: b.top + 40 }, html);
    });
    hit.addEventListener('blur', hideTip);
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
    const pct = Math.round((d.value / total) * 100);
    li.innerHTML = `
      <span class="prop-label"><i class="swatch" style="background:${d.color}"></i>${d.label}</span>
      <span class="prop-track"><span class="prop-fill" style="width:${(d.value / max) * 100}%;background:${d.color}"></span></span>
      <span class="prop-value">${d.value} <small>${pct}%</small></span>`;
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
