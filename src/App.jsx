import React, { useMemo, useState } from "react";
import {
  MODEL,
  DEPENDENCY_TABLE,
  MATRIX_A,
  MATRIX_CHECKS,
  MATRIX_COLUMNS,
  matrixToCsv,
  verifyMatrix,
} from "./modelData";
import {
  DEFAULT_STATE,
  DEMO_X0,
  SCENARIOS,
  calculate,
  checkFunction,
  evaluateFit,
  initialX,
  sensitivity,
  signCheck,
  validateState,
} from "./model";
import "./styles.css";

const fmt = (value) => Number(value ?? 0).toFixed(3).replace(".", ",");
const fmt4 = (value) => Number(value ?? 0).toFixed(4).replace(".", ",");
const clamp = (value, min, max) => Math.min(max, Math.max(min, Number.isFinite(value) ? value : 0));

function NumberField({ value, onChange, step = "0.01", min, max, title }) {
  return (
    <input
      aria-label={title}
      title={title}
      type="number"
      value={value}
      step={step}
      min={min}
      max={max}
      onChange={(event) => onChange(Number(event.target.value))}
    />
  );
}

// Поле порога: пока значение не задано пользователем, поле пустое.
function ThresholdField({ value, onChange, title }) {
  const isSet = value !== null && value !== undefined && value !== "";

  return (
    <input
      aria-label={title}
      title={title}
      type="number"
      step="1"
      placeholder="задать"
      className={isSet ? "" : "threshold-empty"}
      value={isSet ? value : ""}
      onChange={(event) => {
        const raw = event.target.value;
        onChange(raw === "" ? null : Number(raw));
      }}
    />
  );
}

// Случайные пороговые значения для возмущений-порогов (z₃ — задержка, мс; z₄ — число операций).
const THRESHOLD_RANGES = {
  3: { low: [20, 80], span: [60, 200] },
  4: { low: [2, 8], span: [5, 15] },
};
const randomInt = (min, max) => Math.round(min + Math.random() * (max - min));

function randomThreshold(id) {
  const range = THRESHOLD_RANGES[id] ?? { low: [0, 20], span: [10, 50] };
  const low = randomInt(...range.low);
  return { low, crit: low + randomInt(...range.span) };
}

function withRandomThresholds(state) {
  return {
    ...state,
    z: state.z.map((item, i) => {
      const disturbance = MODEL.disturbances[i];
      return disturbance?.kind === "threshold" ? { ...item, ...randomThreshold(disturbance.id) } : item;
    }),
  };
}

const PALETTE = [
  "#1f77b4", "#d62728", "#2ca02c", "#9467bd", "#ff7f0e",
  "#17becf", "#8c564b", "#e377c2", "#7f7f7f",
];
const DASHES = [undefined, "6 3", "9 3 2 3", "2 3"];

function LineChart({ rows }) {
  const [mode, setMode] = useState("unit");

  const W = 1000;
  const H = 500;
  const L = 62;
  const R = 64;
  const T = 20;
  const B = 52;

  const shape = (values) =>
    mode === "delta" ? values.map((value) => value - values[0]) : values;

  const series = MODEL.indicators.map((item, i) => ({
    name: `x${item.id}`,
    values: shape(rows.map((row) => row.x[i])),
    color: PALETTE[i % PALETTE.length],
    dash: DASHES[Math.floor(i / PALETTE.length) % DASHES.length],
    width: 1.1,
  }));

  let ymin = 0;
  let ymax = 1;

  if (mode === "delta") {
    const all = series.flatMap((item) => item.values);
    const dataMin = Math.min(...all);
    const dataMax = Math.max(...all);
    const pad = Math.max((dataMax - dataMin) * 0.1, 0.00001);
    ymin = dataMin - pad;
    ymax = dataMax + pad;
  }

  const digits = mode === "delta" ? 4 : 1;
  const lastT = Math.max(rows.at(-1).t, 1e-9);

  const xx = (t) => L + (t / lastT) * (W - L - R);
  const yy = (value) => T + ((ymax - value) / (ymax - ymin)) * (H - T - B);

  const yTicks = Array.from({ length: 11 }, (_, i) => ymin + ((ymax - ymin) * i) / 10);
  const xTicks = Array.from({ length: 11 }, (_, i) => i / 10);

  // Подписи на концах линий: сортируем по высоте и раздвигаем, чтобы не накладывались
  const LABEL_GAP = 11;
  const labelTop = T + 6;
  const labelBottom = H - B - 6;
  const order = series
    .map((item, i) => ({ i, y: yy(item.values.at(-1)) }))
    .sort((a, b) => a.y - b.y);
  const blocks = [];
  order.forEach((item, k) => {
    blocks.push({ sum: item.y - k * LABEL_GAP, count: 1 });
    while (blocks.length > 1) {
      const last = blocks[blocks.length - 1];
      const prev = blocks[blocks.length - 2];
      if (prev.sum / prev.count <= last.sum / last.count) break;
      blocks.splice(blocks.length - 2, 2, {
        sum: prev.sum + last.sum,
        count: prev.count + last.count,
      });
    }
  });
  let placed = blocks.flatMap((block) =>
    Array.from({ length: block.count }, () => block.sum / block.count)
  ).map((value, k) => value + k * LABEL_GAP);
  const shift = Math.max(
    labelTop - placed[0],
    Math.min(0, labelBottom - placed[placed.length - 1])
  );
  placed = placed.map((value) => value + shift);
  const labelY = {};
  order.forEach((item, k) => {
    labelY[item.i] = placed[k];
  });

  const pathOf = (item) =>
    item.values
      .map((value, i) => `${i === 0 ? "M" : "L"} ${xx(rows[i].t).toFixed(2)} ${yy(value).toFixed(2)}`)
      .join(" ");

  return (
    <>
      <div className="chart-mode">
        <label>
          Масштаб оси Y
          <select value={mode} onChange={(event) => setMode(event.target.value)}>
            <option value="unit">Диапазон 0–1</option>
            <option value="delta">Отклонение от t = 0</option>
          </select>
        </label>
      </div>

      <div className="chart-scroll">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="line-chart"
          role="img"
          aria-label="График изменения показателей во времени"
        >
          {yTicks.map((value, i) => (
            <g key={`y${i}`}>
              <line x1={L} x2={W - R} y1={yy(value)} y2={yy(value)} stroke="#ececec" strokeWidth="0.6" />
              <line x1={L - 4} x2={L} y1={yy(value)} y2={yy(value)} stroke="#555" strokeWidth="0.8" />
              <text x={L - 8} y={yy(value) + 3.5} textAnchor="end">
                {value.toFixed(digits)}
              </text>
            </g>
          ))}

          {xTicks.map((fraction, i) => (
            <g key={`x${i}`}>
              <line x1={xx(lastT * fraction)} x2={xx(lastT * fraction)} y1={H - B} y2={H - B + 4} stroke="#555" strokeWidth="0.8" />
              <text x={xx(lastT * fraction)} y={H - B + 17} textAnchor="middle">
                {fraction.toFixed(1)}
              </text>
            </g>
          ))}

          <line x1={L} x2={W - R} y1={H - B} y2={H - B} stroke="#555" strokeWidth="0.9" />
          <line x1={L} x2={L} y1={T} y2={H - B} stroke="#555" strokeWidth="0.9" />
          <line x1={W - R} x2={W - R} y1={T} y2={H - B} stroke="#555" strokeWidth="0.9" />
          <line x1={L} x2={W - R} y1={T} y2={T} stroke="#555" strokeWidth="0.9" />

          <text x={(L + W - R) / 2} y={H - 10} textAnchor="middle" className="axis-title">
            Нормированное время t / T (T = {lastT.toFixed(2)})
          </text>
          <text
            transform={`translate(14 ${(T + H - B) / 2}) rotate(-90)`}
            textAnchor="middle"
            className="axis-title"
          >
            {mode === "delta" ? "Отклонение показателя от t = 0" : "Значение показателя"}
          </text>

          <defs>
            <clipPath id="plot-area">
              <rect x={L} y={T} width={W - R - L} height={H - B - T} />
            </clipPath>
          </defs>

          <g clipPath="url(#plot-area)">
            {series.map((item) => (
              <path
                key={item.name}
                d={pathOf(item)}
                fill="none"
                stroke={item.color}
                strokeWidth={item.width}
                strokeDasharray={item.dash}
                strokeLinejoin="round"
              />
            ))}
          </g>

          {series.map((item, i) => {
            const yEnd = yy(item.values.at(-1));
            const y = labelY[i];
            return (
              <g key={item.name}>
                <polyline
                  points={`${W - R},${yEnd} ${W - R + 8},${y} ${W - R + 14},${y}`}
                  fill="none"
                  stroke={item.color}
                  strokeWidth="0.7"
                />
                <text x={W - R + 17} y={y + 3} style={{ fill: item.color }} className="curve-label">
                  {item.name}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </>
  );
}

function RadarChart({ row, initialRow }) {
  const size = 280;
  const cx = 140;
  const cy = 137;
  const radius = 92;
  const count = 27;

  // Усиление визуального отображения изменений.
  // На реальные расчётные значения не влияет.
  const VISUAL_GAIN = 8;

  const point = (i, value) => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / count;
    const r = radius * clamp(value, 0, 1);
    return [
      cx + r * Math.cos(angle),
      cy + r * Math.sin(angle),
    ];
  };

  const polygonPoints = (values) =>
    values.map((value, i) => point(i, value).join(",")).join(" ");

  const visualValues = row.x.map((value, i) => {
    const initial = initialRow.x[i];
    const difference = value - initial;
    return clamp(initial + difference * VISUAL_GAIN, 0, 1);
  });

  const changedCount = row.x.filter(
    (value, i) => Math.abs(value - initialRow.x[i]) > 0.000001
  ).length;

  const maxDifference = Math.max(
    ...row.x.map((value, i) => Math.abs(value - initialRow.x[i]))
  );

  return (
    <div className="radar-card">
      <div className="radar-title">t = {fmt(row.t)}</div>

      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="radar"
        aria-label={`Лепестковая диаграмма в момент времени ${row.t}`}
      >
        {[0.25, 0.5, 0.75, 1].map((level) => (
          <polygon
            key={level}
            points={Array.from({ length: count }, (_, i) => point(i, level).join(",")).join(" ")}
            fill="none"
            stroke="#d9dee4"
            strokeWidth="0.8"
          />
        ))}

        {Array.from({ length: count }, (_, i) => {
          const [x, y] = point(i, 1);
          const [tx, ty] = point(i, 1.14);

          return (
            <g key={i}>
              <line x1={cx} y1={cy} x2={x} y2={y} stroke="#e2e6eb" strokeWidth="0.7" />
              <text x={tx} y={ty} textAnchor="middle" dominantBaseline="middle" className="radar-label">
                {i + 1}
              </text>
            </g>
          );
        })}

        <polygon
          points={polygonPoints(initialRow.x)}
          fill="#e33434"
          fillOpacity="0.06"
          stroke="#e33434"
          strokeWidth="3"
          strokeLinejoin="round"
        />

        <polygon
          points={polygonPoints(visualValues)}
          fill="#527fd0"
          fillOpacity="0.38"
          stroke="#174db5"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />

        {visualValues.map((value, i) => {
          const [x, y] = point(i, value);
          return (
            <circle
              key={i}
              cx={x}
              cy={y}
              r="2.2"
              fill="#174db5"
              stroke="white"
              strokeWidth="0.7"
            />
          );
        })}
      </svg>

      <div className="radar-caption">x₁–x₂₇ · нормированные значения</div>

      <div className="radar-difference">
        <span>Изменилось показателей: <b>{changedCount}</b></span>
        <span>Максимальное Δ: <b>{fmt(maxDifference)}</b></span>
      </div>
    </div>
  );
}

export default function App() {
  const [state, setState] = useState(() => withRandomThresholds(DEFAULT_STATE));
  const [tab, setTab] = useState("input");
  const [rows, setRows] = useState(null);
  const [equationDetails, setEquationDetails] = useState([]);
  const [showFunctions, setShowFunctions] = useState(true);
  const [showFit, setShowFit] = useState(false);

  const setValue = (key, value) => setState((previous) => ({ ...previous, [key]: value }));

  const setArrayItem = (key, index, field, value) => setState((previous) => ({
    ...previous,
    [key]: previous[key].map((item, i) => {
      if (i !== index) return item;
      return field ? { ...item, [field]: value } : value;
    }),
  }));

  const setMatrixItem = (key, row, column, value) => setState((previous) => ({
    ...previous,
    [key]: previous[key].map((line, i) =>
      i === row ? line.map((item, j) => (j === column ? value : item)) : line
    ),
  }));

  const startX = useMemo(() => initialX(state), [state]);
  const warnings = useMemo(() => validateState(state), [state]);
  const matrixCheck = useMemo(() => verifyMatrix(MATRIX_A), []);

  const fit = useMemo(
    () => (rows ? evaluateFit(rows, state.observed, state.observedTarget) : null),
    [rows, state.observed, state.observedTarget]
  );

  const sens = useMemo(
    () => (showFit ? sensitivity(state, state.sensDelta) : null),
    [showFit, state]
  );

  const signs = useMemo(
    () => (showFit ? signCheck(state) : null),
    [showFit, state]
  );

  const downloadMatrix = () => {
    const blob = new Blob([matrixToCsv(MATRIX_A)], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "matrix_A.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const randomize = () => {
    setState((previous) => ({
      ...previous,
      q: previous.q.map(() => Number((10 + Math.random() * 90).toFixed(2))),
      x0: previous.x0.map(() => Number((0.1 + Math.random() * 0.9).toFixed(2))),
      z: previous.z.map((item, i) => ({
        ...item,
        ...(MODEL.disturbances[i].kind === "threshold" ? randomThreshold(MODEL.disturbances[i].id) : {}),
        m: Number((5 + Math.random() * 40).toFixed(2)),
        b: Number((Math.random() * 5).toFixed(2)),
        g: Number((Math.random() * 15).toFixed(2)),
        delta: Number((5 + Math.random() * 30).toFixed(2)),
      })),
      functions: previous.functions.map(() => ({
        a: Number((0.1 + Math.random() * 0.2).toFixed(2)),
        b: Number((-0.2 + Math.random() * 0.2).toFixed(2)),
        c: Number((0.5 + Math.random() * 0.6).toFixed(2)),
        d: Number((Math.random() * 0.1).toFixed(2)),
      })),
    }));
    setRows(null);
    setTab("input");
  };

  const run = () => {
    const result = calculate(state);
    setRows(result.rows);
    setEquationDetails(result.equations);
    setTab("result");
  };

  const radarRows = useMemo(() => {
    if (!rows) return [];
    return Array.from({ length: 6 }, (_, i) => {
      const target = (rows.at(-1).t * i) / 5;
      return rows.reduce((best, row) => Math.abs(row.t - target) < Math.abs(best.t - target) ? row : best, rows[0]);
    });
  }, [rows]);

  return (
    <main className="app">
      <header className="topbar">
        <div className="topbar-main">
          <div className="eyebrow">МАТЕМАТИЧЕСКАЯ МОДЕЛЬ · 27 ПОКАЗАТЕЛЕЙ</div>
          <h1>Оценка практичности программного обеспечения</h1>
          <p>Практичность ПО — способность программного продукта быть понятным, удобным, легко изучаемым и привлекательным для пользователя при применении в заданных условиях.</p>
          <div className="model-description">
            <b>Структура модели:</b> 27 динамических характеристик x₁–x₂₇ (промежуточных компонентов X₁–X₄ нет), 5 внешних неблагоприятных возмущений z₁–z₅, 81 кубическая вспомогательная функция f₁–f₈₁ со своими коэффициентами и знаковая матрица связей A размером 27 × 32. Итоговая оценка P рассчитывается как среднее 27 показателей либо как взвешенная сумма Σwᵢxᵢ. Динамика рассчитывается методом Рунге — Кутты 4-го порядка.
          </div>
        </div>
        <div className="top-stats"><span><b>27</b> показателей</span><span><b>5</b> возмущений</span></div>
      </header>

      <nav className="tabs">
        <button className={tab === "input" ? "active" : ""} onClick={() => setTab("input")}>Исходные данные</button>
        <button className={tab === "dependencies" ? "active" : ""} onClick={() => setTab("dependencies")}>Зависимость признаков</button>
        <button disabled={!rows} className={tab === "result" ? "active" : ""} onClick={() => setTab("result")}>Полученный результат</button>
        <button disabled={!rows} className={tab === "equations" ? "active" : ""} onClick={() => setTab("equations")}>Уравнения модели</button>
      </nav>

      {tab === "input" && <>
        <div className="input-grid">
          <section className="data-panel indicators-panel">
            <div className="panel-heading blue"><h2>Исследуемые показатели</h2></div>
            <div className="x0-mode">
              <span>Начальные условия xᵢ(0):</span>
              <label><input type="radio" name="x0" checked={state.x0Mode === "normalized"} onChange={() => setValue("x0Mode", "normalized")} /> из нормировки Qᵢ</label>
              <label><input type="radio" name="x0" checked={state.x0Mode === "manual"} onChange={() => setValue("x0Mode", "manual")} /> задать напрямую</label>
            </div>
            {state.x0Mode === "normalized" && (
              <div className="x0-note">
                xᵢ(0) вычисляются по разделу 1.2 из Qᵢ, Qᵢ,min, Qᵢ,max. Демонстрационное значение по умолчанию — {fmt(DEMO_X0)} (условное, данных нет).
              </div>
            )}
            <div className="indicator-table-wrap">
              <table className="indicator-table">
                <thead><tr><th>Название параметра</th><th>Q<sub>i</sub></th><th>Q<sub>i,min</sub></th><th>Q<sub>i,max</sub></th><th>Обратная</th><th>x<sub>i</sub>(0)</th><th>α<sub>i</sub></th><th>β<sub>i</sub></th></tr></thead>
                <tbody>{MODEL.indicators.map((item, i) => <tr key={item.id}>
                  <td><b>x{item.id}</b><span>{item.name}</span></td>
                  <td><NumberField title={`Значение Q${item.id}`} value={state.q[i]} step="0.1" onChange={(value) => setArrayItem("q", i, null, value)} /></td>
                  <td><NumberField title={`Q${item.id},min`} value={state.min[i]} step="0.1" onChange={(value) => setArrayItem("min", i, null, value)} /></td>
                  <td><NumberField title={`Q${item.id},max`} value={state.max[i]} step="0.1" onChange={(value) => setArrayItem("max", i, null, value)} /></td>
                  <td><input type="checkbox" aria-label={`Обратная нормировка x${item.id}`} checked={Boolean(state.reverse[i])} onChange={(event) => setArrayItem("reverse", i, null, event.target.checked)} /></td>
                  <td>{state.x0Mode === "manual"
                    ? <NumberField title={`x${item.id}(0)`} value={state.x0[i]} min="0" max="1" step="0.05" onChange={(value) => setArrayItem("x0", i, null, clamp(value, 0, 1))} />
                    : <span className="norm-value">{fmt(startX[i])}</span>}</td>
                  <td><NumberField title={`α${item.id}`} value={state.alpha[i]} step="0.05" onChange={(value) => setArrayItem("alpha", i, null, value)} /></td>
                  <td><NumberField title={`β${item.id}`} value={state.beta[i]} step="0.05" onChange={(value) => setArrayItem("beta", i, null, value)} /></td>
                </tr>)}</tbody>
              </table>
            </div>
            <div className="x0-foot">
              {state.x0Mode === "manual"
                ? <>Значения xᵢ(0) ограничены отрезком [0; 1].</>
                : <>Нормированное значение xᵢ = clip((Qᵢ − Qᵢ,min)/(Qᵢ,max − Qᵢ,min), 0, 1){state.reverse.some(Boolean) ? ", для отмеченных — обратная нормировка" : ""}.</>}
            </div>
          </section>

          <section className="data-panel disturbance-panel">
            <div className="panel-heading blue"><h2>Возмущения</h2></div>
            <div className="disturbance-list">
              {MODEL.disturbances.map((disturbance, i) => {
                const field = (name, step = "0.1") => <NumberField title={`${name}${i + 1}`} value={state.z[i][name]} step={step} onChange={(value) => setArrayItem("z", i, name, value)} />;
                return <div className="disturbance" key={disturbance.id}>
                  <div className="disturbance-name"><b>z<sub>{i + 1}</sub>(t)</b><span>{disturbance.name}</span></div>
                  <label className="shape-select">
                    Сценарий
                    <select value={state.z[i].shape ?? "sine"} onChange={(event) => setArrayItem("z", i, "shape", event.target.value)}>
                      {Object.entries(SCENARIOS).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}
                    </select>
                  </label>
                  {(state.z[i].shape ?? "sine") === "series" ? (
                    <label className="series-field">
                      Измерения q(t), формат «t:q; t:q»
                      <input
                        type="text"
                        aria-label={`Временной ряд q${i + 1}`}
                        value={state.z[i].series ?? ""}
                        onChange={(event) => setArrayItem("z", i, "series", event.target.value)}
                      />
                    </label>
                  ) : (
                    <div className="disturbance-formula">
                      <span>q<sub>{i + 1}</sub>(t) =</span>
                      {field("m")}
                      <span>+</span>
                      {field("b")}
                      <span>·t</span>
                      {(state.z[i].shape ?? "sine") === "sine" ? <>
                        <span>+</span>
                        {field("g")}
                        <span>·sin(</span>
                        {field("omega")}
                        <span>·t +</span>
                        {field("phi")}
                        <span>)</span>
                      </> : <>
                        <span>+</span>
                        {field("delta")}
                        <span>·H(t −</span>
                        {field("t0", "0.05")}
                        <span>)</span>
                      </>}
                    </div>
                  )}
                  {disturbance.kind === "threshold" ? (
                    <div className="disturbance-formula threshold-row">
                      <span>z<sub>{i + 1}</sub> = clip((q<sub>{i + 1}</sub> −</span>
                      <ThresholdField value={state.z[i].low} title={`${disturbance.lowLabel} для z${i + 1}`} onChange={(value) => setArrayItem("z", i, "low", value)} />
                      <span>) / (</span>
                      <ThresholdField value={state.z[i].crit} title={`${disturbance.critLabel} для z${i + 1}`} onChange={(value) => setArrayItem("z", i, "crit", value)} />
                      <span>− {Number.isFinite(Number(state.z[i].low)) && state.z[i].low !== null ? state.z[i].low : disturbance.lowLabel}), 0, 1)</span>
                    </div>
                  ) : (
                    <div className="disturbance-formula">
                      <span>z<sub>{i + 1}</sub> = clip(q<sub>{i + 1}</sub> / 100, 0, 1)</span>
                    </div>
                  )}
                  {disturbance.kind === "threshold" && !Number.isFinite(Number(state.z[i].low)) && (
                    <div className="disturbance-warn">
                      Пороговые значения {disturbance.lowLabel} и {disturbance.critLabel} не заданы — z<sub>{i + 1}</sub> = 0.
                      Нажмите «Заполнить случайными значениями», чтобы подставить случайные пороги.
                    </div>
                  )}
                </div>;
              })}
            </div>
            <div className="disturbance-foot">
              Возмущения z(t) вычисляются на каждой стадии интегрирования.
              Для пороговых величин требуется {MODEL.disturbances.find((item) => item.kind === "threshold")?.critLabel ?? "Lкр"} &gt; {MODEL.disturbances.find((item) => item.kind === "threshold")?.lowLabel ?? "L₀"}.
            </div>
          </section>

          <section className="data-panel functions-panel">
            <div className="panel-heading blue function-heading"><h2>Коэффициенты функций</h2><button onClick={() => setShowFunctions(!showFunctions)}>{showFunctions ? "Свернуть" : "Развернуть"}</button></div>
            {showFunctions && <>
              <div className="function-hint">f<sub>k</sub>(u) = a<sub>k</sub>·u³ + b<sub>k</sub>·u² + c<sub>k</sub>·u + d<sub>k</sub>, u ∈ [0; 1]. Требования калибровки: f<sub>k</sub>(u) ≥ 0 и f′<sub>k</sub>(u) ≥ 0 на [0; 1].</div>
              <div className="function-list">{state.functions.map((params, i) => {
                const check = checkFunction(params);
                // f_{3n-2} — от x_n, f_{3n-1} — от S_n⁺, f_{3n} — от S_n⁻ (n — номер показателя).
                const n = Math.floor(i / 3) + 1;
                const arg = [
                  <>x<sub>{n}</sub></>,
                  <>S<sub>{n}</sub><sup>+</sup></>,
                  <>S<sub>{n}</sub><sup>−</sup></>,
                ][i % 3];
                return <div className="function-row" key={i}>
                  <b>f<sub>{i + 1}</sub>({arg}) =</b>
                  {(["a", "b", "c", "d"]).map((field, index) => <React.Fragment key={field}>
                    <label className="coefficient-field"><NumberField title={`${field}${i + 1}`} value={params[field]} step="0.01" onChange={(value) => setArrayItem("functions", i, field, value)} /></label>
                    {index < 3 && <span className="poly-term">{index < 2 && i % 3 !== 0 ? <>({arg})</> : arg}{["³", "²", ""][index]} +</span>}
                  </React.Fragment>)}
                  <span className={`function-check ${check.nonNegative && check.nonDecreasing ? "ok" : "warn"}`} title={`Неотрицательность: ${check.nonNegative ? "да" : "нет"}; неубывание: ${check.nonDecreasing ? "да" : "нет"}`}>
                    {check.nonNegative && check.nonDecreasing ? "✓" : "!"}
                  </span>
                </div>;
              })}</div>
            </>}
          </section>

          <section className="data-panel lambda-panel">
            <div className="panel-heading blue"><h2>Связи с возмущениями λ и веса w</h2></div>
            <div className="lambda-hint">
              M<sub>i</sub>(t) = 1 + Σ<sub>r∈Rᵢ</sub> λ<sub>i,r</sub>·z<sub>r</sub>(t). Для показателей без возмущений M<sub>i</sub> = 1.
              Веса w<sub>i</sub> ≥ 0 нормируются к сумме 1.
            </div>
            <div className="lambda-wrap">
              <table className="lambda-table">
                <thead><tr>
                  <th>Показатель</th>
                  {MODEL.disturbances.map((item) => <th key={item.id}>λ<sub>i,{item.id}</sub></th>)}
                  <th>w<sub>i</sub></th>
                </tr></thead>
                <tbody>{MODEL.indicators.map((item, i) => <tr key={item.id}>
                  <th>x{item.id}</th>
                  {MODEL.disturbances.map((disturbance, j) => {
                    const linked = MODEL.equations[i].disturbances.some((entry) => entry.z === disturbance.id);
                    return <td key={j} className={linked ? "" : "lambda-off"}>
                      <input
                        type="number"
                        step="0.05"
                        aria-label={`λ${i + 1},${j + 1}`}
                        value={state.lambda[i][j]}
                        disabled={!linked}
                        onChange={(event) => setMatrixItem("lambda", i, j, Number(event.target.value))}
                      />
                    </td>;
                  })}
                  <td><input type="number" step="0.01" min="0" aria-label={`w${i + 1}`} value={state.weights[i]} onChange={(event) => setArrayItem("weights", i, null, Math.max(0, Number(event.target.value)))} /></td>
                </tr>)}</tbody>
              </table>
            </div>
            <div className="lambda-foot">
              <button onClick={() => setValue("weights", Array(27).fill(1 / 27))}>Равные веса</button>
              <span>Сумма w<sub>i</sub> = {fmt(state.weights.reduce((sum, value) => sum + Math.max(0, Number(value) || 0), 0))}</span>
            </div>
          </section>
        </div>

        <div className="bottom-controls">
          <button onClick={randomize}>Заполнить случайными значениями</button>
          <button className="calculate-button" onClick={run}>Вычислить результат</button>
        </div>

        {warnings.length > 0 && (
          <section className="warnings-panel">
            <b>Проверка исходных данных</b>
            <ul>{warnings.map((text, i) => <li key={i}>{text}</li>)}</ul>
          </section>
        )}

        <section className="time-settings">
          <b>Параметры интегрирования</b>
          <label>Конечное время t <NumberField value={state.duration} min="0.02" step="0.1" onChange={(value) => setValue("duration", Math.max(0.02, value))} /></label>
          <label>Шаг h <NumberField value={state.step} min="0.001" max="0.1" step="0.005" onChange={(value) => setValue("step", clamp(value, 0.001, 0.1))} /></label>
          <button onClick={() => { setState(withRandomThresholds(DEFAULT_STATE)); setRows(null); }}>Сбросить</button>
        </section>
      </>}

      {tab === "dependencies" && (
        <section className="data-panel dependency-panel">
          <div className="panel-heading blue"><h2>Знаковая матрица A · 27 × 32</h2></div>

          <div className={`matrix-checks ${matrixCheck.ok ? "ok" : "warn"}`}>
            <b>{matrixCheck.ok ? "Контрольные суммы выполняются" : "Контрольные суммы не выполняются"}</b>
            <span>+1 (положительные связи): <b>{matrixCheck.actual.positive}</b> / {MATRIX_CHECKS.positive}</span>
            <span>−1 (внутренние): <b>{matrixCheck.actual.negativeInternal}</b> / {MATRIX_CHECKS.negativeInternal}</span>
            <span>−1 (внешние): <b>{matrixCheck.actual.negativeExternal}</b> / {MATRIX_CHECKS.negativeExternal}</span>
            <span>Ненулевых: <b>{matrixCheck.actual.total}</b> / {MATRIX_CHECKS.total}</span>
            <span>Диагональ: <b>нулевая</b></span>
            <button onClick={downloadMatrix}>Скачать matrix_A.csv</button>
          </div>

          <div className="matrix-legend">
            +1 — положительная внутренняя связь · −1 — отрицательная внутренняя или внешняя связь · 0 — связи нет.
            Промежуточные компоненты X₁–X₄ в модели отсутствуют.
          </div>

          <div className="dependency-wrap">
            <table className="dependency-table">
              <thead><tr>
                <th>Цель</th>
                {MATRIX_COLUMNS.map((name) => <th key={name}>{name}</th>)}
              </tr></thead>
              <tbody>{DEPENDENCY_TABLE.map((row, i) => <tr key={i}>
                <th>x{i + 1}</th>
                {row.map((value, j) => <td key={j} className={value === 1 ? "cell-pos" : value === -1 ? "cell-neg" : "cell-zero"}>{value}</td>)}
              </tr>)}</tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "result" && rows && <div className="results-page">
        <div className="result-title"><div><div className="eyebrow">РЕЗУЛЬТАТ МОДЕЛИРОВАНИЯ</div><h2>Полученный результат</h2><p>Нелинейная динамика изменения показателей и их распределение в контрольные моменты времени</p></div></div>
        <div className="result-grid">
          <section className="result-panel"><h3>График изменения показателей во времени</h3><LineChart rows={rows} /></section>
          <section className="result-panel radar-results">
            <h3>Лепестковые диаграммы</h3>
            <div className="radar-grid">{radarRows.map((row, i) => <RadarChart row={row} initialRow={rows[0]} key={i} />)}</div>
            <div className="radar-legend"><span><i className="blue-dot" /> Текущие значения</span><span><i className="red-line" /> Начальный профиль (t = 0)</span></div>
          </section>
        </div>
        <section className="result-panel summary-panel">
          <div className="summary-head">
            <h3>Итоговые значения при t = {fmt(rows.at(-1).t)}</h3>
            <label className="p-mode">
              Модель оценки P
              <select value={state.pMode} onChange={(event) => setValue("pMode", event.target.value)}>
                <option value="equal">Равновесовая · (1/27)·Σxᵢ</option>
                <option value="weighted">Взвешенная · Σwᵢxᵢ</option>
              </select>
            </label>
          </div>
          <div className="summary-values">
            <div className="summary-main">
              <span>Практичность ПО · P{state.pMode === "weighted" ? " (взвешенная)" : ""}</span>
              <b>{fmt(state.pMode === "weighted" ? rows.at(-1).Pw : rows.at(-1).P)}</b>
            </div>
            {MODEL.indicators.map((item, i) => <div key={item.id}><span>x{item.id} · {item.name}</span><b>{fmt(rows.at(-1).x[i])}</b></div>)}
          </div>
          <p className="summary-note">
            P<sub>равн</sub> = {fmt(rows.at(-1).P)} · P<sub>взвеш</sub> = {fmt(rows.at(-1).Pw)}
          </p>
          <h3>Значения показателей x₁–x₂₇</h3>
          <div className="value-grid">{MODEL.indicators.map((item, i) => <div key={item.id}><b>x{item.id}</b><span>{item.name}</span><strong>{fmt(rows.at(-1).x[i])}</strong></div>)}</div>
        </section>

        <section className="result-panel fit-panel">
          <div className="summary-head">
            <h3>Проверка адекватности и калибровка</h3>
            <label className="p-mode">
              Сравнение с фактическими данными по
              <select value={state.observedTarget} onChange={(event) => setValue("observedTarget", event.target.value)}>
                <option value="P">P(t)</option>
                {MODEL.indicators.map((item) => <option key={item.id} value={`x${item.id}`}>x{item.id}(t)</option>)}
              </select>
            </label>
          </div>

          <div className="fit-input">
            <label>
              Фактические данные «t:значение; t:значение»
              <textarea
                rows={2}
                value={state.observed}
                placeholder="0:0,58; 0,5:0,61; 1:0,63"
                onChange={(event) => setValue("observed", event.target.value)}
              />
            </label>
          </div>

          {fit && fit.count > 0 ? (
            <>
              <div className="fit-metrics">
                <div><span>Точек сравнения</span><b>{fit.count}</b></div>
                <div><span>MAE</span><b>{fmt4(fit.mae)}</b></div>
                <div><span>RMSE</span><b>{fmt4(fit.rmse)}</b></div>
                <div><span>Макс. |ошибка|</span><b>{fmt4(fit.maxError)}</b></div>
              </div>

              <div className="fit-table-wrap">
                <table className="fit-table">
                  <thead><tr><th>t</th><th>Факт</th><th>Модель</th><th>Ошибка</th></tr></thead>
                  <tbody>{fit.points.map((point, i) => <tr key={i}>
                    <td>{fmt(point.t)}</td>
                    <td>{fmt(point.observed)}</td>
                    <td>{fmt(point.model)}</td>
                    <td className={Math.abs(point.error) > 0.1 ? "err-high" : ""}>{fmt4(point.error)}</td>
                  </tr>)}</tbody>
                </table>
              </div>
            </>
          ) : (
            <p className="fit-empty">
              Фактические данные не заданы. Введите хотя бы одну пару «t:значение», чтобы рассчитать MAE и RMSE.
            </p>
          )}

          <div className="fit-actions">
            <label className="p-mode">
              Приращение для анализа чувствительности
              <NumberField value={state.sensDelta} step="0.01" min="0.001" onChange={(value) => setValue("sensDelta", Math.max(0.001, value))} />
            </label>
            <button onClick={() => setShowFit(!showFit)}>{showFit ? "Скрыть анализ чувствительности и знаков" : "Выполнить анализ чувствительности и знаков"}</button>
          </div>

          {showFit && sens && (
            <>
              <h3>Анализ чувствительности P к параметрам модели</h3>
              <p className="fit-note">
                Базовое значение P = {fmt4(sens.base)}, приращение параметра = {fmt(sens.delta)}.
                Показан прирост итоговой оценки при увеличении параметра.
              </p>
              <div className="sens-groups">
                {sens.groups.map((group) => <div key={group.group}>
                  <span>{group.group}</span>
                  <b>Σ|ΔP| = {fmt4(group.total)}</b>
                  <em>max |ΔP| = {fmt4(group.max)} · параметров: {group.count}</em>
                </div>)}
              </div>
              <div className="fit-table-wrap">
                <table className="fit-table">
                  <thead><tr><th>Параметр</th><th>Группа</th><th>ΔP</th><th>ΔP / приращение</th></tr></thead>
                  <tbody>{sens.entries.slice(0, 30).map((entry, i) => <tr key={i}>
                    <td>{entry.label}</td>
                    <td>{entry.group}</td>
                    <td>{fmt4(entry.effect)}</td>
                    <td>{fmt4(entry.relative)}</td>
                  </tr>)}</tbody>
                </table>
              </div>
              <p className="fit-note">Показаны 30 наиболее чувствительных параметров из {sens.entries.length}.</p>
            </>
          )}

          {showFit && signs && (
            <>
              <h3>Проверка знаков причинно-следственных связей</h3>
              <p className={`fit-status ${signs.ok ? "ok" : "warn"}`}>
                {signs.ok
                  ? `Знаки всех ${signs.internal} внутренних и ${signs.external} внешних связей совпадают со знаковой матрицей A.`
                  : `Обнаружено расхождений: ${signs.issues.length}. Проверено внутренних связей — ${signs.internal}, внешних — ${signs.external}.`}
              </p>
              {signs.issues.length > 0 && (
                <div className="fit-table-wrap">
                  <table className="fit-table">
                    <thead><tr><th>Цель</th><th>Источник</th><th>В матрице A</th><th>Фактически</th><th>Наклон</th></tr></thead>
                    <tbody>{signs.issues.map((issue, i) => <tr key={i}>
                      <td>x{issue.target}</td>
                      <td>{issue.source}</td>
                      <td>{issue.declared}</td>
                      <td>{issue.actual}</td>
                      <td>{fmt4(issue.slope)}</td>
                    </tr>)}</tbody>
                  </table>
                </div>
              )}
              <p className="fit-note">
                Знаки проверяются численно: сравнивается знак ∂(dxᵢ/dt)/∂xⱼ и ∂(dxᵢ/dt)/∂zᵣ
                в начальной точке с матрицей A. Расхождения возможны при отрицательных βᵢ,
                неположительных функциях или нулевых коэффициентах влияния.
              </p>
            </>
          )}
        </section>
      </div>}

      {tab === "equations" && rows && (
        <div className="equations-page">
          <div className="result-title">
            <div>
              <div className="eyebrow">МАТЕМАТИЧЕСКОЕ ОПИСАНИЕ</div>
              <h2>Система дифференциальных уравнений</h2>
              <p>
                Уравнения с подставленными параметрами исходных данных.
                Значения и производные рассчитаны для начального момента времени t = 0.
              </p>
            </div>
          </div>

          <section className="equation-method">
            <h3>Используемая модель</h3>
            <p>Для каждого показателя используется уравнение:</p>
            <div className="equation-formula">
              dxᵢ/dt = (1/xᵢ*) · f₍₃ᵢ₋₂₎(xᵢ) · [Bᵢ − Dᵢ]
            </div>
            <div className="equation-formula">
              Bᵢ = αᵢ · f₍₃ᵢ₋₁₎(Sᵢ⁺),&nbsp;&nbsp;
              Dᵢ = βᵢ · f₍₃ᵢ₎(Sᵢ⁻) · Mᵢ,&nbsp;&nbsp;
              Mᵢ = 1 + Σᵣ∈Rᵢ λᵢᵣ · zᵣ
            </div>
            <p>
              Sᵢ⁺ и Sᵢ⁻ — средние значения положительных и отрицательных
              внутренних источников, Rᵢ — множество связанных возмущений.
              Для нормированной модели xᵢ* = 1.
            </p>
            <p>
              Вспомогательные функции — кубические полиномы
              fₖ(u) = aₖu³ + bₖu² + cₖu + dₖ, u ∈ [0; 1].
              Численное интегрирование выполняется методом
              Рунге — Кутты 4-го порядка с покомпонентным ограничением
              xᵢ ∈ [0; 1] после каждого полного шага.
            </p>
          </section>

          <div className="equation-count">
            Всего уравнений: <b>{equationDetails.length}</b>
          </div>

          <div className="equation-list">
            {equationDetails.map((item) => (
              <section className="equation-card" key={item.id}>
                <div className="equation-card-header">
                  <div>
                    <h3>dx{item.id}/dt — x{item.id}</h3>
                    <p>{item.name}</p>
                  </div>
                  <div className="equation-derivative">
                    <span>Производная при t = 0</span>
                    <b>{fmt(item.derivative)}</b>
                  </div>
                </div>

                <div className="equation-section">
                  <b>1. Исходное уравнение</b>
                  <div className="equation-expression">{item.equationText}</div>
                </div>

                <div className="equation-section">
                  <b>2. Агрегированные влияния</b>
                  <div className="equation-values">
                    <span>S{item.id}⁺ = {item.sPositiveText} = <b>{fmt(item.sPositive)}</b></span>
                    <span>S{item.id}⁻ = {item.sNegativeText} = <b>{fmt(item.sNegative)}</b></span>
                    <span>α{item.id} = <b>{fmt(item.alpha)}</b></span>
                    <span>β{item.id} = <b>{fmt(item.beta)}</b></span>
                  </div>
                </div>

                <div className="equation-section">
                  <b>3. Подстановка коэффициентов функций</b>
                  {item.functionIds.map((functionId, index) => {
                    const params = state.functions[functionId - 1];
                    return (
                      <div className="function-substitution" key={index}>
                        <span>f{functionId}(u)</span>
                        <code>
                          {params.a}u³ + {params.b}u² + {params.c}u + {params.d}
                        </code>
                        <span>= {fmt(item.functionValues[index])}</span>
                        <div className="equation-small">
                          Подстановка аргумента: {item.functionTexts[index]}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="equation-section">
                  <b>4. Множитель внешних возмущений</b>
                  {item.multipliers.length > 0 ? (
                    <>
                      <div className="equation-expression">
                        M{item.id}(0) = 1 + {item.multiplierText} = {fmt(item.externalMultiplier)}
                      </div>
                      <div className="equation-values">
                        {item.multipliers.map((entry) => (
                          <span key={entry.z}>
                            λ{item.id},{entry.z} = <b>{fmt(entry.lambda)}</b>,
                            z{entry.z}(0) = <b>{fmt(entry.value)}</b>
                          </span>
                        ))}
                      </div>
                    </>
                  ) : (
                    <div className="equation-expression">
                      R{item.id} пусто, M{item.id}(t) = 1.
                    </div>
                  )}
                </div>

                <div className="equation-section">
                  <b>5. Полная подстановка</b>
                  <div className="equation-expression">dx{item.id}/dt = {item.substitutedText}</div>
                </div>

                <div className="equation-calculation">
                  <div>
                    B{item.id} = α{item.id}·f{item.functionIds[1]}(S{item.id}⁺):
                    <b>{fmt(item.positivePart)}</b>
                  </div>
                  <div>
                    D{item.id} = β{item.id}·f{item.functionIds[2]}(S{item.id}⁻)·M{item.id}:
                    <b>{fmt(item.negativePart)}</b>
                  </div>
                  <div>
                    f{item.functionIds[0]}(x{item.id}):
                    <b>{fmt(item.functionValues[0])}</b>
                  </div>
                  <div className="equation-final">
                    dx{item.id}/dt = <b>{fmt(item.derivative)}</b>
                  </div>
                </div>
              </section>
            ))}
          </div>
        </div>
      )}

      <footer>Калькулятор практичности программного обеспечения · React · GitHub Pages</footer>
    </main>
  );
}