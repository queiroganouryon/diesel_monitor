# Monitor Diesel Brasil (ANP + IBGE + BCB + ML)

Plataforma interativa de acompanhamento e **inteligência preditiva** do preço médio do **Diesel S10 e Diesel Comum (S500)** no Brasil — por **Região**, **Estado** e **Município** — alimentada 100% por fontes oficiais e gratuitas.

## Fontes Oficiais & Gratuitas Utilizadas

- **Preços de Combustíveis (ANP – Dados Abertos):** downloads automáticos direto de `gov.br/anp` (**24 meses** de CSVs mensais + `ultimas-4-semanas-diesel-gnv.csv`), deduplicados e indexados em SQLite nativo (`node:sqlite`).
- **Mapas e Localidades (IBGE – API REST oficial):** Localidades v1 (5 regiões, 27 estados, 5.571 municípios) + Malhas Geográficas v3 em TopoJSON cacheadas em `data/meshes/`.
- **Indicadores Macro Oficiais (Banco Central – API SGS):** Dólar PTAX (`SGS 1`), IPCA (`SGS 433`) e SELIC (`SGS 432`), combinados com **Petróleo Brent diário (`BZ=F`)** para derivar o **Brent em R$/litro**.
- **Radar de Notícias:** **Agência Brasil (EBC oficial)** + **Google News RSS (pt-BR)**, classificados automaticamente por tema/driver e pressão direcional.

## Como Executar

Dê dois cliques em **`iniciar.bat`** (abre o navegador automaticamente) ou execute no terminal:

```bash
npm install
npm run dev
```

Acesse: **http://localhost:5173**

### Comandos Úteis

- `npm run sync` — sincroniza ANP (24 meses) + IBGE + BCB/Brent + Notícias via terminal.
- `npm run build` — compila backend e frontend para produção.
- `npm run start` — executa o servidor de produção em `http://127.0.0.1:3001`.

## Abas da Plataforma

### 1. Mapa & Preços
- **Mapa vetorial D3/SVG oficial do IBGE** com hover instantâneo, escala de calor (verde → âmbar → vermelho), zoom/pan e drill-down (`Brasil (Estados / Regiões)` → `Estado (Municípios)` → `Município (Postos)`).
- Municípios sem coleta ANP no período exibidos em cinza neutro com **média oficial do Estado** como referência no tooltip.
- Filtros sincronizados na URL (`Diesel S10 / S500 / Ambos`, janela rápida/mês/intervalo, bandeira, busca global), KPIs, ranking com destaque cruzado, histórico 24 meses, tabela de postos e exportação em planilha (CSV/Excel).

### 2. KPIs & Previsão (Inteligência Preditiva ML)
- **Continuação Preditiva (4, 8 ou 12 semanas):** Ensemble ML (**Ridge Regression multivariada com lags + Holt-Winters amortecido**) cruzando Diesel ANP, Brent em R$, Dólar PTAX, gap de paridade, IPCA e sazonalidade, com faixas de confiança **IC 80% / IC 95%** e overlay opcional do **Backtest walk-forward** real (`MAPE`, `RMSE`, `MAE`, `R²`, acerto direcional).
- **Simulador "E se?":** presets (`Base`, `Otimista`, `Estresse`) + sliders em tempo real de Dólar, Petróleo Brent e Choque Refinaria/ICMS.
- **O que Mais e Menos Influencia:** ranking transparente dos pesos aprendidos pelo modelo e correlação empírica de cada fator.
- **Análise Relacional (Brasil × Regiões × Estados):** gráfico comparativo em **Índice Base 100** ou **R$/L**, **Matriz de Correlação (heatmap)** e tabela de volatilidade e **velocidade de repasse (Lead-Lag)**.
- **Radar de Notícias & Caderno de Eventos:** ranking empírico dos drivers nas notícias, feed filtrável com botão **"Fixar no gráfico"** e formulário para registrar anotações/eventos próprios salvos no SQLite.
