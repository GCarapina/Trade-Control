[README.md](https://github.com/user-attachments/files/35772541/README.md)
# Win Trade Control

Painel local de controle de day trade para o **mini-índice WIN (B3)**. Lançamento manual de dias e operações, indicadores de desempenho, acompanhamento de limites de risco e estimativa mensal de impostos.

- Arquivo único: `win-trade-control.html` (HTML + CSS + JavaScript puro)
- Sem servidor, build, framework, dependências, login ou chamadas de rede
- Funciona offline; dados salvos no `localStorage` do navegador
- Interface em português do Brasil: BRL, datas `DD/MM/AAAA`, números no formato brasileiro

> **Aviso:** ferramenta de acompanhamento. Não envia ordens, não se integra a corretoras e **não bloqueia operações**. Os cálculos fiscais são **estimativas pendentes de validação**: não geram DARF oficial nem transmitem nada à Receita Federal. Confira alíquotas e regras em fonte oficial antes de pagar qualquer imposto.

## Como usar

1. Baixe `win-trade-control.html` e abra no navegador (duplo clique).
2. Em **Configurações**, confirme valor por ponto, tick, custos, capital e limites. Os valores iniciais (R$ 0,20/ponto, tick 5, custos zerados) são apenas ponto de partida.
3. Lance seus dias em **Lançamento diário** e/ou operações em **Operações**.
4. Faça backups em **Configurações → Exportar JSON**.

> Mantenha sempre o mesmo local do arquivo: ao abrir via `file://`, alguns navegadores separam o armazenamento por caminho. Limpar os dados do navegador apaga os registros.

## Telas

| Tela | O que faz |
|---|---|
| Dashboard | Resultado bruto/líquido, operações, dias +/−/=, taxa de acerto, payoff, fator de lucro, expectativa, maior ganho/perda diária, drawdown (período, atual, histórico), custos, IRRF, imposto e DARF estimados, curva acumulada (SVG) e planejado × realizado. Filtro por período. |
| Lançamento diário | Cria, edita e exclui o resumo de cada sessão, com validação de contagens (V + P + Z = total). |
| Operações | Registro individual: direção, entrada/saída, contratos, stop/alvo, custos. Calcula pontos e R$, valida o tick. |
| Gestão de risco | Situação dos limites (dia, semana, mês, stop diário, drawdown, nº de operações, contratos) e calculadora de risco com contratos máximos sugeridos. |
| Impostos e DARF | Apuração mensal de day trade, compensação de prejuízo, IRRF, DARF estimado, registro de pagamento, alertas de mês pendente/divergente. |
| Relatórios | Análise por dia da semana, estratégia, contratos e faixa horária. Exportação CSV. |
| Configurações | Parâmetros do contrato, custos, limites, parâmetros fiscais, backup/restauração JSON e limpeza dos dados. |

## Regras de cálculo

- **Valores monetários em centavos inteiros**, evitando erros de ponto flutuante.
- **Resultado por operação:** `(saída − entrada) × direção × valor do ponto × contratos`, com direção `+1` na compra e `−1` na venda.
- **Convenção:** métricas em valor **líquido** (bruto − custos). Payoff, fator de lucro e lucro/prejuízo médios são calculados **por dia**.
- **Sem dupla contagem:** se existem operações detalhadas em uma data, elas definem bruto, custos e contagens do dia. O resumo diário mantém apenas IRRF, plano e observações.
- **Drawdown:** queda em relação ao pico da curva (capital de referência + resultado acumulado).
- **Fiscal:** resultado do mês → compensação de prejuízo acumulado → base → imposto (alíquota informada por você) → desconto do IRRF (uma única vez) ± ajuste manual → DARF estimado (mínimo 0). IRRF excedente não é compensado automaticamente.
- Divisões por zero e períodos sem dados retornam `—`.

## Estrutura do código

O arquivo é organizado em três blocos: `<style>`, marcação mínima (`<nav>` e `<main>`) e um único `<script>`, dividido nas seções abaixo.

```
win-trade-control.html
├─ <style>            Layout, tema, tabelas, alertas, responsivo (≤700px)
├─ <nav id="nav">     Menu lateral, gerado por render()
├─ <main>
│   ├─ #top           Aviso de armazenamento + filtro de período
│   └─ #v             Conteúdo da tela atual
└─ <script>
    ├─ Estado e persistência
    ├─ Utilitários numéricos, de data e formatação
    ├─ Consolidação e métricas
    ├─ Fiscal
    ├─ UI base
    ├─ Views (VW)
    └─ Importação / exportação
```

### Estado e persistência

| Item | Descrição |
|---|---|
| `KEY` | Chave do `localStorage` (`wtc_v1`). |
| `DEF()` | Estrutura padrão: `{cfg, days, ops, tax}`. |
| `db` | Banco em memória; carregado do `localStorage` na abertura. |
| `save()` | Grava `db`; se falhar, avisa e ativa o modo somente memória. |
| Variáveis de UI | `V` (tela), `F` (filtro de período), `eD`/`eO`/`eT` (registro em edição), `rd` (data na tela de risco). |

Modelo de dados:

```
cfg   parâmetros do contrato, custos, limites e fiscais
days  [{date, bal, gross, costs, n, w, l, z, maxC, irrf, dayLoss, maxLoss, strat, emo, plan, obs}]
ops   [{id, date, time, side, entry, exit, n, stop, target, pts, gross, cost, strat, setup, obs}]
tax   {"AAAA-MM": {venc, pago, dp, id, adj}}
```

Valores monetários (`gross`, `costs`, `irrf`, `cost`, `pago`, `adj`…) são inteiros em centavos.

### Funções

**Números, datas e formatação**

| Função | Papel |
|---|---|
| `num(s)` | Converte texto no formato brasileiro (`1.234,56`) para número. |
| `cents(s)` | Texto/número em reais → centavos inteiros. |
| `R(c)` / `RS(c)` / `M(c)` | Centavos → `R$` / com sinal `+`/`−` / com sinal e cor. |
| `P(x)` / `N2(x)` | Percentual / número com 2 casas; `—` quando nulo. |
| `D(iso)` | `AAAA-MM-DD` → `DD/MM/AAAA`. |
| `today()`, `addD()`, `wkS()` | Data de hoje, soma de dias, início da semana (segunda). |
| `pvc()` | Valor por ponto em centavos. |
| `estCost(n)` | Custo estimado de `n` contratos (corretagem + emolumentos + slippage + outros). |
| `cs(c)` | Centavos → texto para CSV (`12,34`). |
| `E(s)` | Escapa HTML em textos do usuário. |

**Consolidação e métricas**

| Função | Papel |
|---|---|
| `days()` | Une resumos e operações por data, aplicando a regra anti-dupla-contagem; devolve dias ordenados com `net`. |
| `rng()` | Intervalo `[de, até]` do filtro de período. |
| `S(ds)` | Estatísticas: totais, acerto, médias, payoff, fator de lucro, expectativa, melhor/pior dia. |
| `dd(ds, cap)` | Drawdown máximo, atual e série da curva de capital. |

**Fiscal**

| Função | Papel |
|---|---|
| `taxes()` | Apuração mensal: resultado, compensação, base, imposto estimado, IRRF, DARF e situação (`Pago`, `A pagar`, `PENDENTE`, `DIVERGENTE`, `Informe a alíquota`). |
| `sT(e)` / `expT()` | Salva dados de pagamento do mês / exporta CSV de impostos. |

**Interface**

| Função | Papel |
|---|---|
| `go(v)` / `render()` | Troca de tela e renderização completa (menu, filtro, conteúdo). |
| `VW.dash`, `VW.dia`, `VW.ops`, `VW.risco`, `VW.imp`, `VW.rel`, `VW.cfg` | Cada uma devolve o HTML de uma tela. |
| `I()`, `Sel()`, `tb()`, `tr()` | Geradores de campo, seletor, tabela e linha. |
| `cD()`, `cO()`, `cR()` | Cálculo ao vivo nos formulários (líquido do dia, resultado da operação, risco). |

**Lançamentos**

| Função | Papel |
|---|---|
| `sD(e)` / `xD(d)` | Salva (com validação e confirmação de sobrescrita) / exclui um dia. |
| `calcO()` | Pontos, bruto e custos de uma operação. |
| `sO(e)` / `xO(id)` | Salva (valida tick, contratos, limite de contratos) / exclui uma operação. |

**Risco**

| Função | Papel |
|---|---|
| `lim(...)` | Linha da tabela de limites com situação (`OK`, `ATENÇÃO`, `ATINGIDO`, `ULTRAPASSADO`). |
| `cR()` | Risco estimado, % do capital, R/R e contratos máximos (arredondados para baixo). |

**Relatórios, configurações e dados**

| Função | Papel |
|---|---|
| `grp(rows, key)` | Agrupa e resume linhas para os relatórios. |
| `expD()`, `expO()`, `expT()`, `csv()`, `dl()` | Exportação CSV (UTF-8 com BOM, separador `;`) e download de arquivos. |
| `sC(e)` | Valida e salva as configurações. |
| `valid(o)` | Valida o formato de um backup JSON antes de importar. |
| `imp(file)` | Importa JSON após validação e confirmação. |
| `clr()` | Apaga todos os dados, com dupla confirmação. |

## Segurança e limitações

- Nenhum dado sai do navegador; não há criptografia nem senha.
- A importação de JSON valida a estrutura e pede confirmação antes de **substituir** os dados.
- Alíquota, código de receita, vencimento e demais parâmetros fiscais ficam vazios por padrão e são informados pelo usuário.
- Sem gráficos além da curva acumulada; sem multiusuário, nuvem, sincronização ou integração com corretoras.

## Licença

Defina a licença do repositório (por exemplo, MIT) antes de publicar.
