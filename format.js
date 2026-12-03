/**
 * format.js — utilitários puros de números, datas e formatação (pt-BR).
 */

const $ = (id) => document.getElementById(id);
const sum = (arr) => arr.reduce((a, b) => a + b, 0);

/** Escapa HTML de texto digitado pelo usuário. */
const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---------- números ----------

/** Lê número no formato brasileiro ("1.234,56", "0,2"). Retorna NaN se inválido. */
function parseBR(s) {
  if (typeof s === 'number') return s;
  s = String(s ?? '').trim();
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); // "1.000" = mil
  return Number(s);
}

/** Texto/número em reais → centavos inteiros. */
const toCents = (s) => Math.round(parseBR(s) * 100);

const brl = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const brlSigned = (c) => (c > 0 ? '+' : '') + brl(c);
const dec2 = (x) =>
  x == null ? '—' : x.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (x) => (x == null ? '—' : dec2(x) + '%');

/** Centavos → texto de campo/CSV ("12,34"). */
const centsToText = (c) => (c / 100).toFixed(2).replace('.', ',');
/** Número comum → texto de campo ("0,2"). */
const numToText = (x) => String(x).replace('.', ',');

const signClass = (c) => (c > 0 ? 'p' : c < 0 ? 'n' : '');
/** Valor com sinal explícito e cor: o sinal garante leitura sem depender só da cor. */
const pnl = (c) => `<span class="${signClass(c)}">${brlSigned(c)}</span>`;

// ---------- datas (ISO 'AAAA-MM-DD' internamente) ----------

const brDate = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const brMonth = (ym) => ym.split('-').reverse().join('/');

function todayISO() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function addDays(iso, n) {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Segunda-feira da semana de `iso`. */
const weekStart = (iso) => addDays(iso, -((new Date(iso + 'T12:00:00').getDay() + 6) % 7));
const addMonths = (ym, n) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
