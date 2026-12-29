import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  FlaskConical,
  Globe2,
  Lightbulb,
  Map as MapIcon,
  Newspaper,
  Sliders,
  Sparkles,
  Truck,
  X,
} from 'lucide-react';
import type { AppTab, CountryScope } from '../types';
import { useI18n } from '../context/I18nContext';

interface AppWalkthroughModalProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (country: CountryScope, tab?: AppTab) => void;
}

interface WalkthroughStep {
  id: string;
  shortTitle: string;
  title: string;
  subtitle: string;
  badge: string;
  icon: ReactNode;
  accentBg: string;
  targetCountry: CountryScope;
  targetTab?: AppTab;
  targetLabel: string;
  highlights: { title: string; desc: string }[];
  howToRead: string[];
  proTip: string;
}

export function AppWalkthroughModal({ open, onClose, onNavigate }: AppWalkthroughModalProps) {
  const { tx } = useI18n();
  const [stepIdx, setStepIdx] = useState(0);

  const steps = useMemo<WalkthroughStep[]>(
    () => [
      {
        id: 'overview',
        shortTitle: tx('1. Barra Superior & Moedas', '1. Barra Superior y Monedas', '1. Top Bar, Languages & FX'),
        title: tx(
          'Navegação Global, Idiomas & Conversão de Moedas',
          'Navegación Global, Idiomas y Conversión de Monedas',
          'Global Navigation, Languages & Currency Conversion'
        ),
        subtitle: tx(
          'Controle país, seção analítica, idioma (PT/ES/EN) e moeda em toda a plataforma.',
          'Controla país, sección analítica, idioma (PT/ES/EN) y moneda en toda la plataforma.',
          'Control country, analytical view, language (PT/ES/EN), and display currency everywhere.'
        ),
        badge: tx('Navegação', 'Navegación', 'Navigation'),
        icon: <Compass className="h-5 w-5" />,
        accentBg: 'bg-emerald-600 text-white',
        targetCountry: 'BR',
        targetTab: 'map',
        targetLabel: tx('Ir para Brasil · Mapa & Preços', 'Ir a Brasil · Mapa y Precios', 'Go to Brazil · Map & Prices'),
        highlights: [
          {
            title: tx('Seletor de Países (BR · MX · CL · AR · LATAM)', 'Selector de Países (BR · MX · CL · AR · LATAM)', 'Country Switcher (BR · MX · CL · AR · LATAM)'),
            desc: tx(
              'Alterna entre a visão detalhada de cada país ou o painel consolidado da América Latina.',
              'Alterna entre la vista detallada de cada país o el panel consolidado de América Latina.',
              'Switch between detailed country dashboards or the consolidated Latin America overview.'
            ),
          },
          {
            title: tx('Idiomas (PT | ES | EN) & Moedas (Local | R$ | US$)', 'Idiomas (PT | ES | EN) y Monedas (Local | R$ | US$)', 'Languages (PT | ES | EN) & Currencies (Local | R$ | US$)'),
            desc: tx(
              'Altere o idioma da plataforma na hora e converta mapas, KPIs e gráficos usando câmbio diário oficial (PTAX/BCB).',
              'Cambia el idioma de la interfaz al instante y convierte mapas, KPIs y gráficos usando tipo de cambio oficial diario.',
              'Switch the interface language instantly and convert maps, KPIs, and charts using live daily FX rates.'
            ),
          },
          {
            title: tx('Fontes Oficiais + Fallback Resiliente', 'Fuentes Oficiales + Fallback Resiliente', 'Official Sources + Resilient Fallback'),
            desc: tx(
              'Dados oficiais diretos (ANP, CRE/CNE México, CNE Chile, FADEEAC/INDEC Argentina, BCB e Brent) com fallback automático na Argentina quando o portal governamental cai.',
              'Datos oficiales directos (ANP, CRE/CNE México, CNE Chile, FADEEAC/INDEC Argentina, BCB y Brent) con fallback automático en Argentina si cae el portal oficial.',
              'Direct official feeds (ANP, CRE/CNE Mexico, CNE Chile, FADEEAC/INDEC Argentina, BCB & Brent) plus automatic fallback for Argentina when the government portal is offline.'
            ),
          },
        ],
        howToRead: [
          tx(
            'No Brasil, Local e R$ mostram Reais; US$ converte tudo pelo Dólar PTAX do Banco Central (exibindo o valor em R$ como referência).',
            'En Brasil, Local y R$ muestran Reales; US$ convierte todo al Dólar PTAX oficial del Banco Central.',
            'In Brazil, Local and R$ show BRL; US$ converts everything via Central Bank PTAX while keeping BRL as reference.'
          ),
          tx(
            'Nos países LATAM, Local mostra MX$, CLP$ ou ARS$, enquanto R$ e US$ colocam todos os mercados na mesma régua cambial.',
            'En países LATAM, Local muestra MX$, CLP$ o ARS$, mientras que R$ y US$ ponen a todos los mercados en la misma moneda.',
            'Across LATAM, Local shows MX$, CLP$, or ARS$, while R$ and US$ put every country on the same currency scale.'
          ),
        ],
        proTip: tx(
          'Os filtros ativos (país, aba, estado, produto e moeda) ficam salvos na URL — copie o link para compartilhar exatamente o recorte em análise.',
          'Los filtros activos (país, pestaña, estado, producto y moneda) se guardan en la URL — copia el enlace para compartir exactamente tu vista.',
          'Active filters (country, tab, region, product, currency) are synced to the URL — copy the link to share your exact slice.'
        ),
      },
      {
        id: 'map',
        shortTitle: tx('2. Mapa, Ranking & 24m', '2. Mapa, Ranking y 24m', '2. Map, Ranking & 24m'),
        title: tx(
          'Mapa Interativo, Ranking Regional & Histórico de 24 Meses',
          'Mapa Interactivo, Ranking Regional e Historial de 24 Meses',
          'Interactive Map, Regional Ranking & 24-Month History'
        ),
        subtitle: tx(
          'Explore preços oficiais por região, estado, município e posto revendedor.',
          'Explora precios oficiales por región, estado, municipio y estación de servicio.',
          'Explore official prices by region, state/province, municipality, and retail station.'
        ),
        badge: tx('Mapa & Preços', 'Mapa y Precios', 'Map & Prices'),
        icon: <MapIcon className="h-5 w-5" />,
        accentBg: 'bg-sky-600 text-white',
        targetCountry: 'BR',
        targetTab: 'map',
        targetLabel: tx('Abrir Mapa & Preços', 'Abrir Mapa y Precios', 'Open Map & Prices'),
        highlights: [
          {
            title: tx('Drill-down Geográfico Real', 'Drill-down Geográfico Real', 'Real Geographic Drill-Down'),
            desc: tx(
              'No Brasil, clique em Regiões → Estados → Municípios (IBGE). No México, Chile e Argentina, clique em qualquer estado/região/província para filtrar.',
              'En Brasil, haz clic en Regiones → Estados → Municipios. En México, Chile y Argentina, haz clic en cualquier estado/región/provincia para filtrar.',
              'In Brazil, click Regions → States → Cities (IBGE). In Mexico, Chile, and Argentina, click any state/region/province to filter.'
            ),
          },
          {
            title: tx('Ranking Sincronizado', 'Ranking Sincronizado', 'Synchronized Ranking'),
            desc: tx(
              'Alterne entre "Mais baratos" e "Mais caros". Passar o mouse no ranking ilumina o local correspondente no mapa em tempo real.',
              'Alterna entre "Más baratos" y "Más caros". Pasar el mouse por el ranking ilumina la zona correspondiente en el mapa.',
              'Toggle between "Cheapest" and "Priciest". Hovering any item highlights the corresponding area on the map in real time.'
            ),
          },
          {
            title: tx('Evolução Histórica (24 Meses) & CSV', 'Evolución Histórica (24 Meses) y CSV', '24-Month Evolution & CSV Export'),
            desc: tx(
              'Compare a curva do recorte selecionado com a média nacional (Semanal ou Mensal) e exporte microdados de postos em CSV.',
              'Compara la curva del recorte seleccionado con el promedio nacional (Semanal o Mensual) y exporta los microdatos en CSV.',
              'Compare your selected scope against the national average (Weekly or Monthly) and export station microdata as CSV.'
            ),
          },
        ],
        howToRead: [
          tx(
            'A escala de calor vai do verde (mais barato no recorte) ao vermelho (mais caro), destacando gargalos logísticos regionais.',
            'La escala de calor va del verde (más barato) al rojo (más caro), resaltando brechas logísticas regionales.',
            'The heat scale runs from green (cheapest) to red (priciest), highlighting regional logistics spreads immediately.'
          ),
        ],
        proTip: tx(
          'Use a busca rápida de cidade/estado para pular direto para a praça de abastecimento da sua frota.',
          'Usa la búsqueda rápida por ciudad/estado para saltar directamente a tu zona operativa.',
          'Use the quick location search bar to jump directly to your fleet’s fueling hub.'
        ),
      },
      {
        id: 'forecast',
        shortTitle: tx('3. Previsão & Drivers', '3. Pronóstico y Drivers', '3. Forecast & Drivers'),
        title: tx(
          'Gráfico Preditivo & Influência dos Fatores',
          'Gráfico Predictivo e Influencia de Factores',
          'Predictive Chart & Factor Influence'
        ),
        subtitle: tx(
          'Na aba KPIs & Previsão: projeções de 4, 8 ou 12 semanas, cones de confiança e o peso de cada fator.',
          'En KPIs y Pronóstico: proyecciones de 4, 8 o 12 semanas, bandas de confianza y peso de cada factor.',
          'In KPIs & Forecast: 4, 8, or 12-week forecasts, confidence cones, and each driver’s influence.'
        ),
        badge: tx('Previsão', 'Pronóstico', 'Forecast'),
        icon: <Sparkles className="h-5 w-5" />,
        accentBg: 'bg-violet-600 text-white',
        targetCountry: 'BR',
        targetTab: 'kpis',
        targetLabel: tx('Abrir KPIs & Previsão', 'Abrir KPIs y Pronóstico', 'Open KPIs & Forecast'),
        highlights: [
          {
            title: tx('Histórico Real + Projeção + Cones IC 80%/95%', 'Historial Real + Pronóstico + Bandas IC 80%/95%', 'Actual History + Forecast + 80%/95% Bands'),
            desc: tx(
              'Linha verde = histórico oficial realizado; linha azul = projeção futura com faixas de confiança de 80% e 95% para planejar orçamento e frete.',
              'Línea verde = historial oficial; línea azul = proyección futura con bandas de confianza del 80% y 95% para presupuestar.',
              'Green line = realized official price; blue dashed line = future forecast with 80% and 95% confidence bands for budgeting.'
            ),
          },
          {
            title: tx('Botão "?" (Sinais em Linguagem Simples)', 'Botón "?" (Señales en Lenguaje Claro)', '"?" Button (Plain-English Model Signals)'),
            desc: tx(
              'Passe o mouse sobre o "?" no título do gráfico para ver, em 5 pontos claros, quais sinais reais alimentam a projeção.',
              'Pasa el mouse sobre el "?" en el título del gráfico para ver en 5 puntos simples qué señales alimentan la proyección.',
              'Hover the "?" next to the chart title for a 5-point plain-English summary of every signal feeding the forecast.'
            ),
          },
          {
            title: tx('O que Mais e Menos Influencia o Diesel', 'Qué Más y Menos Influye en el Diésel', 'Top & Bottom Diesel Price Drivers'),
            desc: tx(
              'Veja o ranking percentual de influência (Brent, Câmbio, Paridade, Inércia) e clique em qualquer fator para comparar sua curva contra o preço real.',
              'Consulta el ranking porcentual de influencia (Brent, Cambio, Paridad, Inercia) y haz clic en cualquier factor para compararlo.',
              'See the percentage influence ranking (Brent, FX, Parity, Inertia) and click any driver to overlay it against the real pump price.'
            ),
          },
        ],
        howToRead: [
          tx(
            'Use a faixa IC 80% como intervalo provável de negociação e o simulador "E se?" para testar choques de Brent e dólar.',
            'Usa la banda IC 80% como rango probable de negociación y el simulador "¿Y si?" para probar shocks de Brent y dólar.',
            'Use the 80% confidence band as the likely negotiation range and the "What-If" simulator to stress-test Brent and FX shocks.'
          ),
        ],
        proTip: tx(
          'No Brasil, você pode filtrar um Estado específico antes de abrir "KPIs & Previsão" para gerar a projeção exatamente para o mercado daquele estado.',
          'En Brasil, puedes filtrar un Estado específico antes de abrir "KPIs y Pronóstico" para generar la proyección de ese estado.',
          'In Brazil, filter any specific State before opening "KPIs & Forecast" to run the forecast tailored to that state.'
        ),
      },
      {
        id: 'simulator',
        shortTitle: tx('4. Simulador "E se?" & Oferta', '4. Simulador "¿Y si?" y Oferta', '4. "What-If" & Supply Structure'),
        title: tx(
          'Simulador de Cenários & Estrutura de Oferta por País',
          'Simulador de Escenarios y Estructura de Oferta por País',
          'Scenario Simulator & Country Supply Dynamics'
        ),
        subtitle: tx(
          'Simule choques de Brent, câmbio e impostos respeitando a matriz produtiva de cada país.',
          'Simula shocks de Brent, tipo de cambio e impuestos respetando la matriz productiva de cada país.',
          'Simulate Brent, FX, and tax shocks calibrated to each country’s refining vs. import structure.'
        ),
        badge: tx('Simulação', 'Simulación', 'Simulation'),
        icon: <Sliders className="h-5 w-5" />,
        accentBg: 'bg-amber-600 text-white',
        targetCountry: 'MX',
        targetTab: 'ml',
        targetLabel: tx('Testar Simulador (México)', 'Probar Simulador (México)', 'Try Simulator (Mexico)'),
        highlights: [
          {
            title: tx('Estrutura de Oferta Real', 'Estructura de Oferta Real', 'Real Supply Structure'),
            desc: tx(
              'Brasil (~70% refino local / ~30% importado), Chile (~100% importado com ciclo MEPCO de 21 dias), México (~60–65% importado com colchão IEPS) e Argentina (~95–100% doméstico via Vaca Muerta).',
              'Brasil (~70% local / ~30% importado), Chile (~100% importado con ciclo MEPCO de 21 días), México (~60–65% importado con colchón IEPS) y Argentina (~95–100% local vía Vaca Muerta).',
              'Brazil (~70% local / ~30% imported), Chile (~100% imported with 21-day MEPCO cycle), Mexico (~60–65% imported with IEPS cushion), and Argentina (~95–100% domestic via Vaca Muerta).'
            ),
          },
          {
            title: tx('Sliders em Tempo Real + Cenários Prontos', 'Controles en Tiempo Real + Escenarios', 'Live Sliders + Preset Scenarios'),
            desc: tx(
              'Ajuste Dólar, Petróleo Brent e Choque de Refinaria/Impostos — ou clique em Otimista, Base ou Estresse para ver o impacto em R$/L ou US$/L.',
              'Ajusta Dólar, Petróleo Brent y Shock Fiscal/Refinería — o usa Optimista, Base o Estrés para ver el impacto instantáneo.',
              'Adjust FX, Brent Crude, and Refinery/Tax Shock — or click Optimistic, Base, or Stress to see the instant price impact.'
            ),
          },
          {
            title: tx('Chave de Colchão IEPS (México)', 'Interruptor de Colchón IEPS (México)', 'IEPS Tax Cushion Toggle (Mexico)'),
            desc: tx(
              'No México, simule o comportamento normal com amortecedor fiscal do governo ou ligue o modo "Sem colchão IEPS" para testar risco pleno de choque.',
              'En México, simula el escenario habitual con estímulo fiscal IEPS o activa "Sin colchón IEPS" para medir riesgo pleno.',
              'In Mexico, simulate normal behavior with the IEPS tax cushion or toggle "Without IEPS cushion" to stress-test full exposure.'
            ),
          },
        ],
        howToRead: [
          tx(
            'A linha cinza pontilhada mantém a projeção Base para comparação direta contra a linha laranja do seu cenário simulado.',
            'La línea gris punteada conserva la proyección Base para comparar directamente contra la línea naranja de tu escenario.',
            'The gray dashed line preserves the Baseline forecast so you can compare directly against your orange simulated path.'
          ),
        ],
        proTip: tx(
          'Use o cenário de Estresse antes de fechar contratos de frete ou tabelas logísticas de médio prazo.',
          'Usa el escenario de Estrés antes de cerrar contratos de flete o tarifas logísticas de mediano plazo.',
          'Run the Stress preset before locking in quarterly or annual freight contracts.'
        ),
      },
      {
        id: 'factors',
        shortTitle: tx('5. Fatores, Correlação & Repasse', '5. Factores, Correlación y Traslado', '5. Drivers, Correlation & Lag'),
        title: tx(
          'O que Influencia o Diesel, Variação Recente & Tempo de Repasse',
          'Qué Influye en el Diésel, Variación Reciente y Tiempo de Traslado',
          'Price Drivers, Recent Pump Change & Pass-Through Lag'
        ),
        subtitle: tx(
          'Descubra qual variável pesa mais no preço e em quantas semanas o Brent chega à bomba.',
          'Descubre qué variable pesa más en el precio y en cuántas semanas llega el Brent al surtidor.',
          'See which variable carries the most weight and how many weeks Brent takes to hit the pump.'
        ),
        badge: tx('Drivers & Repasse', 'Drivers y Traslado', 'Drivers & Lag'),
        icon: <BarChart3 className="h-5 w-5" />,
        accentBg: 'bg-indigo-600 text-white',
        targetCountry: 'BR',
        targetTab: 'kpis',
        targetLabel: tx('Abrir KPIs & Previsão (BR)', 'Abrir KPIs y Pronóstico (BR)', 'Open KPIs & Forecast (BR)'),
        highlights: [
          {
            title: tx('Variação das Últimas 2 Semanas (Na Bomba)', 'Variación de las Últimas 2 Semanas (En Surtidor)', 'Last 2 Weeks Pump Change (Carry-over)'),
            desc: tx(
              'Mede se o preço nos postos já subiu ou caiu nas últimas 2 semanas. Como os postos repassam reajustes aos poucos (e não de uma vez), uma alta ou queda recém-iniciada tende a continuar na semana seguinte.',
              'Mide si el precio en estaciones ya subió o bajó en las últimas 2 semanas. Como el traslado de costos es gradual, un movimiento iniciado suele continuar la semana siguiente.',
              'Measures whether station prices already rose or fell over the last 2 weeks. Because stations pass costs gradually rather than overnight, a move that just started tends to carry into next week.'
            ),
          },
          {
            title: tx('Gap de Paridade (Atraso vs. Brent)', 'Brecha de Paridad (Rezago vs. Brent)', 'Parity Gap (Lag vs. Brent)'),
            desc: tx(
              'Mostra se o preço atual na bomba está "barato demais" (pressão represada de alta) ou "caro demais" (folga para queda) frente ao barril de petróleo recente.',
              'Muestra si el precio actual en surtidor está atrasado (presión alcista represada) o adelantado frente al costo reciente del barril.',
              'Shows whether retail pump prices are lagging behind recent crude oil costs (pent-up upward pressure) or running ahead.'
            ),
          },
          {
            title: tx('Época do Ano (Safra, Frete & Calendário)', 'Época del Año (Cosecha, Flete y Calendario)', 'Time of Year (Harvest, Freight & Calendar)'),
            desc: tx(
              'Captura padrões que se repetem todo ano na mesma época — escoamento de safra, picos de frete no 2º semestre e virada fiscal (ICMS). O efeito numa única semana é pequeno (~0,1%), mas como se acumula de forma constante ao longo dos meses, ajuda o modelo a calibrar o rumo do preço.',
              'Captura patrones que se repiten cada año en la misma época — cosechas, picos logísticos y cambios fiscales. Aunque el efecto semanal es pequeño (~0,1%), se acumula de forma constante mes a mes.',
              'Captures recurring annual calendar patterns — harvest hauling, H2 freight peaks, and annual tax resets. Although the single-week effect is small (~0.1%), it compounds steadily across months.'
            ),
          },
          {
            title: tx('Curva de Defasagem (Tempo de Repasse)', 'Curva de Rezagos (Tiempo de Traslado)', 'Lag Curve (Pass-Through Timing)'),
            desc: tx(
              'Testa defasagens de 0 a 12 semanas para revelar exatamente quanto tempo o choque do Brent ou do Dólar leva para chegar na bomba.',
              'Prueba rezagos de 0 a 12 semanas para revelar cuánto tarda un shock de Brent o Dólar en llegar al surtidor.',
              'Tests 0 to 12-week lags to show exactly how long a Brent or FX shock takes to reach retail stations.'
            ),
          },
        ],
        howToRead: [
          tx(
            'Clique em qualquer fator no ranking de influência para sobrepor sua curva ao preço real ou ver a decomposição semanal em centavos.',
            'Haz clic en cualquier factor del ranking de influencia para superponer su curva al precio real o ver la descomposición semanal.',
            'Click any factor in the driver ranking to overlay its curve against actual pump prices or inspect weekly cent-by-cent attribution.'
          ),
        ],
        proTip: tx(
          'Quando o Gap de Paridade abre muito junto com alta do Brent, o risco de reajuste nas próximas 2 a 4 semanas cresce fortemente.',
          'Cuando la Brecha de Paridad se amplía junto con una suba del Brent, crece el riesgo de ajuste en las próximas 2 a 4 semanas.',
          'When the Parity Gap widens alongside rising Brent, the probability of a pump hike in the next 2–4 weeks climbs sharply.'
        ),
      },
      {
        id: 'news',
        shortTitle: tx('6. Notícias & Eventos', '6. Noticias y Eventos', '6. News & Market Events'),
        title: tx(
          'Radar de Notícias & Marcadores de Eventos no Gráfico',
          'Radar de Noticias y Marcadores de Eventos en el Gráfico',
          'News Radar & Event Markers on the Chart'
        ),
        subtitle: tx(
          'Cruze fatos reais (Petrobras, OPEP+, impostos, câmbio) com oscilações observadas na bomba.',
          'Cruza hechos reales (Petrobras, OPEP+, impuestos, divisas) con oscilaciones observadas en el surtidor.',
          'Connect real market events (OPEC+, refineries, taxes, FX) with observed pump price moves.'
        ),
        badge: tx('Notícias', 'Noticias', 'News Intel'),
        icon: <Newspaper className="h-5 w-5" />,
        accentBg: 'bg-rose-600 text-white',
        targetCountry: 'BR',
        targetTab: 'kpis',
        targetLabel: tx('Ver Radar de Notícias', 'Ver Radar de Noticias', 'View News Radar'),
        highlights: [
          {
            title: tx('Termômetro de Sentimento', 'Termómetro de Sentimiento', 'Market Sentiment Gauge'),
            desc: tx(
              'Classifica notícias oficiais em pressão de Alta, Queda ou Neutro por tema (Petróleo, Câmbio, Refinaria, Impostos, Safra/Logística).',
              'Clasifica noticias en presión de Alza, Baja o Neutro por tema (Petróleo, Cambio, Refinería, Impuestos, Logística).',
              'Classifies news into Upward, Downward, or Neutral pressure by theme (Crude, FX, Refinery, Taxes, Freight).'
            ),
          },
          {
            title: tx('Eventos Marcados na Linha do Tempo', 'Eventos Marcados en la Línea de Tiempo', 'Timeline Event Pins'),
            desc: tx(
              'Passe o mouse sobre os pinos no gráfico preditivo para ler a manchete, abrir a matéria e ver quanto o preço variou nas 2 semanas seguintes.',
              'Pasa el mouse sobre los marcadores del gráfico para leer el titular, abrir la noticia y ver cuánto varió el precio en 2 semanas.',
              'Hover pins on the predictive chart to read the headline, open the article, and check the observed 2-week price move.'
            ),
          },
        ],
        howToRead: [
          tx(
            'Use os eventos manuais para registrar reajustes contratuais internos ou decisões tributárias relevantes da sua operação.',
            'Usa eventos manuales para registrar ajustes contractuales internos o decisiones tributarias clave de tu operación.',
            'Log custom events to track internal contract adjustments or regional tax changes on the same timeline.'
          ),
        ],
        proTip: tx(
          'Compare o sentimento das notícias com o sinal do modelo ML: quando ambos apontam na mesma direção, a convicção do cenário é maior.',
          'Compara el sentimiento de noticias con la señal del modelo ML: cuando ambos coinciden, la convicción del escenario es mayor.',
          'Compare news sentiment with the ML direction: when both point the same way, scenario conviction is highest.'
        ),
      },
      {
        id: 'lab',
        shortTitle: tx('7. Engenharia ML (Lab)', '7. Ingeniería ML (Lab)', '7. ML Engineering (Lab)'),
        title: tx(
          'Engenharia ML: Validação Walk-Forward & Bateria de 9 Modelos',
          'Ingeniería ML: Validación Walk-Forward y Batería de 9 Modelos',
          'ML Engineering: Walk-Forward Validation & 9-Model Benchmark'
        ),
        subtitle: tx(
          'Auditoria completa comparando o Ensemble Atual contra 8 algoritmos concorrentes sem vazamento futuro.',
          'Auditoría completa comparando el Ensemble Actual frente a 8 algoritmos competidores sin fuga de futuro.',
          'Full audit comparing our Active Ensemble against 8 competing models with zero look-ahead leakage.'
        ),
        badge: 'Model Lab',
        icon: <FlaskConical className="h-5 w-5" />,
        accentBg: 'bg-fuchsia-600 text-white',
        targetCountry: 'BR',
        targetTab: 'modelos',
        targetLabel: tx('Abrir Bateria de Modelos', 'Abrir Laboratorio de Modelos', 'Open Model Lab'),
        highlights: [
          {
            title: tx('Ranking Técnico Transparente', 'Ranking Técnico Transparente', 'Transparent Technical Leaderboard'),
            desc: tx(
              'Compara Ensemble Atual, Ridge, Elastic Net, Lasso, Gradient Boosting, k-NN, Holt-Winters, AR(4) e Baseline Naive no mesmo backtest walk-forward.',
              'Compara Ensemble Actual, Ridge, Elastic Net, Lasso, Gradient Boosting, k-NN, Holt-Winters, AR(4) y Baseline Naive en el mismo backtest.',
              'Benchmarks Active Ensemble, Ridge, Elastic Net, Lasso, Gradient Boosting, k-NN, Holt-Winters, AR(4), and Naive Baseline on identical walk-forward folds.'
            ),
          },
          {
            title: tx('Consenso & Dispersão entre Modelos', 'Consenso y Dispersión entre Modelos', 'Model Consensus & Dispersion'),
            desc: tx(
              'Mostra a faixa onde a maioria dos modelos concorda que o preço estará no fim do horizonte.',
              'Muestra el rango donde la mayoría de los modelos coincide para el final del horizonte.',
              'Shows the price band where most independent models agree at the end of the forecast horizon.'
            ),
          },
        ],
        howToRead: [
          tx(
            'Se a dispersão do consenso estiver estreita, há forte acordo técnico sobre o rumo do preço; se abrir muito, o mercado está em ponto de inflexão.',
            'Si la dispersión del consenso es estrecha, hay fuerte acuerdo técnico; si se abre mucho, el mercado está en un punto de inflexión.',
            'Tight consensus dispersion means strong technical agreement; wide dispersion signals a market inflection point.'
          ),
        ],
        proTip: tx(
          'Use o Lab para auditar se um modelo mais simples (como Holt-Winters) está batendo modelos macro em períodos de preço congelado.',
          'Usa el Lab para verificar si un modelo simple supera a modelos macro durante períodos de precios congelados.',
          'Use Model Lab to check whether simpler time-series models outperform macro models during price-freeze regimes.'
        ),
      },
      {
        id: 'latam',
        shortTitle: tx('8. Argentina (FADEEAC) & LATAM', '8. Argentina (FADEEAC) y LATAM', '8. Argentina (FADEEAC) & LATAM'),
        title: tx(
          'Argentina 100% Doméstica (FADEEAC) & Painel Unificado LATAM',
          'Argentina 100% Doméstica (FADEEAC) y Panel Unificado LATAM',
          'Domestic Argentina (FADEEAC) & Unified LATAM Dashboard'
        ),
        subtitle: tx(
          'Acompanhe o indicador oficial de frete argentino e compare crescimento + previsões dos 4 países.',
          'Sigue el indicador oficial de costos de transporte argentino y compara crecimiento + pronósticos de los 4 países.',
          'Track Argentina’s official freight cost benchmark and compare growth + ML forecasts across all 4 countries.'
        ),
        badge: 'LATAM & AR',
        icon: <Truck className="h-5 w-5" />,
        accentBg: 'bg-teal-600 text-white',
        targetCountry: 'LATAM',
        targetTab: 'map',
        targetLabel: tx('Abrir Painel LATAM', 'Abrir Panel LATAM', 'Open LATAM Overview'),
        highlights: [
          {
            title: tx('Argentina: FADEEAC + INDEC + Fallback 24 Províncias', 'Argentina: FADEEAC + INDEC + Fallback 24 Provincias', 'Argentina: FADEEAC + INDEC + 24-Province Fallback'),
            desc: tx(
              'Combina boletins oficiais da FADEEAC (Combustible + ICT 11 rubros), IPC INDEC, mapa completo das 24 províncias via espelho público (naftas.com.ar) e referência semanal GlobalPetrolPrices.',
              'Combina boletines oficiales de FADEEAC (Combustible + ICT 11 rubros), IPC INDEC, mapa completo de las 24 provincias (naftas.com.ar) y referencia semanal GlobalPetrolPrices.',
              'Combines official FADEEAC bulletins (Fuel + 11 freight rubros), INDEC CPI, full 24-province map via public mirror (naftas.com.ar), and weekly GlobalPetrolPrices benchmark.'
            ),
          },
          {
            title: tx('Gráfico Unificado de Crescimento & Previsões', 'Gráfico Unificado de Crecimiento y Pronósticos', 'Unified Growth & Forecast Comparison Chart'),
            desc: tx(
              'Na aba LATAM, compare Brasil, México, Chile e Argentina juntos em Base 100 (Local), Preço (R$/L ou US$/L) ou Base 100 (US$), com chips clicáveis por país.',
              'En la pestaña LATAM, compara Brasil, México, Chile y Argentina juntos en Base 100 (Local), Precio (R$/L o US$/L) o Base 100 (US$).',
              'In the LATAM tab, compare Brazil, Mexico, Chile, and Argentina together in Base 100 (Local), Price (R$/L or US$/L), or Base 100 (USD).'
            ),
          },
        ],
        howToRead: [
          tx(
            'Na Argentina, use a Matriz dos 11 Rubros da FADEEAC para embasar negociações de tabela de frete com transportadoras.',
            'En Argentina, usa la Matriz de los 11 Rubros de FADEEAC como referencia técnica en negociaciones con transportistas.',
            'In Argentina, use the 11-category FADEEAC matrix to back freight rate negotiations with carriers.'
          ),
        ],
        proTip: tx(
          'Alterne o gráfico LATAM para "Base 100 (US$)" para enxergar rapidamente qual país teve a maior alta real de diesel já descontando a variação cambial.',
          'Cambia el gráfico LATAM a "Base 100 (US$)" para ver qué país tuvo el mayor aumento real descontando el tipo de cambio.',
          'Switch the LATAM chart to "Base 100 (US$)" to instantly spot which country had the steepest real diesel increase after FX.'
        ),
      },
    ],
    [tx]
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') setStepIdx((i) => Math.min(steps.length - 1, i + 1));
      else if (e.key === 'ArrowLeft') setStepIdx((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, steps.length]);

  if (!open) return null;

  const step = steps[stepIdx] ?? steps[0];
  const progressPct = Math.round(((stepIdx + 1) / steps.length) * 100);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={tx('Guia interativo da plataforma', 'Guía interactiva de la plataforma', 'Interactive platform guide')}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-xs sm:p-6"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-2xl dark:border-slate-700/80 dark:bg-[#0F172A]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 bg-slate-50/80 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
              <BookOpen className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {tx('Walkthrough · Guia Completo do Sistema', 'Recorrido · Guía Completa del Sistema', 'Walkthrough · Complete Platform Guide')}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {tx(
                  `Passo ${stepIdx + 1} de ${steps.length} · ${progressPct}% concluído`,
                  `Paso ${stepIdx + 1} de ${steps.length} · ${progressPct}% completado`,
                  `Step ${stepIdx + 1} of ${steps.length} · ${progressPct}% complete`
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={tx('Fechar guia', 'Cerrar guía', 'Close guide')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Progress Bar */}
        <div className="h-1 w-full bg-slate-100 dark:bg-slate-800">
          <div
            className="h-full bg-emerald-500 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Body: Left Step Sidebar + Right Content */}
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Desktop Sidebar */}
          <aside className="thin-scroll hidden w-60 shrink-0 overflow-y-auto border-r border-slate-200/80 bg-slate-50/60 p-3 md:block dark:border-slate-800 dark:bg-slate-900/40">
            <nav className="space-y-1">
              {steps.map((s, idx) => {
                const active = idx === stepIdx;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setStepIdx(idx)}
                    className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold transition ${
                      active
                        ? 'bg-emerald-600 text-white shadow-xs dark:bg-emerald-500'
                        : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                    }`}
                  >
                    <span className="truncate">{s.shortTitle}</span>
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* Mobile Horizontal Step Pills */}
          <div className="thin-scroll flex gap-1.5 overflow-x-auto border-b border-slate-200/80 bg-slate-50/70 px-3 py-2 md:hidden dark:border-slate-800 dark:bg-slate-900/50">
            {steps.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStepIdx(idx)}
                className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  idx === stepIdx
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {idx + 1}. {s.badge}
              </button>
            ))}
          </div>

          {/* Main Step Content */}
          <div className="thin-scroll flex-1 overflow-y-auto p-5 sm:p-6">
            {/* Step Hero Header */}
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-xs ${step.accentBg}`}
                >
                  {step.icon}
                </div>
                <div>
                  <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {step.badge}
                  </span>
                  <h3 className="mt-1 text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                    {step.title}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{step.subtitle}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  onNavigate(step.targetCountry, step.targetTab);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
              >
                <Globe2 className="h-3.5 w-3.5" />
                {step.targetLabel}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* What's in this section */}
            <div className="mt-5 space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {tx('O que você encontra aqui', 'Qué encontrarás aquí', 'What you will find here')}
              </div>
              <div className="grid grid-cols-1 gap-2.5">
                {step.highlights.map((h) => (
                  <div
                    key={h.title}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/50"
                  >
                    <div className="text-xs font-bold text-slate-900 dark:text-white">{h.title}</div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {h.desc}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Practical Reading Guide */}
            <div className="mt-5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {tx('Como interpretar na prática', 'Cómo interpretarlo en la práctica', 'How to read it in practice')}
              </div>
              <ul className="mt-2 space-y-2">
                {step.howToRead.map((item, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300"
                  >
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Pro Tip Callout */}
            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/70 p-3.5 text-xs text-amber-950 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-100">
              <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div>
                <strong className="font-bold">
                  {tx('Dica de uso:', 'Consejo de uso:', 'Pro tip:')}
                </strong>{' '}
                {step.proTip}
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 bg-slate-50/80 px-5 py-3 dark:border-slate-800 dark:bg-slate-900/60">
          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-mono-num font-bold text-slate-700 dark:text-slate-200">
              {stepIdx + 1} / {steps.length}
            </span>
            <span className="hidden sm:inline">
              ·{' '}
              {tx(
                'Use as setas ← → do teclado para navegar',
                'Usa las flechas ← → del teclado para navegar',
                'Use ← → arrow keys to navigate'
              )}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={stepIdx === 0}
              onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              {tx('Anterior', 'Anterior', 'Previous')}
            </button>

            {stepIdx < steps.length - 1 ? (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.min(steps.length - 1, i + 1))}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                {tx('Próximo', 'Siguiente', 'Next')}
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {tx('Concluir Guia', 'Finalizar Guía', 'Finish Guide')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
