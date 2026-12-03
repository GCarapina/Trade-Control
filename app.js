/**
 * app.js — estado de interface, navegação e renderização. Carregado por último.
 */

// Estado de UI (não é persistido)
let view = 'dash';
let filter = { mode: 'all', from: '', to: '' }; // filtro de período, compartilhado por Dashboard e Relatórios
let editingDay = null; // data do resumo em edição
let editingOp = null; // id da operação em edição
let editingTaxMonth = null; // mês aberto para registrar pagamento
let riskDate = ''; // data de referência da tela de risco
let heatMonth = ''; // mês exibido no calendário ('' = último mês do período)
let selectedDay = null; // dia aberto no detalhe do calendário

const VIEWS = {
  dash: renderDashboard,
  dia: renderDailyEntry,
  ops: renderOperations,
  risco: renderRisk,
  imp: renderTaxes,
  rel: renderReports,
  cfg: renderSettings,
};

const NAV = [
  ['dash', 'Dashboard'], ['dia', 'Lançamento diário'], ['ops', 'Operações'],
  ['risco', 'Gestão de risco'], ['imp', 'Impostos e DARF'], ['rel', 'Relatórios'], ['cfg', 'Configurações'],
];

function go(name) {
  view = name;
  render();
}

function periodFilterHtml() {
  if (view !== 'dash' && view !== 'rel') return '';
  const options = Object.entries(PERIOD_NAMES)
    .map(([k, label]) => `<option value="${k}" ${filter.mode === k ? 'selected' : ''}>${label}</option>`)
    .join('');
  const custom =
    filter.mode === 'per'
      ? `<label>De<input type="date" value="${filter.from}" onchange="filter.from=this.value;heatMonth='';render()"></label>
         <label>Até<input type="date" value="${filter.to}" onchange="filter.to=this.value;heatMonth='';render()"></label>`
      : '';
  return `<div class="fl"><label>Período<select onchange="filter.mode=this.value;heatMonth='';render()">${options}</select></label>${custom}</div>`;
}

function render() {
  $('nav').innerHTML =
    '<b>Win Trade Control</b>' +
    NAV.map(([k, label]) => `<button class="${k === view ? 'on' : ''}" onclick="go('${k}')">${label}</button>`).join('');

  $('top').innerHTML =
    (storageUnavailable
      ? '<div class="wr">Armazenamento do navegador indisponível: os dados serão perdidos ao fechar. Use Configurações → Exportar JSON.</div>'
      : '') + periodFilterHtml();

  $('v').innerHTML = VIEWS[view]();

  // Resultados ao vivo dos formulários
  if (view === 'dia') updateDayNet();
  if (view === 'ops') updateOpResult();
  if (view === 'risco') updateRiskCalc();
}

loadDb();
render();
