/**
 * charts.js — gráficos em SVG/HTML puro. Cada função recebe dados já calculados
 * (calculations.js) e devolve uma string HTML. Sem dependências externas.
 *
 * Todos os gráficos respeitam o mesmo filtro de período do Dashboard e mostram um
 * estado vazio explicando o que falta quando não há dados suficientes.
 */

const CHART = { W: 640, H: 200, L: 88, R: 12, T: 12, B: 26 };
const COLOR = { pos: '#0b7a4b', neg: '#b3261e', line: '#1c5d99', zero: '#8a95a0', area: 'rgba(179,38,30,.25)' };

const emptyState = (msg) => `<p class="empty">${msg}</p>`;

const svgOpen = (label) =>
  `<svg viewBox="0 0 ${CHART.W} ${CHART.H}" width="100%" role="img" aria-label="${esc(label)}">`;

/** Escala vertical: valor → coordenada y. */
function yScale(min, max) {
  const span = max - min || 1;
  return (v) => CHART.T + ((max - v) / span) * (CHART.H - CHART.T - CHART.B);
}

/** Posição x do ponto i entre n pontos. */
function xPoint(i, n) {
  const w = CHART.W - CHART.L - CHART.R;
  return CHART.L + (n <= 1 ? w / 2 : (i * w) / (n - 1));
}

const yLabel = (y, text) =>
  `<text x="${CHART.L - 6}" y="${y + 4}" text-anchor="end">${text}</text>`;
const xLabels = (first, last) =>
  `<text x="${CHART.L}" y="${CHART.H - 6}">${brDate(first)}</text>` +
  `<text x="${CHART.W - CHART.R}" y="${CHART.H - 6}" text-anchor="end">${brDate(last)}</text>`;

// ---------- 1. Curva de capital (líquido acumulado) ----------

/** Capital = capital de referência + líquido acumulado. Mostra início, fim e período. */
function equityChart(ds, dd, cap, periodText) {
  if (ds.length < 2) return emptyState('Lance ao menos 2 dias operados no período para ver a curva de capital.');

  const values = [cap, ...dd.curve]; // ponto 0 = capital inicial
  const y = yScale(Math.min(...values), Math.max(...values));
  const pts = values.map((v, i) => `${xPoint(i, values.length).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const dots = dd.curve
    .map((v, i) => {
      const d = ds[i];
      return `<circle cx="${xPoint(i + 1, values.length).toFixed(1)}" cy="${y(v).toFixed(1)}" r="3" fill="${COLOR.line}">` +
        `<title>${brDate(d.date)}: capital ${brl(v)} (dia ${brlSigned(d.net)} líquido)</title></circle>`;
    })
    .join('');

  const svg =
    svgOpen('Curva de capital: capital de referência mais resultado líquido acumulado') +
    `<line x1="${CHART.L}" x2="${CHART.W - CHART.R}" y1="${y(cap)}" y2="${y(cap)}" stroke="${COLOR.zero}" stroke-dasharray="4 4"/>` +
    yLabel(y(Math.max(...values)), brl(Math.max(...values))) +
    yLabel(y(Math.min(...values)), brl(Math.min(...values))) +
    `<text x="${CHART.W - CHART.R}" y="${y(cap) - 4}" text-anchor="end">capital inicial</text>` +
    `<polyline points="${pts}" fill="none" stroke="${COLOR.line}" stroke-width="2"/>${dots}` +
    xLabels(ds[0].date, ds[ds.length - 1].date) +
    '</svg>';

  const last = dd.curve[dd.curve.length - 1];
  return (
    svg +
    `<p class="mu">${periodText}. Capital inicial: <b>${brl(cap)}</b>${cap ? '' : ' (capital de referência não definido)'} · ` +
    `final: <b>${brl(last)}</b> · resultado líquido acumulado: ${pnl(last - cap)}</p>`
  );
}

// ---------- 2. Resultado líquido por dia (barras verde/vermelho) ----------

function dailyPnlChart(ds) {
  if (!ds.length) return emptyState('Nenhum dia operado no período selecionado.');

  const vals = ds.map((d) => d.net);
  const max = Math.max(0, ...vals);
  const min = Math.min(0, ...vals);
  const y = yScale(min, max);
  const slot = (CHART.W - CHART.L - CHART.R) / ds.length;
  const bw = Math.min(36, slot * 0.75);

  const bars = ds
    .map((d, i) => {
      const top = Math.min(y(d.net), y(0));
      const h = Math.max(1, Math.abs(y(d.net) - y(0)));
      const fill = d.net > 0 ? COLOR.pos : d.net < 0 ? COLOR.neg : COLOR.zero;
      return `<rect x="${(CHART.L + i * slot + (slot - bw) / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" fill="${fill}">` +
        `<title>${brDate(d.date)}: ${brlSigned(d.net)} líquido · ${d.n} operações</title></rect>`;
    })
    .join('');

  return (
    svgOpen('Resultado líquido por dia: barras verdes positivas, vermelhas negativas') +
    `<line x1="${CHART.L}" x2="${CHART.W - CHART.R}" y1="${y(0)}" y2="${y(0)}" stroke="${COLOR.zero}"/>` +
    yLabel(y(max), brl(max)) + (min < 0 ? yLabel(y(min), brl(min)) : '') + yLabel(y(0), 'R$ 0') +
    bars + xLabels(ds[0].date, ds[ds.length - 1].date) +
    '</svg><p class="mu">Verde (acima de zero) = dia positivo · vermelho (abaixo de zero) = dia negativo. Passe o mouse para ver o valor.</p>'
  );
}

// ---------- 3. Drawdown (queda desde o pico) ----------

function drawdownChart(ds, dd) {
  if (ds.length < 2) return emptyState('Lance ao menos 2 dias operados no período para ver o drawdown.');

  const y = yScale(-dd.maxDD, 0);
  const n = ds.length;
  const line = dd.drawdown.map((v, i) => `${xPoint(i, n).toFixed(1)},${y(-v).toFixed(1)}`);
  const area = `${xPoint(0, n)},${y(0)} ${line.join(' ')} ${xPoint(n - 1, n)},${y(0)}`;

  return (
    svgOpen('Drawdown: queda do capital desde o pico anterior') +
    `<line x1="${CHART.L}" x2="${CHART.W - CHART.R}" y1="${y(0)}" y2="${y(0)}" stroke="${COLOR.zero}"/>` +
    yLabel(y(0), 'no pico') + (dd.maxDD ? yLabel(y(-dd.maxDD), '−' + brl(dd.maxDD)) : '') +
    `<polygon points="${area}" fill="${COLOR.area}"/><polyline points="${line.join(' ')}" fill="none" stroke="${COLOR.neg}" stroke-width="2"/>` +
    xLabels(ds[0].date, ds[n - 1].date) +
    '</svg>' +
    `<p class="mu">Distância até o pico anterior da curva de capital (líquido). Máximo no período: <b>${brl(dd.maxDD)}</b> · atual: <b>${brl(dd.cur)}</b>.</p>`
  );
}

// ---------- 4. Histograma de resultado por operação ----------

/** Usa só operações detalhadas: dias lançados apenas como resumo não têm resultado por operação. */
function histogramChart(ops) {
  const values = ops.map((o) => o.gross - o.cost);
  if (values.length < 5) return emptyState('Registre ao menos 5 operações detalhadas no período para ver a distribuição.');

  const bins = histogramBins(values);
  const maxCount = Math.max(...bins.map((b) => b.count));
  const slot = (CHART.W - CHART.L - CHART.R) / bins.length;
  const y = yScale(0, maxCount);

  const bars = bins
    .map((b, i) => {
      const x = CHART.L + i * slot;
      return `<rect x="${(x + 2).toFixed(1)}" y="${y(b.count).toFixed(1)}" width="${(slot - 4).toFixed(1)}" height="${(y(0) - y(b.count)).toFixed(1)}" fill="${b.from >= 0 ? COLOR.pos : COLOR.neg}">` +
        `<title>${brl(b.from)} a ${brl(b.to)}: ${b.count} operações</title></rect>` +
        (b.count ? `<text x="${(x + slot / 2).toFixed(1)}" y="${y(b.count) - 3}" text-anchor="middle">${b.count}</text>` : '');
    })
    .join('');

  const zeroIdx = bins.findIndex((b) => b.from === 0);
  return (
    svgOpen('Histograma do resultado líquido por operação') +
    `<line x1="${CHART.L}" x2="${CHART.W - CHART.R}" y1="${y(0)}" y2="${y(0)}" stroke="${COLOR.zero}"/>` +
    bars +
    `<text x="${CHART.L}" y="${CHART.H - 6}">${brl(bins[0].from)}</text>` +
    (zeroIdx > 0 ? `<text x="${CHART.L + zeroIdx * slot}" y="${CHART.H - 6}" text-anchor="middle">R$ 0</text>` : '') +
    `<text x="${CHART.W - CHART.R}" y="${CHART.H - 6}" text-anchor="end">${brl(bins[bins.length - 1].to)}</text>` +
    '</svg>' +
    `<p class="mu">${values.length} operações (líquido por operação). Cada barra conta quantas operações caíram na faixa.</p>`
  );
}

// ---------- 5. Calendário mensal (heatmap) ----------

/**
 * Um mês em grade (segunda a domingo). Cada dia operado dentro do filtro é colorido pelo líquido
 * (verde/vermelho; intensidade proporcional ao maior |resultado| do mês). O valor aparece em
 * texto na célula, então a leitura não depende só da cor. Clicar abre o detalhe do dia.
 */
function calendarHeatmap(ds, month, selectedDate) {
  if (!ds.length) return emptyState('Nenhum dia operado no período selecionado.');

  const byDate = Object.fromEntries(ds.map((d) => [d.date, d]));
  const [year, mon] = month.split('-').map(Number);
  const offset = (new Date(year, mon - 1, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, mon, 0).getDate();
  const inMonth = ds.filter((d) => d.date.startsWith(month));
  const maxAbs = Math.max(1, ...inMonth.map((d) => Math.abs(d.net)));

  const cells = [];
  for (let i = 0; i < offset; i++) cells.push('<div></div>');
  for (let day = 1; day <= daysInMonth; day++) {
    const date = `${month}-${String(day).padStart(2, '0')}`;
    const d = byDate[date];
    if (!d) {
      cells.push(`<div class="hm-cell out"><span class="hm-d">${day}</span></div>`);
      continue;
    }
    const alpha = (0.15 + 0.4 * (Math.abs(d.net) / maxAbs)).toFixed(2);
    const bg = d.net > 0 ? `rgba(11,122,75,${alpha})` : d.net < 0 ? `rgba(179,38,30,${alpha})` : '#e4e8ec';
    const short = (d.net > 0 ? '+' : '') + Math.round(d.net / 100);
    const tip = `${brDate(date)}: ${brlSigned(d.net)} líquido · ${d.n} operações — clique para detalhes`;
    cells.push(
      `<button class="hm-cell ${date === selectedDate ? 'sel' : ''}" style="background:${bg}" title="${tip}" aria-label="${tip}" onclick="selectDay('${date}')">` +
        `<span class="hm-d">${day}</span><span class="hm-v">${short}</span></button>`
    );
  }

  const title = new Date(year, mon - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  const heads = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((h) => `<div class="hm-head">${h}</div>`).join('');
  return (
    `<div class="fl"><button class="b s" onclick="shiftHeatMonth(-1)" aria-label="Mês anterior">‹</button>` +
    `<b>${title}</b><button class="b s" onclick="shiftHeatMonth(1)" aria-label="Próximo mês">›</button></div>` +
    `<div class="hm">${heads}${cells.join('')}</div>` +
    `<p class="mu">Valores em R$ líquidos por dia. Verde = positivo, vermelho = negativo; tracejado = sem operação no período filtrado.` +
    `${inMonth.length ? '' : ' Nenhum dia operado neste mês dentro do filtro.'}</p>`
  );
}
