
# Win Trade Control

Painel local de controle de day trade para o **mini-índice WIN (B3)**. Lançamento manual de dias e operações, indicadores, gráficos, acompanhamento de limites de risco e estimativa mensal de impostos.

- HTML + CSS + JavaScript puro: sem servidor, build, framework, dependências, login ou chamadas de rede
- Funciona offline; dados no `localStorage` do navegador
- Interface em pt-BR: BRL, datas `DD/MM/AAAA`, números no formato brasileiro

> **Aviso:** ferramenta de acompanhamento. Não envia ordens, não se integra a corretoras e **não bloqueia operações**. Os cálculos fiscais são **estimativas pendentes de validação**: não geram DARF oficial nem transmitem nada à Receita. Confira alíquotas e regras em fonte oficial antes de pagar.

## Como usar

1. Baixe a pasta e abra `index.html` no navegador (duplo clique).
2. Em **Configurações**, confirme valor por ponto, tick, custos, capital e limites (os valores iniciais são só ponto de partida).
3. Lance dias em **Lançamento diário** e/ou operações em **Operações**.
4. Faça backups em **Configurações → Exportar JSON**.

Mantenha a pasta sempre no mesmo local: via `file://`, alguns navegadores isolam o armazenamento por caminho. Limpar os dados do navegador apaga os registros. Backups JSON da versão de arquivo único continuam compatíveis.

## Estrutura

```
win-trade-control/
├─ index.html          Esqueleto + ordem de carregamento dos scripts
├─ styles.css          Estilos (tema, tabelas, alertas, gráficos, calendário)
└─ js/
   ├─ storage.js       Estado `db` e persistência (localStorage)
   ├─ format.js        Números, datas e formatação pt-BR (funções puras)
   ├─ calculations.js  Regras de negócio e cálculos (sem DOM, sem HTML)
   ├─ charts.js        Gráficos SVG/HTML (recebem dados prontos, devolvem string)
   ├─ views.js         HTML de cada tela
   ├─ actions.js       Handlers de formulários, exportações e importação
   └─ app.js           Estado de UI, navegação e render()
```

Os scripts são **clássicos, não ES modules**, de propósito: módulos não carregam via `file://` e o app deve abrir com duplo clique. A ordem em `index.html` importa e todos compartilham o escopo global.

Fluxo: `actions` altera `db` → `saveDb()` → `render()` → `views` chamam `calculations` e `charts` → HTML.

### Módulos

| Módulo | Funções principais |
|---|---|
| `storage.js` | `defaultDb`, `mergeWithDefaults`, `loadDb`, `saveDb` |
| `format.js` | `parseBR`, `toCents`, `brl`, `brlSigned`, `pnl`, `dec2`, `pct`, `brDate`, `todayISO`, `addDays`, `weekStart`, `addMonths`, `esc` |
| `calculations.js` | Contrato/custos: `pointValueCents`, `estimateCosts`, `isValidTick`, `calcOperation` · Validação: `validateDay`, `validateOp`, `isValidBackup` · Período: `periodRange` · Consolidação: `consolidateDays` · Métricas: `summarize`, `drawdownSeries`, `buildDashboardData`, `plannedVsRealized`, `groupBy`, `histogramBins` · Risco: `limitStatus`, `riskStatus`, `calcRisk` · Fiscal: `monthlyTax` |
| `charts.js` | `equityChart`, `dailyPnlChart`, `drawdownChart`, `histogramChart`, `calendarHeatmap`, `emptyState` |
| `views.js` | `renderDashboard`, `renderDailyEntry`, `renderOperations`, `renderRisk`, `renderTaxes`, `renderReports`, `renderSettings` + componentes (`field`, `table`, `kpi`…) |
| `actions.js` | `saveDay`, `saveOp`, `saveTaxPayment`, `saveSettings`, `delete*`, `export*Csv`, `exportBackup`, `importBackup`, `clearAllData`, `selectDay`, `shiftHeatMonth` |
| `app.js` | `VIEWS`, `NAV`, `go`, `render`, `periodFilterHtml` |

## Gráficos (Dashboard)

Todos usam o **mesmo filtro de período** do Dashboard/Relatórios, indicam se o valor é líquido e mostram um estado vazio quando faltam dados.

| Gráfico | Mostra |
|---|---|
| Curva de capital | Capital de referência + líquido acumulado; linha do capital inicial, datas e valores final/inicial |
| Resultado líquido por dia | Barras verdes (positivo) e vermelhas (negativo), com tooltip |
| Drawdown | Queda desde o pico da curva, separada da curva de capital |
| Calendário mensal | Dias coloridos pelo líquido, valor escrito na célula; clique abre as operações do dia |
| Histograma | Distribuição do líquido por operação (só operações detalhadas; mínimo de 5) |

Em Relatórios: agrupamentos por dia da semana, estratégia, setup, contratos e faixa horária.

## Regras de cálculo

- **Centavos inteiros** para todo valor monetário.
- **Operação:** `(saída − entrada) × direção × valor do ponto × contratos` (compra +1, venda −1).
- **Convenção:** métricas em valor **líquido** (bruto − custos). Payoff, fator de lucro e médias: **por dia**.
- **Resumo × operações (sem dupla contagem):** com operações detalhadas na data, elas definem bruto, custos e contagens do dia; o resumo contribui só com IRRF, plano e observações (`consolidateDays`).
- **Drawdown:** pico anterior da curva − valor atual; percentual só com capital de referência definido.
- **Fiscal (`monthlyTax`):** resultado do mês → compensação de prejuízo acumulado → base → imposto (alíquota informada por você) → desconta IRRF uma vez ± ajuste manual → DARF estimado (mínimo 0). IRRF excedente não é compensado automaticamente. Sem alíquota, não há imposto.

## Limitações

- Dados só no navegador, sem criptografia; faça backups.
- Sem multiusuário, nuvem, sincronização ou integração com corretoras.
- Código de receita, alíquota, vigência e vencimentos são informados por você.

## Licença

Defina a licença do repositório (por exemplo, MIT) antes de publicar.
