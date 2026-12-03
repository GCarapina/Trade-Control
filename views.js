/**
 * views.js — monta o HTML de cada tela. Só lê dados prontos de calculations.js/charts.js
 * e o estado de app.js (view, filter, editing*, heatMonth, selectedDay, riskDate).
 */

// ---------- componentes pequenos ----------

const field = (id, label, value, attrs = '') =>
  `<label>${label}<input id="${id}" value="${esc(value ?? '')}" ${attrs}></label>`;

const selectField = (id, label, value, options) =>
  `<label>${label}<select id="${id}">${options
    .map((o) => `<option ${o === value ? 'selected' : ''}>${o}</option>`)
    .join('')}</select></label>`;

const tableRow = (cells) =>
  `<tr>${cells.map((c, i) => `<td class="${i ? '' : 't'}">${c}</td>`).join('')}</tr>`;

const table = (heads, rows) =>
  `<div class="tw"><table><tr>${heads.map((h, i) => `<th class="${i ? '' : 't'}">${h}</th>`).join('')}</tr>` +
  (rows.join('') || `<tr><td class="t" colspan="${heads.length}">Sem registros.</td></tr>`) +
  '</table></div>';

const kpi = (label, value) => `<div class="k"><small>${label}</small><b>${value}</b></div>`;
const section = (title, body) => `<div class="card"><h3>${title}</h3>${body}</div>`;

const LEVEL_TEXT = {
  none: 'sem limite',
  ok: '<span class="p">OK ✓</span>',
  warn: '<b class="w">ATENÇÃO ▲</b>',
  hit: '<b class="n">ATINGIDO ✖</b>',
  over: '<b class="n">ULTRAPASSADO ✖</b>',
};

// ---------- Dashboard ----------

function periodDescription(data) {
  const name = PERIOD_NAMES[filter.mode];
  if (!data.ds.length) return `${name}: sem dias operados`;
  const first = brDate(data.ds[0].date);
  const last = brDate(data.ds[data.ds.length - 1].date);
  return `${name}: ${first} a ${last} · ${data.ds.length} dias operados`;
}

function dayDetail(date) {
  if (!date) return '<p class="mu">Clique em um dia do calendário para ver as operações.</p>';
  const day = consolidateDays().find((d) => d.date === date);
  const ops = db.ops.filter((o) => o.date === date);
  if (!day) return `<p class="mu">Sem lançamentos em ${brDate(date)}.</p>`;
  return (
    `<p><b>${brDate(date)}</b> · bruto ${pnl(day.gross)} · custos ${brl(day.costs)} · líquido ${pnl(day.net)} · ` +
    `${day.n} operações · fonte: ${day.src}</p>` +
    (ops.length
      ? table(['Hora', 'Lado', 'Entrada', 'Saída', 'Ctr', 'Pontos', 'Líquido', 'Estratégia'],
          ops.sort((a, b) => (a.time < b.time ? -1 : 1)).map((o) =>
            tableRow([o.time, o.side, o.entry, o.exit, o.n, dec2(o.pts), pnl(o.gross - o.cost), esc(o.strat)])))
      : '<p class="mu">Este dia foi lançado só como resumo (sem operações detalhadas).</p>')
  );
}

function renderDashboard() {
  const data = buildDashboardData(filter);
  const { ds, stats: s, dd, ddAll, taxRows, cap } = data;
  const plan = plannedVsRealized(ds, s);
  const periodText = periodDescription(data);
  const taxTotal = (key) => (taxRows.length && taxRows.every((r) => r[key] != null) ? brl(sum(taxRows.map((r) => r[key]))) : '—');

  // Mês exibido no calendário: o escolhido pelo usuário ou o último dia do período filtrado
  const month = heatMonth || (ds.length ? ds[ds.length - 1].date.slice(0, 7) : todayISO().slice(0, 7));
  const detailedOps = db.ops.filter((o) => o.date >= data.from && o.date <= data.to);

  const cards = [
    ['Resultado bruto', pnl(s.gross)], ['Resultado líquido', pnl(s.net)],
    ['Operações', s.ops], ['Dias operados', s.dayCount],
    ['Dias + / − / =', `${s.posDays} / ${s.negDays} / ${s.flatDays}`], ['Taxa de acerto', pct(s.hitRate)],
    ['Lucro médio/dia (líq.)', s.avgWin == null ? '—' : brl(s.avgWin)],
    ['Prejuízo médio/dia (líq.)', s.avgLoss == null ? '—' : brl(-s.avgLoss)],
    ['Payoff', dec2(s.payoff)], ['Fator de lucro', dec2(s.profitFactor)],
    ['Expectativa/operação (líq.)', s.expectancy == null ? '—' : brl(Math.round(s.expectancy))],
    ['Maior ganho diário', s.bestDay == null ? '—' : pnl(s.bestDay)],
    ['Maior perda diária', s.worstDay == null ? '—' : pnl(s.worstDay)],
    ['Drawdown máx. (período)', `${brl(dd.maxDD)} (${pct(dd.maxDDPct || null)})`],
    ['Drawdown atual', `${brl(dd.cur)} (${pct(dd.curPct)})`],
    ['Drawdown máx. histórico', `${brl(ddAll.maxDD)} (${pct(ddAll.maxDDPct || null)})`],
    ['Custos totais', brl(s.costs)], ['IRRF retido', brl(s.irrf)],
    ['Imposto estimado*', taxTotal('tax')], ['DARF estimado*', taxTotal('darf')],
  ];

  return `<h2>Dashboard</h2>
    <p class="mu"><b>${periodText}</b>. Métricas em valores líquidos (bruto − custos), salvo onde indicado. Payoff, fator de lucro e médias: por dia.</p>
    <div class="g">${cards.map(([l, v]) => kpi(l, v)).join('')}</div>
    <p class="mu">*Estimativa pendente de validação (ver Impostos e DARF).${cap ? '' : ' Defina o capital em Configurações para drawdown percentual.'}</p>
    ${section('Curva de capital (líquido acumulado)', equityChart(ds, dd, cap, periodText))}
    ${section('Resultado líquido por dia', dailyPnlChart(ds))}
    ${section('Drawdown (líquido)', drawdownChart(ds, dd))}
    ${section('Calendário mensal (líquido por dia)', calendarHeatmap(ds, month, selectedDay) + dayDetail(selectedDay))}
    ${section('Distribuição do resultado por operação (líquido)', histogramChart(detailedOps))}
    ${section('Planejado × realizado', table(['Item', 'Planejado', 'Realizado'], [
      tableRow(['Líquido vs meta diária × dias', plan.metaTotal == null ? 'sem meta' : brl(plan.metaTotal), pnl(s.net)]),
      tableRow(['Perda máxima diária (dias com limite)', plan.plannedLoss == null ? '—' : brl(plan.plannedLoss), plan.observedLoss == null ? '—' : brl(plan.observedLoss)]),
      tableRow(['Dias com plano cumprido', '100%', pct(plan.planKeptPct)]),
    ]))}`;
}

// ---------- Lançamento diário ----------

function renderDailyEntry() {
  const blank = { date: todayISO(), w: 0, l: 0, z: 0, n: 0, gross: 0, costs: 0, irrf: 0, bal: 0, maxC: 0, dayLoss: toCents(db.cfg.dayLoss || 0), maxLoss: 0, plan: 'Sim' };
  const d = db.days.find((x) => x.date === editingDay) || blank;
  const m = centsToText;
  const rows = consolidateDays().reverse().map((x) =>
    tableRow([
      brDate(x.date), pnl(x.gross), brl(x.costs), pnl(x.net), x.n, `${x.w}/${x.l}/${x.z}`, brl(x.irrf || 0), x.plan || '', x.src,
      db.days.some((y) => y.date === x.date)
        ? `<button class="l" onclick="editDay('${x.date}')">Editar</button><button class="l" onclick="deleteDay('${x.date}')">Excluir</button>`
        : 'só operações',
    ]));

  return `<h2>Lançamento diário</h2>
    <form class="card" onsubmit="return saveDay(event)">
      <div class="f">
        ${field('d_date', 'Data da sessão', d.date, 'type="date" required')}
        ${field('d_bal', 'Saldo inicial (R$)', m(d.bal), 'inputmode="decimal"')}
        ${field('d_gross', 'Resultado bruto (R$)', m(d.gross), 'inputmode="decimal" oninput="updateDayNet()"')}
        ${field('d_n', 'Nº de operações', d.n, 'type="number" min="0"')}
        ${field('d_w', 'Vencedoras', d.w, 'type="number" min="0"')}
        ${field('d_l', 'Perdedoras', d.l, 'type="number" min="0"')}
        ${field('d_z', 'Zeradas', d.z, 'type="number" min="0"')}
        ${field('d_maxC', 'Máx. contratos simultâneos', d.maxC, 'type="number" min="0"')}
        ${field('d_costs', 'Custos totais (R$)', m(d.costs), 'inputmode="decimal" oninput="updateDayNet()"')}
        ${field('d_irrf', 'IRRF (R$)', m(d.irrf), 'inputmode="decimal"')}
        ${field('d_dayLoss', 'Limite de perda planejado (R$)', m(d.dayLoss), 'inputmode="decimal"')}
        ${field('d_maxLoss', 'Perda máxima observada (R$)', m(d.maxLoss), 'inputmode="decimal"')}
        ${field('d_strat', 'Estratégia', d.strat)}
        ${field('d_emo', 'Avaliação emocional', d.emo)}
        ${selectField('d_plan', 'Plano cumprido?', d.plan, ['Sim', 'Parcial', 'Não'])}
      </div>
      ${field('d_obs', 'Observações', d.obs)}
      <p>Resultado líquido: <b id="d_net"></b></p>
      <button class="b">Salvar dia</button>
      ${editingDay ? '<button type="button" class="b s" onclick="editingDay=null;render()">Cancelar edição</button>' : ''}
    </form>
    ${table(['Data', 'Bruto', 'Custos', 'Líquido', 'Ops', 'V/P/Z', 'IRRF', 'Plano', 'Fonte nos totais', ''], rows)}
    <p class="mu">Se houver operações detalhadas na mesma data, elas definem resultado, custos e contagens; o resumo mantém IRRF, plano e observações. Nunca são somados.</p>`;
}

// ---------- Operações ----------

function renderOperations() {
  const o = db.ops.find((x) => x.id == editingOp) || { date: todayISO(), time: '', side: 'Compra', entry: '', exit: '', n: 1, stop: '', target: '', strat: '', setup: '', obs: '' };
  const rows = db.ops
    .slice()
    .sort((a, b) => (b.date + b.time < a.date + a.time ? -1 : 1))
    .map((x) =>
      tableRow([
        brDate(x.date), x.time, x.side, x.entry, x.exit, x.n, dec2(x.pts), pnl(x.gross), brl(x.cost), pnl(x.gross - x.cost), esc(x.strat),
        `<button class="l" onclick="editOp(${x.id})">Editar</button><button class="l" onclick="deleteOp(${x.id})">Excluir</button>`,
      ]));

  return `<h2>Operações</h2>
    <form class="card" onsubmit="return saveOp(event)">
      <div class="f">
        ${field('o_date', 'Data', o.date, 'type="date" required')}
        ${field('o_time', 'Horário', o.time, 'type="time"')}
        ${selectField('o_side', 'Direção', o.side, ['Compra', 'Venda'])}
        ${field('o_entry', 'Preço de entrada (pts)', o.entry, 'inputmode="decimal" oninput="updateOpResult()" required')}
        ${field('o_exit', 'Preço de saída (pts)', o.exit, 'inputmode="decimal" oninput="updateOpResult()" required')}
        ${field('o_n', 'Contratos', o.n, 'type="number" min="1" oninput="updateOpResult()"')}
        ${field('o_stop', 'Stop planejado (pts)', o.stop, 'inputmode="decimal"')}
        ${field('o_target', 'Alvo planejado (pts)', o.target, 'inputmode="decimal"')}
        ${field('o_cost', 'Custos (R$, vazio = estimativa)', o.cost == null ? '' : centsToText(o.cost), 'inputmode="decimal" oninput="updateOpResult()"')}
        ${field('o_strat', 'Estratégia', o.strat)}
        ${field('o_setup', 'Setup', o.setup)}
        ${field('o_obs', 'Observações', o.obs)}
      </div>
      <p id="o_res"></p>
      <button class="b">Salvar operação</button>
      ${editingOp ? '<button type="button" class="b s" onclick="editingOp=null;render()">Cancelar edição</button>' : ''}
    </form>
    ${table(['Data', 'Hora', 'Lado', 'Entrada', 'Saída', 'Ctr', 'Pontos', 'Bruto', 'Custos', 'Líquido', 'Estratégia', ''], rows)}`;
}

// ---------- Gestão de risco ----------

function renderRisk() {
  const ref = riskDate || todayISO();
  const status = riskStatus(ref);
  const rows = status.rows.map((r) =>
    tableRow([
      r.label,
      r.kind === 'money' ? brl(r.used) : r.used,
      r.max ? (r.kind === 'money' ? brl(r.max) : r.max) : 'sem limite',
      `${LEVEL_TEXT[r.level]}${r.pct == null ? '' : ' (' + pct(r.pct) + ')'}`,
    ]));

  return `<h2>Gestão de risco</h2>
    <div class="wr">Ferramenta de acompanhamento: não envia ordens e não bloqueia operações na corretora. A disciplina é sua.</div>
    <div class="fl"><label>Data de referência<input type="date" value="${ref}" onchange="riskDate=this.value;render()"></label></div>
    ${status.metaReached ? '<div class="ok">Meta diária atingida: considere encerrar.</div>' : ''}
    ${table(['Controle', 'Uso', 'Limite', 'Situação'], rows)}
    <div class="card"><h3>Calculadora de risco da operação</h3>
      <div class="f">
        ${field('r_stop', 'Stop (pts)', '200', 'inputmode="decimal" oninput="updateRiskCalc()"')}
        ${field('r_tg', 'Alvo (pts)', '400', 'inputmode="decimal" oninput="updateRiskCalc()"')}
        ${field('r_n', 'Contratos', '1', 'type="number" min="1" oninput="updateRiskCalc()"')}
      </div>
      <div id="r_out"></div>
    </div>`;
}

function riskCalcHtml(r) {
  if (!r) return 'Informe stop e contratos.';
  const c = db.cfg;
  return (
    `<p>Risco estimado (stop + custos): <b>${brl(r.risk)}</b>${r.riskPct != null ? ' = ' + pct(r.riskPct) + ' do capital' : ''} · R/R: <b>${dec2(r.rr)}</b></p>` +
    (r.capDefined
      ? `<p>Contratos máximos sugeridos (${dec2(c.riskPct)}% do capital): <b>${r.maxContracts}</b></p>`
      : '<p class="mu">Defina o capital em Configurações para sugerir contratos.</p>') +
    (r.riskAbove ? '<div class="al">Risco acima do percentual máximo por operação ✖</div>' : '') +
    (r.rrBelow ? `<div class="al">Relação risco/retorno abaixo do mínimo (${dec2(c.minRR)}) ✖</div>` : '') +
    (r.contractsAbove ? '<div class="al">Contratos acima do máximo ✖</div>' : '')
  );
}

// ---------- Impostos e DARF ----------

function renderTaxes() {
  const c = db.cfg;
  const rows = monthlyTax();
  const editing = rows.find((x) => x.month === editingTaxMonth);
  const alerts = rows.filter((x) => x.status === 'PENDENTE' || x.status === 'DIVERGENTE');

  return `<h2>Impostos e DARF</h2>
    <div class="wr">Estimativa pendente de validação${c.aliqOk ? ' (você marcou as regras como conferidas)' : ''}. Não é DARF oficial e nada é transmitido à Receita. Alíquota, código e prazos são parâmetros seus (Configurações): confirme em fonte oficial antes de pagar. Só day trade em WIN; IRRF excedente não é compensado automaticamente.</div>
    ${alerts.map((x) => `<div class="al">Mês ${brMonth(x.month)}: ${x.status} ✖</div>`).join('')}
    ${table(['Mês', 'Resultado fiscal', 'Prej. compensado', 'Prej. a compensar', 'Base', 'Imposto estimado', 'IRRF', 'DARF estimado', 'Pago', 'Situação', ''],
      rows.map((x) => tableRow([
        brMonth(x.month), pnl(x.result), brl(x.compensated), brl(x.carry), brl(x.base),
        x.tax == null ? '—' : brl(x.tax), brl(x.irrf), x.darf == null ? '—' : brl(x.darf),
        x.pay.pago == null ? '—' : brl(x.pay.pago), x.status,
        `<button class="l" onclick="editingTaxMonth='${x.month}';render()">Registrar</button>`,
      ])))}
    <p class="mu">Resultado fiscal = ${c.dedCustos ? 'bruto − custos' : 'bruto'} (configurável). DARF = imposto − IRRF ± ajuste manual, mínimo 0. Prejuízos acumulam e são compensados contra meses positivos seguintes.</p>
    ${editing ? `<form class="card" onsubmit="return saveTaxPayment(event)"><h3>Mês ${brMonth(editing.month)}</h3>
      <div class="f">
        ${field('t_venc', 'Vencimento (informado por você)', editing.pay.venc || '', 'type="date"')}
        ${field('t_pago', 'Valor pago (R$, vazio = não pago)', editing.pay.pago == null ? '' : centsToText(editing.pay.pago))}
        ${field('t_dp', 'Data do pagamento', editing.pay.dp || '', 'type="date"')}
        ${field('t_id', 'Identificador / obs. do DARF', editing.pay.id || '')}
        ${field('t_adj', 'Ajuste manual no DARF (R$)', centsToText(editing.pay.adj || 0))}
      </div>
      <button class="b">Salvar</button><button type="button" class="b s" onclick="editingTaxMonth=null;render()">Fechar</button></form>` : ''}
    <button class="b" onclick="exportTaxCsv()">Exportar resumo mensal (CSV)</button>`;
}

// ---------- Relatórios ----------

function renderReports() {
  const [from, to] = periodRange(filter);
  const ds = consolidateDays().filter((d) => d.date >= from && d.date <= to);
  const ops = db.ops.filter((o) => o.date >= from && o.date <= to).map((o) => ({ ...o, net: o.gross - o.cost }));
  const weekdays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const heads = ['Grupo', 'Itens', 'Líquido', '% positivos'];
  const groupTable = (rows, keyFn) =>
    table(heads, groupBy(rows, keyFn).map((g) => tableRow([esc(g.key || '(vazio)'), g.count, pnl(g.net), pct(g.positivePct)])));

  return `<h2>Relatórios</h2>
    <p class="mu">Todos os valores são líquidos. Mesmo filtro de período do Dashboard.</p>
    <button class="b" onclick="exportDaysCsv()">CSV dias</button>
    <button class="b" onclick="exportOpsCsv()">CSV operações</button>
    <button class="b" onclick="exportTaxCsv()">CSV impostos</button>
    <h3>Por dia da semana (dias)</h3>${groupTable(ds, (d) => weekdays[new Date(d.date + 'T12:00:00').getDay()])}
    <h3>Por estratégia (dias)</h3>${groupTable(ds, (d) => d.strat)}
    <h3>Por setup (operações)</h3>${groupTable(ops, (o) => o.setup)}
    <h3>Por máx. de contratos (dias)</h3>${groupTable(ds, (d) => String(d.maxC || 0).padStart(3, '0'))}
    <h3>Por faixa horária (operações)</h3>${groupTable(ops.filter((o) => o.time), (o) => o.time.slice(0, 2) + 'h')}
    <p class="mu">Poucos dados geram médias pouco confiáveis.</p>`;
}

// ---------- Configurações ----------

const CONFIG_FIELDS = [
  ['pv', 'Valor por ponto (R$/contrato)'], ['tick', 'Tick (pts)'],
  ['corr', 'Corretagem por contrato (R$, ida e volta)'], ['emol', 'Emolumentos/tarifas por contrato (R$)'],
  ['outros', 'Outros custos por operação (R$)'], ['slip', 'Slippage estimado (pts, opcional)'],
  ['cap', 'Capital de referência (R$)'], ['dayLoss', 'Limite de perda diária (R$)'],
  ['weekLoss', 'Limite de perda semanal (R$)'], ['monLoss', 'Limite de perda mensal (R$)'],
  ['stopDay', 'Stop financeiro diário (R$)'], ['riskPct', 'Risco máx. por operação (% do capital)'],
  ['meta', 'Meta diária (R$, opcional)'], ['maxOps', 'Máx. operações/dia'], ['maxCt', 'Máx. contratos'],
  ['maxDD', 'Drawdown máximo permitido (R$)'], ['minRR', 'R/R mínimo'],
  ['aliq', 'Alíquota IR day trade (%) – informe da fonte oficial'], ['aliqFonte', 'Fonte da alíquota'],
  ['aliqVig', 'Vigência'], ['codigo', 'Código de receita (informado por você)'],
  ['prejIni', 'Prejuízo day trade anterior compensável (R$)'],
];
const CONFIG_TEXT_FIELDS = ['aliqFonte', 'aliqVig', 'codigo'];

function renderSettings() {
  return `<h2>Configurações</h2>
    <div class="wr">Valores iniciais de WIN (R$ 0,20/ponto, tick 5) e custos zerados são pontos de partida: confirme com a B3 e sua corretora. Alíquota e código fiscais ficam vazios de propósito.</div>
    <form class="card" onsubmit="return saveSettings(event)">
      <div class="f">${CONFIG_FIELDS.map(([k, label]) => field('c_' + k, label, CONFIG_TEXT_FIELDS.includes(k) ? db.cfg[k] : numToText(db.cfg[k]))).join('')}</div>
      <label><input type="checkbox" id="c_dedCustos" style="width:auto" ${db.cfg.dedCustos ? 'checked' : ''}> Deduzir custos do resultado fiscal</label>
      <label><input type="checkbox" id="c_aliqOk" style="width:auto" ${db.cfg.aliqOk ? 'checked' : ''}> Conferi alíquota e regras em fonte oficial</label>
      <button class="b">Salvar configurações</button>
    </form>
    <div class="card"><h3>Dados</h3>
      <p>Os dados ficam só neste navegador (localStorage), sem envio externo e sem criptografia. Limpar os dados do navegador apaga tudo; faça backups. Ao abrir o arquivo direto (file://), alguns navegadores isolam o armazenamento por caminho: mantenha sempre o mesmo local.</p>
      <button class="b" onclick="exportBackup()">Exportar JSON</button>
      <label style="display:inline-block">Restaurar JSON<input type="file" accept=".json" onchange="importBackup(this.files[0])"></label>
      <button class="b s" onclick="clearAllData()">Apagar todos os dados</button>
    </div>`;
}
