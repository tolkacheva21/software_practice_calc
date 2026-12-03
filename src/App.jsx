
import React, { useMemo, useState } from "react";
import {
  MODEL,
  DEPENDENCY_TABLE,
  MATRIX_COLUMNS,
  verifyMatrix,
  MATRIX_A,
} from "./modelData.js";
import {
  DEFAULT_STATE,
  calculate,
  checkFunction,
  formatArgument,
  formatEquationValue,
  functionSources,
  validateState,
} from "./model.js";
import "./styles.css";

const fmt = (v) => Number(v ?? 0).toFixed(3).replace(".", ",");
const clamp = (v, min = 0, max = 1) =>
  Math.min(max, Math.max(min, Number.isFinite(Number(v)) ? Number(v) : 0));
const rand = (a, b) => Number((a + Math.random() * (b - a)).toFixed(2));

const SUBSCRIPTS = {
  0: "₀", 1: "₁", 2: "₂", 3: "₃", 4: "₄",
  5: "₅", 6: "₆", 7: "₇", 8: "₈", 9: "₉",
};

const sub = (n) =>
  String(n).split("").map((digit) => SUBSCRIPTS[digit] ?? digit).join("");

const indexedText = (value) =>
  String(value ?? "").replace(
    /([xfz])(\d+)/g,
    (_, letter, number) => letter + sub(number)
  );

function NumberField({
  value,
  onChange,
  step = "0.01",
  min,
  max,
  label,
  allowEmpty = false,
}) {
  return (
    <input
      aria-label={label}
      title={label}
      type="number"
      value={value ?? ""}
      step={step}
      min={min}
      max={max}
      onChange={(e) =>
        onChange(e.target.value === "" && allowEmpty ? null : Number(e.target.value))
      }
    />
  );
}

function ThresholdField({ value, onChange, label }) {
  return (
    <input
      aria-label={label}
      title={label}
      type="number"
      step="1"
      placeholder="Задать"
      value={value ?? ""}
      onChange={(e) =>
        onChange(e.target.value === "" ? null : Number(e.target.value))
      }
    />
  );
}

const COLORS = [
  "#247ba0",
  "#d1495b",
  "#3b8c68",
  "#8064a2",
  "#e08e35",
  "#2696a6",
  "#9c6b55",
  "#c45b9a",
  "#65717c",
];

const INDICATOR_GROUPS = [0, 9, 18].map((start) =>
  MODEL.indicators.slice(start, start + 9)
);

function IndicatorChart({ rows, indicators, range }) {
  const plotId = `plot-${indicators[0].id}`;
  const W = 1250;
  const H = 540;
  const L = 65;
  const R = 220;
  const T = 28;
  const B = 55;

  const lastT = Math.max(rows.at(-1)?.t ?? 1, 1e-9);

  const xx = (t) => L + (t / lastT) * (W - L - R);
  const yy = (v) => T + (1 - clamp(v)) * (H - T - B);

  const smoothPath = (pts) => {
    if (pts.length < 2) return "";

    let d = `M ${pts[0][0]} ${pts[0][1]}`;

    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];

      const c1 = [
        p1[0] + (p2[0] - p0[0]) / 6,
        p1[1] + (p2[1] - p0[1]) / 6,
      ];

      const c2 = [
        p2[0] - (p3[0] - p1[0]) / 6,
        p2[1] - (p3[1] - p1[1]) / 6,
      ];

      d += ` C ${c1[0]} ${c1[1]}, ${c2[0]} ${c2[1]}, ${p2[0]} ${p2[1]}`;
    }

    return d;
  };

  // Распределяем подписи по вертикали, чтобы они не накладывались.
  const labelPositions = indicators.map((item, i) => ({
    id: item.id,
    name: item.name,
    color: COLORS[i],
    actualY: yy(rows.at(-1).x[item.id - 1]),
  }));

  labelPositions.sort((a, b) => a.actualY - b.actualY);

  const minGap = 16;
  const topLimit = T + 8;
  const bottomLimit = H - B - 8;

  labelPositions.forEach((item, i) => {
    item.labelY =
      i === 0
        ? Math.max(topLimit, item.actualY)
        : Math.max(item.actualY, labelPositions[i - 1].labelY + minGap);
  });

  if (labelPositions.length) {
    const overflow =
      labelPositions.at(-1).labelY - bottomLimit;

    if (overflow > 0) {
      labelPositions.forEach((item) => {
        item.labelY -= overflow;
      });
    }
  }

  return (
    <div className="chart-scroll">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="line-chart"
        role="img"
        aria-label={`График изменения показателей ${range}`}
      >
        {Array.from({ length: 11 }, (_, i) => {
          const v = i / 10;
          const y = yy(v);

          return (
            <g key={`y-${i}`}>
              <line
                x1={L}
                x2={W - R}
                y1={y}
                y2={y}
                stroke="#e4e9ed"
              />
              <text x={L - 10} y={y + 4} textAnchor="end">
                {v.toFixed(1)}
              </text>
            </g>
          );
        })}

        {Array.from({ length: 11 }, (_, i) => {
          const x = xx((lastT * i) / 10);

          return (
            <g key={`x-${i}`}>
              <line
                x1={x}
                x2={x}
                y1={T}
                y2={H - B}
                stroke="#f0f2f4"
              />
              <text x={x} y={H - B + 20} textAnchor="middle">
                {(i / 10).toFixed(1)}
              </text>
            </g>
          );
        })}

        <line
          x1={L}
          x2={W - R}
          y1={H - B}
          y2={H - B}
          stroke="#52616b"
        />

        <line
          x1={L}
          x2={L}
          y1={T}
          y2={H - B}
          stroke="#52616b"
        />

        <text x={(L + W - R) / 2} y={H - 10} textAnchor="middle">
          Время t (T = {fmt(lastT)})
        </text>

        <text
          transform={`translate(17 ${(T + H - B) / 2}) rotate(-90)`}
          textAnchor="middle"
        >
          Значение показателя
        </text>

        <defs>
          <clipPath id={plotId}>
            <rect
              x={L}
              y={T}
              width={W - L - R}
              height={H - T - B}
            />
          </clipPath>
        </defs>

        <g clipPath={`url(#${plotId})`}>
          {indicators.map((item, i) => {
            const points = rows.map(({ t, x }) => [xx(t), yy(x[item.id - 1])]);
            const color = COLORS[i];

            return (
              <path
                key={item.id}
                d={smoothPath(points)}
                fill="none"
                stroke={color}
                strokeWidth="2"
                strokeLinejoin="round"
              />
            );
          })}
        </g>

        {/* Подписи каждой кривой непосредственно на графике */}
        {labelPositions.map((item) => (
          <g key={item.id}>
            <line
              x1={W - R}
              y1={item.actualY}
              x2={W - R + 7}
              y2={item.labelY}
              stroke={item.color}
              strokeWidth="1.3"
            />

            <circle
              cx={W - R}
              cy={item.actualY}
              r="3"
              fill={item.color}
            />

            <text
              x={W - R + 12}
              y={item.labelY + 4}
              fill={item.color}
              className="curve-label"
            >
              x{sub(item.id)}
              <title>{item.name}</title>
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

const RADAR_STROKES = {
  initial: "#964503",
  current: "#174eb5",
  limit: "#ff0000",
};
const RADAR_LIMIT_DASH = "5 3";

function RadarChart({ row, initialRow, limit }) {
  const cx = 150;
  const cy = 140;
  const r = 115;
  const count = 27;
  const exceedsLimit = limit !== null && row.P - limit > 1e-12;
  const legend = [
    { label: "Начальные значения", color: RADAR_STROKES.initial },
    { label: "Текущие значения", color: RADAR_STROKES.current },
  ];
  if (limit !== null) {
    legend.push({ label: "Предел", color: RADAR_STROKES.limit, dash: RADAR_LIMIT_DASH });
  }

  const point = (i, v, offset = 0) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / count;
    const rr = r * clamp(v) + offset;

    return [
      cx + rr * Math.cos(a),
      cy + rr * Math.sin(a),
    ];
  };

  const polygon = (values) =>
    values.map((v, i) => point(i, v).join(",")).join(" ");

  return (
    <div className="radar-card">
      <b className="radar-title">t = {fmt(row.t)}</b>

      <svg viewBox="0 0 300 290" className="radar">
        {[0.25, 0.5, 0.75, 1].map((v) => (
          <polygon
            key={v}
            points={polygon(Array(27).fill(v))}
            fill="none"
            stroke="#d9e0e6"
          />
        ))}

        {Array.from({ length: 27 }, (_, i) => {
          const [x, y] = point(i, 1);
          const [tx, ty] = point(i, 1, 16);

          return (
            <g key={i}>
              <line
                x1={cx}
                y1={cy}
                x2={x}
                y2={y}
                stroke="#e6eaee"
              />

              <text
                x={tx}
                y={ty}
                textAnchor="middle"
                dominantBaseline="middle"
                className="radar-label"
              >
                x<tspan fontSize="0.82em" baselineShift="sub">{i + 1}</tspan>
              </text>
            </g>
          );
        })}

        <polygon
          points={polygon(initialRow.x)}
          fill="#c25903"
          fillOpacity="0.08"
          stroke={RADAR_STROKES.initial}
          strokeWidth="2.5"
        />

        <polygon
          points={polygon(row.x)}
          fill="#5e96ff60"
          fillOpacity="0.22"
          stroke={RADAR_STROKES.current}
          strokeWidth="2.5"
        />

        {limit !== null && (
          <polygon
            points={polygon(Array(count).fill(limit))}
            fill="none"
            stroke={RADAR_STROKES.limit}
            strokeWidth="2.5"
            strokeDasharray={RADAR_LIMIT_DASH}
          />
        )}
      </svg>

      <small className="radar-legend">
        {legend.map(({ label, color, dash }) => (
          <span key={label}>
            <svg width="26" height="8" aria-hidden="true">
              <line x1="1" y1="4" x2="25" y2="4" stroke={color} strokeWidth="2.5" strokeDasharray={dash} />
            </svg>
            {label}
          </span>
        ))}
      </small>
      {limit !== null && (
        <p>
          Предел {String(limit).replace(".", ",")}.
          {exceedsLimit && <>{" "}<b>Предел превышен</b></>}
        </p>
      )}
    </div>
  );
}

export default function App() {
  const [state, setState] = useState(() =>
    structuredClone(DEFAULT_STATE)
  );

  const [tab, setTab] = useState("input");
  const [rows, setRows] = useState(null);
  const [equations, setEquations] = useState([]);
  const [showFunctions, setShowFunctions] = useState(true);
  const [practicabilityLimit, setPracticabilityLimit] = useState(null);

  const warnings = useMemo(
    () => validateState(state),
    [state]
  );

  const matrixCheck = useMemo(
    () => verifyMatrix(MATRIX_A),
    []
  );

  const setTop = (key, value) => {
    setState((s) => ({ ...s, [key]: value }));
  };

  const setItem = (key, index, field, value) => {
    setState((s) => ({
      ...s,
      [key]: s[key].map((item, i) =>
        i !== index
          ? item
          : field
            ? { ...item, [field]: value }
            : value
      ),
    }));
  };

  const randomize = () => {
    setState((s) => ({
      ...s,
      x0: s.x0.map(() => rand(0.2, 0.9)),
      functions: s.functions.map(() => ({
        a: rand(0.08, 0.25),
        b: rand(-0.15, -0.02),
        c: rand(0.6, 1.1),
      })),

      z: s.z.map((v, i) => ({
        ...v,
        m: rand(5, 40),
        b: rand(0, 5),
        g: rand(1, 15),
        low:
          MODEL.disturbances[i].kind === "threshold"
            ? rand(10, 50)
            : v.low,
        crit:
          MODEL.disturbances[i].kind === "threshold"
            ? rand(80, 180)
            : v.crit,
      })),
    }));

    setRows(null);
    setEquations([]);
    setTab("input");
  };

  const reset = () => {
    setState(structuredClone(DEFAULT_STATE));
    setRows(null);
    setEquations([]);
    setShowFunctions(true);
    setPracticabilityLimit(null);
    setTab("input");
  };

  const run = () => {
    const result = calculate(state);

    setRows(result.rows);
    setEquations(result.equations);
    setTab("result");
  };

  const radarRows = useMemo(() => {
    if (!rows) return [];

    return Array.from({ length: 6 }, (_, i) => {
      const t = (rows.at(-1).t * i) / 5;

      return rows.reduce(
        (best, row) =>
          Math.abs(row.t - t) < Math.abs(best.t - t)
            ? row
            : best,
        rows[0]
      );
    });
  }, [rows]);

  return (
    <main className="app">
      <header className="topbar">
        <div className="topbar-main">
          <div className="eyebrow">
            МАТЕМАТИЧЕСКАЯ МОДЕЛЬ · 27 ПОКАЗАТЕЛЕЙ
          </div>

          <h1>Оценка практичности программного обеспечения</h1>

          <p>
            Практичность ПО — способность программного продукта быть
            понятным, удобным, легко изучаемым и привлекательным для
            пользователя при применении в заданных условиях.
          </p>

          <div className="model-description">
            <b>Структура модели:</b> 27 динамических показателей
            x₁–x₂₇, 5 внешних возмущений z₁–z₅, 81 вспомогательная
            кубическая функция f₁–f₈₁ и знаковая матрица A размером
            27 × 32. Итоговый показатель P — среднее значение 27
            показателей. Динамика рассчитывается методом Рунге —
            Кутты 4-го порядка.
          </div>
        </div>

        <div className="top-stats">
          <span><b>27</b> показателей</span>
          <span><b>5</b> возмущений</span>
        </div>
      </header>

      <nav className="tabs">
        <button
          className={tab === "input" ? "active" : ""}
          onClick={() => setTab("input")}
        >
          Исходные данные
        </button>

        <button
          className={tab === "dependencies" ? "active" : ""}
          onClick={() => setTab("dependencies")}
        >
          Зависимость признаков
        </button>

        <button
          disabled={!rows}
          className={tab === "result" ? "active" : ""}
          onClick={() => setTab("result")}
        >
          Полученный результат
        </button>

        <button
          disabled={!rows}
          className={tab === "equations" ? "active" : ""}
          onClick={() => setTab("equations")}
        >
          Уравнения модели
        </button>
      </nav>

      {tab === "input" && (
        <>
          <div className="input-grid">
            <section className="data-panel indicators-panel">
              <div className="panel-heading blue">
                <h2>Исследуемые показатели</h2>
              </div>

              <div className="indicator-table-wrap">
                <table className="indicator-table">
                  <thead>
                    <tr>
                      <th>Показатель</th>
                      <th>xᵢ(0)</th>
                    </tr>
                  </thead>

                  <tbody>
                    {MODEL.indicators.map((item, i) => (
                      <tr key={item.id}>
                        <td>
                          <b>x{sub(item.id)}</b>
                          <span>{item.name}</span>
                        </td>

                        <td>
                          <NumberField
                            label={`x${item.id}(0)`}
                            value={state.x0[i]}
                            min="0"
                            max="1"
                            step="0.01"
                            onChange={(v) =>
                              setItem("x0", i, null, clamp(v))
                            }
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="data-panel disturbance-panel">
              <div className="panel-heading blue">
                <h2>Внешние возмущения</h2>
              </div>

              <div className="disturbance-list">
                {MODEL.disturbances.map((meta, i) => {
                  const item = state.z[i];
                  const hasThresholds = meta.kind === "threshold";

                  const formula = (withValues) => {
                    const parameter = (name, symbol) => withValues ? (
                      <NumberField
                        label={`${name} z${meta.id}`}
                        value={item[name]}
                        step="0.1"
                        onChange={(v) => setItem("z", i, name, v)}
                      />
                    ) : <span>{symbol}</span>;

                    const threshold = (name, symbol, label) => withValues ? (
                      <ThresholdField
                        label={`${label} z${meta.id}`}
                        value={item[name]}
                        onChange={(v) => setItem("z", i, name, v)}
                      />
                    ) : <span>{symbol}</span>;

                    return (
                      <>
                        <span>z<sub>{meta.id}</sub>(t) = (</span>
                        {parameter("m", "m")}
                        <span>+</span>
                        {parameter("b", "b")}
                        <span>· t +</span>
                        {parameter("g", "g")}
                        <span>· sin(</span>
                        {parameter("omega", "ω")}
                        <span>· t +</span>
                        {parameter("phi", "φ")}
                        {hasThresholds ? (
                          <>
                            <span>) −</span>
                            {threshold("low", meta.lowLabel, "Нижний порог")}
                            <span>) / (</span>
                            {threshold("crit", meta.critLabel, "Верхний порог")}
                            <span>− {withValues ? `(${item.low ?? "…"})` : meta.lowLabel})</span>
                          </>
                        ) : (
                          <span>)) / 100</span>
                        )}
                      </>
                    );
                  };

                  return (
                    <div className="disturbance" key={meta.id}>
                      <div className="disturbance-name">
                        <b>z<sub>{i + 1}</sub>(t)</b>
                        <span>{meta.name}</span>
                      </div>

                      <div className="disturbance-formula disturbance-equation normalization-equation">
                        {formula(false)}
                      </div>
                      <div className="disturbance-formula disturbance-equation">
                        {formula(true)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="data-panel functions-panel">
              <div className="panel-heading blue function-heading">
                <h2>Коэффициенты функций</h2>

                <button
                  onClick={() => setShowFunctions((v) => !v)}
                >
                  {showFunctions ? "Свернуть" : "Развернуть"}
                </button>
              </div>

              {showFunctions && (
                <>
                  <div className="function-hint">
                    Каждая функция имеет вид:
                    <br />
                    f(u) = a·u³ + b·u² + c·u, u ∈ [0; 1].
                    <br />
                    Поля коэффициентов расположены непосредственно в формулах.
                  </div>

                  <div className="function-list">
                    {state.functions.map((p, i) => {
                      const eq = MODEL.equations[Math.floor(i / 3)];
                      const sources = functionSources(eq)[i % 3];
                      const check = checkFunction(p);
                      const argument = indexedText(formatArgument(sources));
                      const factor = sources.length > 1 ? `(${argument})` : argument;

                      return (
                        <div className="function-row" key={i}>
                          <b className="function-name">
                            f<sub>{i + 1}</sub>({argument}) =
                          </b>

                          {["a", "b", "c"].map((coefficient, term) => (
                            <div className="function-term" key={coefficient}>
                              {term > 0 && <span className="function-plus">+</span>}
                              <NumberField
                                label={`${coefficient}${i + 1}`}
                                value={p[coefficient]}
                                onChange={(v) => setItem("functions", i, coefficient, v)}
                              />
                              <span>
                                · {factor}
                                {term < 2 && <sup>{3 - term}</sup>}
                              </span>
                            </div>
                          ))}

                          <span
                            className={`function-check ${
                              check.nonNegative && check.nonDecreasing
                                ? "ok"
                                : "warn"
                            }`}
                            title="Проверка функции"
                          >
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>
          </div>

          <section className="time-settings">
            <b>Параметры моделирования</b>

            <label>
              Время моделирования T
              <NumberField
                label="Длительность"
                value={state.duration}
                min="0.02"
                step="0.1"
                onChange={(v) =>
                  setTop("duration", Math.max(0.02, v))
                }
              />
            </label>

            <label>
              Шаг интегрирования h
              <NumberField
                label="Шаг"
                value={state.step}
                min="0.001"
                max="0.1"
                step="0.001"
                onChange={(v) =>
                  setTop("step", clamp(v, 0.001, 0.1))
                }
              />
            </label>

            <label>
              Предельная практичность P
              <NumberField
                label="Предельная практичность P (от 0 до 1)"
                value={practicabilityLimit}
                min="0"
                max="1"
                step="any"
                allowEmpty
                onChange={(v) =>
                  setPracticabilityLimit(v === null ? null : clamp(v))
                }
              />
            </label>
          </section>

          {warnings.length > 0 && (
            <div className="warnings">
              <b>Предупреждения:</b>
              {warnings.map((w, i) => (
                <p key={i}>{indexedText(w)}</p>
              ))}
            </div>
          )}

          <div className="bottom-controls">
            <button onClick={randomize}>
              Заполнить случайными значениями
            </button>

            <button onClick={reset}>Сбросить форму</button>

            <button className="calculate-button" onClick={run}>
              Рассчитать результат
            </button>
          </div>
        </>
      )}

      {tab === "dependencies" && (
        <section className="data-panel dependency-panel">
          <div className="panel-heading blue">
            <h2>Матрица зависимости признаков</h2>
          </div>

          <div className="matrix-checks">
            <b>
              {matrixCheck.ok ? "Проверка матрицы пройдена" : "Обнаружены ошибки матрицы"}
            </b>
            <span>Размер: 27 × 32</span>
          </div>

          <div className="matrix-legend">
            +1 — положительное влияние · −1 — отрицательное влияние ·
            0 — связь отсутствует.
          </div>

          <div className="dependency-wrap">
            <table className="dependency-table">
              <thead>
                <tr>
                  <th>Цель</th>
                  {MATRIX_COLUMNS.map((name) => (
                    <th key={name}>{indexedText(name)}</th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {DEPENDENCY_TABLE.map((row, i) => (
                  <tr key={i}>
                    <th>x{sub(i + 1)}</th>

                    {row.map((v, j) => (
                      <td
                        key={j}
                        className={
                          v === 1
                            ? "cell-pos"
                            : v === -1
                              ? "cell-neg"
                              : "cell-zero"
                        }
                      >
                        {v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "result" && rows && (
        <div className="results-page">
          <div className="result-title">
            <div>
              <div className="eyebrow">
                РЕЗУЛЬТАТ МОДЕЛИРОВАНИЯ
              </div>
              <h2>Полученный результат</h2>
              <p>Изменение нормированных показателей во времени</p>
            </div>
          </div>

          <section className="result-panel">
            <h3>Графики изменения показателей во времени (0–1)</h3>
            <p className="chart-description">
              Обозначения x₁–x₂₇ подписаны непосредственно возле
              соответствующих кривых.
            </p>
            {INDICATOR_GROUPS.map((indicators) => {
              const range = `x${sub(indicators[0].id)}–x${sub(indicators.at(-1).id)}`;

              return (
                <section key={indicators[0].id}>
                  <h4>{range}</h4>
                  <IndicatorChart rows={rows} indicators={indicators} range={range} />
                </section>
              );
            })}
          </section>

          <section className="result-panel">
            <h3>Лепестковые диаграммы</h3>

            <div className="radar-grid">
              {radarRows.map((row, i) => (
                <RadarChart
                  key={i}
                  row={row}
                  initialRow={rows[0]}
                  limit={practicabilityLimit}
                />
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === "equations" && rows && (
        <div className="equations-page">
          <div className="result-title">
            <div>
              <div className="eyebrow">
                МАТЕМАТИЧЕСКОЕ ОПИСАНИЕ
              </div>
              <h2>Уравнения модели</h2>
              <p>
                Формулы и подстановка исходных параметров для
                начального момента времени t = 0.
              </p>
            </div>
          </div>

          <section className="equation-method">
            <h3>Используемая модель</h3>

            <p>
              В f₍₃ᵢ₋₂₎ подставляется xᵢ, в f₍₃ᵢ₋₁₎ — среднее по
              положительным связям, а в f₍₃ᵢ₎ — значение по отрицательной
              связи. Связанные возмущения усиливают отрицательное влияние
              в (1 + 0,5 · Σ zᵣ) раза.
            </p>
          </section>

          <div className="equation-list">
            {equations.map((item) => (
              <section className="equation-card" key={item.id}>
                <div className="equation-card-header">
                  <div>
                    <h3>
                      dx<sub>{item.id}</sub>/dt — x<sub>{item.id}</sub>
                    </h3>
                    <p>{item.name}</p>
                  </div>

                  <div className="equation-derivative">
                    <span>Производная при t = 0</span>
                    <b>{formatEquationValue(item.derivative)}</b>
                  </div>
                </div>

                <div className="equation-section">
                  <b>1. Исходное уравнение</b>
                  <div className="equation-expression">
                    {indexedText(item.equationText)}
                  </div>
                </div>

                <div className="equation-section">
                  <b>2. Числовая подстановка в функции</b>

                  {item.functions.map(({ id, argument, input, substitution, value }) => (
                    <div className="function-substitution" key={id}>
                      <span>
                        f<sub>{id}</sub>({indexedText(argument)}) ≈
                        {" "}f<sub>{id}</sub>({formatEquationValue(input)})
                      </span>
                      <code>= {substitution}</code>
                      <span>≈ {formatEquationValue(value)}</span>
                    </div>
                  ))}
                </div>

                <div className="equation-section">
                  <b>3. Влияние внешних возмущений</b>

                  {item.disturbances.length > 0 ? (
                    <>
                      <div className="equation-expression">
                        {indexedText(item.symbolicMultiplier)} =
                        {" "}{item.numericMultiplier} ≈ {formatEquationValue(item.externalMultiplier)}
                      </div>
                      {item.disturbances.map(({ id, value }) => (
                        <span className="equation-inline" key={id}>
                          z<sub>{id}</sub>(0) ≈ {formatEquationValue(value)}
                        </span>
                      ))}
                    </>
                  ) : (
                    <div className="equation-expression">Связанных возмущений нет.</div>
                  )}
                </div>

                <div className="equation-section">
                  <b>4. Полная подстановка</b>
                  <div className="equation-expression">
                    dx<sub>{item.id}</sub>/dt ≈
                    {" "}{item.substitutedText}
                  </div>
                </div>

                <div className="equation-calculation">
                  <div>
                    dx<sub>{item.id}</sub>/dt ≈{" "}
                    <b>{formatEquationValue(item.derivative)}</b>
                  </div>
                </div>
              </section>
            ))}
          </div>
        </div>
      )}

      <footer>
        Калькулятор практичности программного обеспечения · React ·
        GitHub Pages
      </footer>
    </main>
  );
}
