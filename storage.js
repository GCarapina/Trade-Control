/**
 * storage.js — estado da aplicação e persistência.
 *
 * Todo o estado de negócio vive em `db` e é salvo no localStorage do navegador.
 * Valores monetários são SEMPRE centavos inteiros (evita erro de ponto flutuante).
 *
 *   db.cfg   parâmetros do contrato, custos, limites de risco e parâmetros fiscais
 *   db.days  resumos diários        [{ date, bal, gross, costs, n, w, l, z, maxC, irrf, ... }]
 *   db.ops   operações individuais  [{ id, date, time, side, entry, exit, n, pts, gross, cost, ... }]
 *   db.tax   controle de pagamento por mês { 'AAAA-MM': { venc, pago, dp, id, adj } }
 */

const STORAGE_KEY = 'wtc_v1';

function defaultDb() {
  return {
    cfg: {
      // Contrato (valores iniciais são só ponto de partida: confirme com B3/corretora)
      pv: 0.2, // R$ por ponto, por contrato
      tick: 5, // variação mínima de preço, em pontos
      // Custos (R$)
      corr: 0, // corretagem por contrato, ida e volta
      emol: 0, // emolumentos/tarifas por contrato
      outros: 0, // outros custos por operação
      slip: 0, // slippage estimado, em pontos (opcional)
      // Risco
      cap: 0, // capital de referência (R$)
      dayLoss: 0,
      weekLoss: 0,
      monLoss: 0,
      stopDay: 0,
      riskPct: 1, // % do capital por operação
      meta: 0, // meta diária (R$), opcional
      maxOps: 0,
      maxCt: 0,
      maxDD: 0,
      minRR: 1,
      // Fiscal: vazio de propósito; quem informa é o usuário, a partir de fonte oficial
      aliq: '',
      aliqFonte: '',
      aliqVig: '',
      codigo: '',
      dedCustos: true, // deduzir custos do resultado fiscal
      aliqOk: false, // usuário confirmou alíquota/regras em fonte oficial
      prejIni: 0, // prejuízo de day trade anterior compensável (R$)
    },
    days: [],
    ops: [],
    tax: {},
  };
}

let db = defaultDb();
let storageUnavailable = false;

/** Completa um objeto salvo/importado com os campos padrão que faltarem. */
function mergeWithDefaults(saved) {
  const base = defaultDb();
  return { ...base, ...saved, cfg: { ...base.cfg, ...saved.cfg } };
}

function loadDb() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) db = mergeWithDefaults(JSON.parse(raw));
  } catch (e) {
    storageUnavailable = true; // ex.: navegador bloqueando localStorage
  }
}

function saveDb() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch (e) {
    storageUnavailable = true;
    alert('Não foi possível salvar no navegador. Exporte um backup JSON.');
  }
}
