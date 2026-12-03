/**
 * calculations.js — regras de negócio e cálculos. Sem DOM e sem HTML.
 * Depende de: storage.js (db) e format.js.
 *
 * Convenção de todo o sistema: indicadores usam resultado LÍQUIDO (bruto − custos),
 * exceto onde o rótulo disser "bruto". Valores em centavos inteiros.
 */

// ===================== contrato e custos =====================

/** Valor de 1 ponto por contrato, em centavos. */
const pointValueCents = () => Math.round(db.cfg.pv * 100);

/** Custo estimado de uma operação com `n` contratos (corretagem + emolumentos + slippage + outros). */
function estimateCosts(n) {
  const c = db.cfg;
  return Math.round(n * (c.corr + c.emol + c.slip * c.pv) * 100) + toCents(c.outros);
}

/** O preço é múltiplo do tick configurado? */
function isValidTick(price) {
  const t = db.cfg.tick;
  return Math.abs(price / t - Math.round(price / t)) < 1e-9;
}

/**
 * Resultado de uma operação: (saída − entrada) × direção × valor do ponto × contratos.
 * Compra = +1, Venda = −1. `costText` vazio usa a estimativa de custos.
 */
function calcOperation(side, entry, exit, n, costText) {
  if (isNaN(entry) || isNaN(exit) || !(n >= 1)) return null;
  const pts = (exit - entry) * (side === 'Compra' ? 1 : -1);
  const gross = Math.round(pts * pointValueCents() * n);
  const cost = String(costText ?? '').trim() ? toCents(costText) : estimateCosts(n);
  return { pts, gross, cost, net: gross - cost };
}

// ===================== validação =====================

/** Retorna mensagem de erro ou '' se o resumo diário é válido. */
function validateDay(r) {
  const money = [r.bal, r.gross, r.costs, r.irrf, r.dayLoss, r.maxLoss];
  const counts = [r.n, r.w, r.l, r.z, r.maxC];
  if (money.some(isNaN)) return 'Valor monetário inválido.';
  if (counts.some((x) => !Number.isInteger(x) || x < 0)) return 'Contagens devem ser inteiros ≥ 0.';
  if (r.w + r.l + r.z !== r.n) return 'Vencedoras + perdedoras + zeradas deve ser igual ao nº de operações.';
  if (r.costs < 0 || r.irrf < 0 || r.dayLoss < 0 || r.maxLoss < 0)
    return 'Custos, IRRF e perdas não podem ser negativos.';
  if (r.n === 0 && r.gross !== 0) return 'Resultado diferente de zero exige ao menos 1 operação.';
  return '';
}

/** Retorna mensagem de erro ou '' se a operação é válida (stop/alvo/custo em texto cru). */
function validateOp({ entry, exit, n, stop, target, costText }) {
  if (!(entry > 0 && exit > 0)) return 'Preços inválidos.';
  if (!isValidTick(entry) || !isValidTick(exit)) return `Preços devem ser múltiplos do tick (${db.cfg.tick} pts).`;
  if (!Number.isInteger(n) || n < 1) return 'Contratos deve ser inteiro ≥ 1.';
  if ((stop != null && (isNaN(stop) || stop < 0)) || (target != null && (isNaN(target) || target < 0)))
    return 'Stop/alvo inválidos.';
  if (String(costText).trim() && (isNaN(toCents(costText)) || toCents(costText) < 0)) return 'Custo inválido.';
  return '';
}

// ===================== períodos =====================

/** Intervalo [de, até] (strings ISO) do filtro { mode, from, to }. Comparação é lexicográfica. */
function periodRange(filter, ref = todayISO()) {
  switch (filter.mode) {
    case 'hoje':
      return [ref, ref];
    case 'sem': {
      const s = weekStart(ref);
      return [s, addDays(s, 6)];
    }
    case 'mes':
      return [ref.slice(0, 8) + '01', ref.slice(0, 7) + '-31'];
    case 'per':
      return [filter.from || '0000-00-00', filter.to || '9999-99-99'];
    default:
      return ['0000-00-00', '9999-99-99'];
  }
}

const PERIOD_NAMES = { all: 'Tudo', hoje: 'Hoje', sem: 'Semana', mes: 'Mês', per: 'Personalizado' };

// ===================== consolidação diária =====================

/**
 * REGRA CENTRAL — resumo diário × operações detalhadas (sem dupla contagem):
 *
 *  - Data só com resumo        → vale o resumo (src = 'Resumo').
 *  - Data com operações        → as operações DEFINEM bruto, custos e contagens do dia
 *                                (src = 'Operações'); o resumo, se existir, contribui apenas
 *                                com IRRF, plano cumprido, limites e observações.
 *  - Nunca se somam as duas fontes.
 *
 * Devolve uma linha por data, ordenada, já com `net` = bruto − custos.
 * Uma operação é "vencedora" se o seu LÍQUIDO > 0 e "perdedora" se < 0.
 */
function consolidateDays() {
  const byDate = {};
  db.days.forEach((d) => (byDate[d.date] = { ...d, src: 'Resumo' }));

  const opsByDate = {};
  db.ops.forEach((o) => (opsByDate[o.date] ||= []).push(o));

  for (const date in opsByDate) {
    const ops = opsByDate[date];
    const summary = byDate[date] || { date, irrf: 0, strat: '', plan: '', dayLoss: 0, maxLoss: 0 };
    const nets = ops.map((o) => o.gross - o.cost);
    const wins = nets.filter((x) => x > 0).length;
    const losses = nets.filter((x) => x < 0).length;
    byDate[date] = {
      ...summary,
      src: 'Operações',
      gross: sum(ops.map((o) => o.gross)),
      costs: sum(ops.map((o) => o.cost)),
      n: ops.length,
      w: wins,
      l: losses,
      z: ops.length - wins - losses,
      maxC: Math.max(...ops.map((o) => o.n)),
      strat: summary.strat || ops[0].strat || '',
    };
  }

  return Object.values(byDate)
    .map((d) => ({ ...d, net: d.gross - d.costs }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

// ===================== métricas =====================

/**
 * Indicadores de um conjunto de dias consolidados (líquidos).
 * Payoff, fator de lucro e médias são POR DIA (não por operação), pois dias só com resumo
 * não têm resultado por operação. Divisões por zero retornam null.
 */
function summarize(ds) {
  const ops = sum(ds.map((d) => d.n || 0));
  const wins = sum(ds.map((d) => d.w || 0));
  const losses = sum(ds.map((d) => d.l || 0));
  const posDays = ds.filter((d) => d.net > 0);
  const negDays = ds.filter((d) => d.net < 0);
  const grossProfit = sum(posDays.map((d) => d.net));
  const grossLoss = -sum(negDays.map((d) => d.net));
  const avgWin = posDays.length ? grossProfit / posDays.length : null;
  const avgLoss = negDays.length ? grossLoss / negDays.length : null;
  const net = sum(ds.map((d) => d.net));
  return {
    net,
    gross: sum(ds.map((d) => d.gross)),
    costs: sum(ds.map((d) => d.costs)),
    irrf: sum(ds.map((d) => d.irrf || 0)),
    ops,
    wins,
    losses,
    dayCount: ds.length,
    posDays: posDays.length,
    negDays: negDays.length,
    flatDays: ds.length - posDays.length - negDays.length,
    hitRate: ops ? (wins / ops) * 100 : null,
    avgWin,
    avgLoss,
    payoff: avgWin != null && avgLoss ? avgWin / avgLoss : null,
    profitFactor: grossLoss ? grossProfit / grossLoss : null,
    expectancy: ops ? net / ops : null, // líquido por operação
    bestDay: posDays.length ? Math.max(...posDays.map((d) => d.net)) : null,
    worstDay: negDays.length ? Math.min(...negDays.map((d) => d.net)) : null,
  };
}

/**
 * Curva de capital e drawdown. A curva parte do capital de referência `cap` e soma o líquido
 * de cada dia. Drawdown = pico anterior da curva − valor atual.
 *  equity[i]   capital após o dia i
 *  drawdown[i] queda desde o pico, após o dia i (≥ 0)
 */
function drawdownSeries(ds, cap) {
  let equity = cap;
  let peak = cap;
  let maxDD = 0;
  let maxDDPct = 0;
  const curve = [];
  const drawdown = [];
  ds.forEach((d) => {
    equity += d.net;
    peak = Math.max(peak, equity);
    const dd = peak - equity;
    maxDD = Math.max(maxDD, dd);
    if (cap > 0) maxDDPct = Math.max(maxDDPct, (dd / peak) * 100);
    curve.push(equity);
    drawdown.push(dd);
  });
  const cur = peak - equity;
  return {
    curve,
    drawdown,
    maxDD,
    // Percentual só faz sentido com capital de referência definido (senão o "pico" é só lucro acumulado)
    maxDDPct: cap > 0 ? maxDDPct : null,
    cur,
    curPct: cap > 0 ? (cur / peak) * 100 : null,
  };
}

/** Tudo que o Dashboard precisa para o filtro atual. */
function buildDashboardData(filter) {
  const [from, to] = periodRange(filter);
  const all = consolidateDays();
  const ds = all.filter((d) => d.date >= from && d.date <= to);
  const cap = toCents(db.cfg.cap);
  const taxRows = monthlyTax().filter((r) => r.month >= from.slice(0, 7) && r.month <= to.slice(0, 7));
  return {
    from, to, all, ds, cap,
    stats: summarize(ds),
    dd: drawdownSeries(ds, cap),
    ddAll: drawdownSeries(all, cap),
    taxRows,
  };
}

/** Planejado × realizado no período. */
function plannedVsRealized(ds, stats) {
  const withLimit = ds.filter((d) => d.dayLoss);
  const withPlan = ds.filter((d) => d.plan);
  return {
    metaTotal: db.cfg.meta ? toCents(db.cfg.meta) * stats.dayCount : null,
    plannedLoss: withLimit.length ? sum(withLimit.map((d) => d.dayLoss)) : null,
    observedLoss: withLimit.length ? sum(withLimit.map((d) => d.maxLoss || 0)) : null,
    // Só conta dias em que o plano foi avaliado (campo preenchido)
    planKeptPct: withPlan.length ? (withPlan.filter((d) => d.plan === 'Sim').length / withPlan.length) * 100 : null,
  };
}

// ===================== distribuição e agrupamentos =====================

/** Agrupa linhas com `.net` e resume: itens, líquido total e % de itens positivos. */
function groupBy(rows, keyFn) {
  const groups = {};
  rows.forEach((r) => (groups[keyFn(r) || ''] ||= []).push(r));
  return Object.keys(groups)
    .sort()
    .map((key) => {
      const items = groups[key];
      return {
        key,
        count: items.length,
        net: sum(items.map((x) => x.net)),
        positivePct: (items.filter((x) => x.net > 0).length / items.length) * 100,
      };
    });
}

/**
 * Histograma de resultados (centavos). Os limites das faixas alinham-se a múltiplos da largura,
 * então o zero é sempre uma borda: cada faixa é toda de ganho ou toda de perda.
 */
function histogramBins(values, targetBins = 8) {
  if (!values.length) return [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const raw = (max - min) / targetBins || 100;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const width = [1, 2, 5, 10].map((m) => m * mag).find((w) => w >= raw);
  const start = Math.floor(min / width) * width;
  const count = Math.floor((max - start) / width) + 1;
  const bins = Array.from({ length: count }, (_, i) => ({ from: start + i * width, to: start + (i + 1) * width, count: 0 }));
  values.forEach((v) => bins[Math.floor((v - start) / width)].count++);
  return bins;
}

// ===================== risco =====================

/** Situação de um uso contra um limite (0 = sem limite). */
function limitStatus(used, max) {
  if (!max) return { level: 'none', pct: null };
  const pct = (used / max) * 100;
  return { level: pct > 100 ? 'over' : pct >= 100 ? 'hit' : pct >= 80 ? 'warn' : 'ok', pct };
}

/** Linhas de controle de risco para a data de referência (perdas são positivas). */
function riskStatus(ref) {
  const c = db.cfg;
  const all = consolidateDays();
  const lossBetween = (a, b) => -Math.min(0, sum(all.filter((d) => d.date >= a && d.date <= b).map((d) => d.net)));
  const week = weekStart(ref);
  const dayLoss = lossBetween(ref, ref);
  const day = all.find((d) => d.date === ref) || { n: 0, maxC: 0, net: 0 };
  const dd = drawdownSeries(all, toCents(c.cap));
  const row = (label, kind, used, max) => ({ label, kind, used, max, ...limitStatus(used, max) });
  return {
    metaReached: !!c.meta && day.net >= toCents(c.meta),
    rows: [
      row('Perda no dia', 'money', dayLoss, toCents(c.dayLoss)),
      row('Perda na semana', 'money', lossBetween(week, addDays(week, 6)), toCents(c.weekLoss)),
      row('Perda no mês', 'money', lossBetween(ref.slice(0, 8) + '01', ref.slice(0, 7) + '-31'), toCents(c.monLoss)),
      row('Stop financeiro diário', 'money', dayLoss, toCents(c.stopDay)),
      row('Drawdown atual', 'money', dd.cur, toCents(c.maxDD)),
      row('Operações no dia', 'count', day.n, c.maxOps),
      row('Contratos máx. no dia', 'count', day.maxC || 0, c.maxCt),
    ],
  };
}

/** Risco de uma operação planejada e contratos máximos sugeridos (arredondados para baixo). */
function calcRisk(stop, target, n) {
  const c = db.cfg;
  if (!(stop > 0) || !(n >= 1)) return null;
  const cap = toCents(c.cap);
  const risk = Math.round(stop * pointValueCents() * n) + estimateCosts(n);
  const perContract = Math.round(stop * pointValueCents()) + Math.round((c.corr + c.emol + c.slip * c.pv) * 100);
  const budget = Math.round((cap * c.riskPct) / 100) - toCents(c.outros);
  let maxContracts = perContract > 0 && budget > 0 ? Math.floor(budget / perContract) : 0;
  if (c.maxCt) maxContracts = Math.min(maxContracts, c.maxCt);
  const riskPct = cap ? (risk / cap) * 100 : null;
  const rr = target > 0 ? target / stop : null;
  return {
    risk, riskPct, rr, maxContracts,
    capDefined: cap > 0,
    riskAbove: riskPct != null && riskPct > c.riskPct,
    rrBelow: rr != null && rr < c.minRR,
    contractsAbove: !!c.maxCt && n > c.maxCt,
  };
}

// ===================== fiscal =====================

/**
 * Apuração mensal de day trade — ESTIMATIVA, nunca DARF oficial.
 * Alíquota, fonte e vigência são informadas pelo usuário (db.cfg); sem alíquota não há imposto.
 *
 * Para cada mês, em ordem cronológica:
 *  1. result    = soma dos dias do mês (líquido se cfg.dedCustos, senão bruto).
 *  2. Prejuízo  : result < 0 → soma ao saldo de prejuízo a compensar (carry);
 *                 result > 0 → compensa até o limite do saldo (compensated).
 *  3. base      = result − compensated (nunca negativa).
 *  4. tax       = base × alíquota.
 *  5. darf      = max(0, tax − irrf + ajuste manual). O IRRF entra uma única vez.
 *     Se irrf > tax, a diferença aparece em excessIrrf e NÃO é compensada automaticamente.
 *  6. status    : 'Informe a alíquota' · 'Sem DARF' · 'A pagar' · 'PENDENTE' (mês passado sem
 *                 pagamento) · 'Pago' · 'DIVERGENTE' (valor pago ≠ DARF estimado).
 * O saldo inicial de prejuízo vem de cfg.prejIni.
 */
function monthlyTax() {
  const c = db.cfg;
  const rate = c.aliq === '' || isNaN(parseBR(c.aliq)) ? null : parseBR(c.aliq);
  const currentMonth = todayISO().slice(0, 7);

  const byMonth = {};
  consolidateDays().forEach((d) => (byMonth[d.date.slice(0, 7)] ||= []).push(d));

  let carry = toCents(c.prejIni || 0);
  return Object.keys(byMonth)
    .sort()
    .map((month) => {
      const pay = db.tax[month] || {};
      const days = byMonth[month];
      const result = sum(days.map((d) => (c.dedCustos ? d.net : d.gross)));
      const irrf = sum(days.map((d) => d.irrf || 0));

      let compensated = 0;
      if (result < 0) carry += -result;
      else {
        compensated = Math.min(carry, result);
        carry -= compensated;
      }

      const base = Math.max(0, result - compensated);
      const tax = rate == null ? null : Math.round((base * rate) / 100);
      const darf = tax == null ? null : Math.max(0, tax - irrf + (pay.adj || 0));
      const excessIrrf = tax != null && irrf > tax ? irrf - tax : 0;

      let status;
      if (rate == null) status = 'Informe a alíquota';
      else if (darf === 0 && pay.pago == null) status = 'Sem DARF';
      else if (pay.pago == null) status = month < currentMonth ? 'PENDENTE' : 'A pagar';
      else status = pay.pago !== darf ? 'DIVERGENTE' : 'Pago';

      return { month, result, irrf, compensated, carry, base, tax, darf, excessIrrf, pay, status };
    });
}

// ===================== backup =====================

/** Valida a estrutura de um JSON importado antes de tocar nos dados. */
function isValidBackup(o) {
  const isInt = Number.isInteger;
  const isoDate = (s) => /^\d{4}-\d\d-\d\d$/.test(s);
  return !!(
    o && typeof o === 'object' &&
    o.cfg && typeof o.cfg === 'object' && o.cfg.pv > 0 && o.cfg.tick > 0 &&
    Array.isArray(o.days) && Array.isArray(o.ops) && o.tax && typeof o.tax === 'object' &&
    o.days.every((d) => isoDate(d.date) && [d.gross, d.costs, d.n, d.w, d.l, d.z].every(isInt) && d.w + d.l + d.z === d.n) &&
    o.ops.every((x) => isoDate(x.date) && [x.gross, x.cost, x.n].every(isInt) && x.n >= 1)
  );
}
