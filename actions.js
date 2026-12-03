/**
 * actions.js — handlers de eventos: leem formulários, chamam validações/cálculos,
 * alteram `db`, salvam e redesenham. Também exportações (CSV/JSON) e importação.
 */

const val = (id) => $(id).value;

function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
}

/** CSV compatível com Excel pt-BR: UTF-8 com BOM, separador ';'. */
function downloadCsv(name, head, rows) {
  const quote = (x) => '"' + String(x ?? '').replace(/"/g, '""') + '"';
  const text = [head, ...rows].map((r) => r.map(quote).join(';')).join('\r\n');
  download(name, '\ufeff' + text, 'text/csv;charset=utf-8');
}

// ---------- gráficos e navegação de dia ----------

function selectDay(date) {
  selectedDay = date;
  render();
}
function shiftHeatMonth(delta) {
  const [from, to] = periodRange(filter);
  const ds = consolidateDays().filter((d) => d.date >= from && d.date <= to);
  const current = heatMonth || (ds.length ? ds[ds.length - 1].date.slice(0, 7) : todayISO().slice(0, 7));
  heatMonth = addMonths(current, delta);
  render();
}

// ---------- resumo diário ----------

function updateDayNet() {
  $('d_net').innerHTML = pnl(toCents(val('d_gross') || 0) - toCents(val('d_costs') || 0));
}

function editDay(date) {
  editingDay = date;
  render();
  scrollTo(0, 0);
}

function saveDay(e) {
  e.preventDefault();
  const rec = {
    date: val('d_date'),
    bal: toCents(val('d_bal') || 0), gross: toCents(val('d_gross') || 0),
    n: +val('d_n'), w: +val('d_w'), l: +val('d_l'), z: +val('d_z'), maxC: +val('d_maxC'),
    costs: toCents(val('d_costs') || 0), irrf: toCents(val('d_irrf') || 0),
    dayLoss: toCents(val('d_dayLoss') || 0), maxLoss: toCents(val('d_maxLoss') || 0),
    strat: val('d_strat'), emo: val('d_emo'), plan: val('d_plan'), obs: val('d_obs'),
  };
  const error = validateDay(rec);
  if (error) return alert(error), false;

  const exists = db.days.some((x) => x.date === rec.date);
  if (exists && editingDay !== rec.date && !confirm(`Já existe lançamento em ${brDate(rec.date)}. Substituir?`)) return false;

  db.days = db.days.filter((x) => x.date !== editingDay && x.date !== rec.date);
  db.days.push(rec);
  saveDb();
  editingDay = null;
  render();
  return false;
}

function deleteDay(date) {
  if (!confirm(`Excluir o lançamento de ${brDate(date)}?`)) return;
  db.days = db.days.filter((x) => x.date !== date);
  saveDb();
  render();
}

// ---------- operações ----------

function currentOpResult() {
  return calcOperation(val('o_side'), parseBR(val('o_entry')), parseBR(val('o_exit')), +val('o_n'), val('o_cost'));
}

function updateOpResult() {
  const r = currentOpResult();
  $('o_res').innerHTML = r
    ? `Resultado: <b>${dec2(r.pts)} pts</b> · bruto ${pnl(r.gross)} · custos ${brl(r.cost)} · líquido <b>${pnl(r.net)}</b>`
    : 'Informe preços e contratos.';
}

function editOp(id) {
  editingOp = id;
  render();
  scrollTo(0, 0);
}

function saveOp(e) {
  e.preventDefault();
  const input = {
    entry: parseBR(val('o_entry')), exit: parseBR(val('o_exit')), n: +val('o_n'),
    stop: val('o_stop') ? parseBR(val('o_stop')) : null,
    target: val('o_target') ? parseBR(val('o_target')) : null,
    costText: val('o_cost'),
  };
  const error = validateOp(input);
  if (error) return alert(error), false;
  if (db.cfg.maxCt && input.n > db.cfg.maxCt && !confirm(`Acima do máximo de contratos (${db.cfg.maxCt}). Salvar mesmo assim?`)) return false;

  const r = currentOpResult();
  const op = {
    id: editingOp || Date.now(),
    date: val('o_date'), time: val('o_time'), side: val('o_side'),
    entry: input.entry, exit: input.exit, n: input.n, stop: input.stop, target: input.target,
    pts: r.pts, gross: r.gross, cost: r.cost,
    strat: val('o_strat'), setup: val('o_setup'), obs: val('o_obs'),
  };
  db.ops = db.ops.filter((x) => x.id != op.id);
  db.ops.push(op);
  saveDb();
  editingOp = null;
  render();
  return false;
}

function deleteOp(id) {
  if (!confirm('Excluir esta operação?')) return;
  db.ops = db.ops.filter((x) => x.id != id);
  saveDb();
  render();
}

// ---------- risco ----------

function updateRiskCalc() {
  $('r_out').innerHTML = riskCalcHtml(calcRisk(parseBR(val('r_stop')), parseBR(val('r_tg')), +val('r_n')));
}

// ---------- impostos ----------

function saveTaxPayment(e) {
  e.preventDefault();
  const paid = val('t_pago').trim() ? toCents(val('t_pago')) : null;
  const adj = toCents(val('t_adj') || 0);
  if ((paid != null && (isNaN(paid) || paid < 0)) || isNaN(adj)) return alert('Valor inválido.'), false;
  db.tax[editingTaxMonth] = { venc: val('t_venc'), pago: paid, dp: val('t_dp'), id: val('t_id'), adj };
  saveDb();
  editingTaxMonth = null;
  render();
  return false;
}

// ---------- exportações CSV ----------

function exportTaxCsv() {
  downloadCsv(
    'impostos.csv',
    ['Mes', 'Resultado fiscal', 'Prejuizo compensado', 'Prejuizo a compensar', 'Base', 'Imposto estimado', 'IRRF', 'DARF estimado', 'Valor pago', 'Data pagto', 'Vencimento', 'Situacao', 'Obs'],
    monthlyTax().map((x) => [x.month, centsToText(x.result), centsToText(x.compensated), centsToText(x.carry), centsToText(x.base),
      x.tax == null ? '' : centsToText(x.tax), centsToText(x.irrf), x.darf == null ? '' : centsToText(x.darf),
      x.pay.pago == null ? '' : centsToText(x.pay.pago), x.pay.dp || '', x.pay.venc || '', x.status, x.pay.id || ''])
  );
}

function exportDaysCsv() {
  const [from, to] = periodRange(filter);
  downloadCsv(
    'dias.csv',
    ['Data', 'Bruto', 'Custos', 'Liquido', 'Operacoes', 'Vencedoras', 'Perdedoras', 'Zeradas', 'Max contratos', 'IRRF', 'Estrategia', 'Plano', 'Fonte'],
    consolidateDays().filter((d) => d.date >= from && d.date <= to).map((d) => [brDate(d.date), centsToText(d.gross), centsToText(d.costs), centsToText(d.net), d.n, d.w, d.l, d.z, d.maxC, centsToText(d.irrf || 0), d.strat, d.plan, d.src])
  );
}

function exportOpsCsv() {
  const [from, to] = periodRange(filter);
  downloadCsv(
    'operacoes.csv',
    ['Data', 'Hora', 'Lado', 'Entrada', 'Saida', 'Contratos', 'Pontos', 'Bruto', 'Custos', 'Liquido', 'Estrategia', 'Setup', 'Obs'],
    db.ops.filter((o) => o.date >= from && o.date <= to).map((o) => [brDate(o.date), o.time, o.side, o.entry, o.exit, o.n, String(o.pts).replace('.', ','), centsToText(o.gross), centsToText(o.cost), centsToText(o.gross - o.cost), o.strat, o.setup, o.obs])
  );
}

// ---------- configurações, backup e limpeza ----------

function saveSettings(e) {
  e.preventDefault();
  const cfg = { ...db.cfg };
  for (const [key, label] of CONFIG_FIELDS) {
    const raw = val('c_' + key);
    if (CONFIG_TEXT_FIELDS.includes(key)) cfg[key] = raw;
    else if (key === 'aliq' && raw.trim() === '') cfg[key] = ''; // alíquota vazia é válida: sem imposto
    else {
      const n = parseBR(raw);
      if (isNaN(n) || n < 0) return alert('Valor inválido em: ' + label), false;
      cfg[key] = n;
    }
  }
  if (!(cfg.pv > 0) || !(cfg.tick > 0)) return alert('Valor por ponto e tick devem ser maiores que zero.'), false;
  cfg.dedCustos = $('c_dedCustos').checked;
  cfg.aliqOk = $('c_aliqOk').checked;
  db.cfg = cfg;
  saveDb();
  alert('Configurações salvas.');
  render();
  return false;
}

function exportBackup() {
  download(`wtc-backup-${todayISO()}.json`, JSON.stringify(db, null, 1), 'application/json');
}

function importBackup(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    let parsed;
    try {
      parsed = JSON.parse(reader.result);
    } catch (e) {
      return alert('Arquivo não é um JSON válido.');
    }
    if (!isValidBackup(parsed)) return alert('Formato inválido: nada foi alterado.');
    const msg = `Substituir TODOS os dados atuais (${db.days.length} dias, ${db.ops.length} operações) pelos do arquivo (${parsed.days.length} dias, ${parsed.ops.length} operações)? Recomenda-se exportar um backup antes.`;
    if (!confirm(msg)) return;
    db = mergeWithDefaults(parsed);
    saveDb();
    render();
  };
  reader.readAsText(file);
}

function clearAllData() {
  if (!confirm('Apagar TODOS os dados? Esta ação não pode ser desfeita.')) return;
  if (!confirm('Tem certeza? Exporte um backup antes se precisar.')) return;
  db = defaultDb();
  saveDb();
  render();
}
