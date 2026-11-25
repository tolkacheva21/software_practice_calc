import React, { useMemo, useState } from "react";
import {
  MODEL,
  DEPENDENCY_TABLE,
  MATRIX_CHECKS,
  MATRIX_COLUMNS,
  verifyMatrix,
  MATRIX_A,
} from "./modelData.js";
import {
  DEFAULT_STATE,
  SCENARIOS,
  calculate,
  checkFunction,
  initialX,
  validateState,
} from "./model.js";
import "./styles.css";

const fmt = (v) => Number(v ?? 0).toFixed(3).replace(".", ",");
const clamp = (v, min = 0, max = 1) =>
  Math.min(
    max,
    Math.max( min, Number.isFinite(Number(v)) ? Number(v) : 0)
  );
const rand = (a, b) => Number((a + Math.random() * (b - a)).toFixed(2));

function NumberField({
  value,
  onChange,
  step = "0.01",
  min,
  max,
  label,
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
        onChange(e.target.value === "" ? 0 : Number(e.target.value))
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
      placeholder="задать"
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

function LineChart({ rows }) {
  const W = 1050;
  const H = 500;
  const L = 58;
  const R = 75;
  const T = 22;
  const B = 52;

  const lastT = Math.max(rows.at(-1)?.t ?? 1, 1e-9);

  const xx = (t) => L + (t / lastT) * (W - L - R);
  const yy = (v) => T + (1 - clamp(v)) * (H - T - B);

  const smoothPath = (values) => {
    const pts = values.map((v, i) => [xx(rows[i].t), yy(v)]);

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

  return (
    <div className="chart-scroll">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="line-chart"
        role="img"
        aria-label="Динамика 27 показателей"
      >
        {Array.from({ length: 11 }, (_, i) => {
          const v = i / 10;
          const y = yy(v);

          return (
            <g key={i}>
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
            <g key={i}>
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
          transform={`translate(15 ${(T + H - B) / 2}) rotate(-90)`}
          textAnchor="middle"
        >
          Значение показателя
        </text>

        <defs>
          <clipPath id="plot">
            <rect
              x={L}
              y={T}
              width={W - L - R}
              height={H - T - B}
            />
          </clipPath>
        </defs>

        <g clipPath="url(#plot)">
          {MODEL.indicators.map((item, i) => (
            <path
              key={item.id}
              d={smoothPath(rows.map((r) => r.x[i]))}
              fill="none"
              stroke={COLORS[i % COLORS.length]}
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          ))}
        </g>
      </svg>
    </div>
  );
}

function RadarChart({ row, initialRow }) {
  const cx = 150;
  const cy = 140;
  const r = 96;
  const count = 27;

  const point = (i, v) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / count;
    const rr = r * clamp(v);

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
          const [tx, ty] = point(i, 1.12);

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
                className="radar-label"
              >
                {i + 1}
              </text>
            </g>
          );
        })}

        <polygon
          points={polygon(initialRow.x)}
          fill="#e33434"
          fillOpacity="0.08"
          stroke="#e33434"
          strokeWidth="2.5"
        />

        <polygon
          points={polygon(row.x)}
          fill="#527fd0"
          fillOpacity="0.35"
          stroke="#174db5"
          strokeWidth="2.5"
        />
      </svg>

      <small>Красный — начальные значения; синий — текущие</small>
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

  const warnings = useMemo(
    () => validateState(state),
    [state]
  );

  const matrixCheck = useMemo(
    () => verifyMatrix(MATRIX_A),
    []
  );

  const startX = useMemo(
    () => initialX(state),
    [state]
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
      alpha: s.alpha.map(() => rand(0.5, 1.5)),
      beta: s.beta.map(() => rand(0.5, 1.5)),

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
        delta: rand(5, 30),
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
                      <th>αᵢ</th>
                      <th>βᵢ</th>
                    </tr>
                  </thead>

                  <tbody>
                    {MODEL.indicators.map((item, i) => (
                      <tr key={item.id}>
                        <td>
                          <b>x{item.id}</b>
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

                        <td>
                          <NumberField
                            label={`alpha ${item.id}`}
                            value={state.alpha[i]}
                            onChange={(v) =>
                              setItem("alpha", i, null, v)
                            }
                          />
                        </td>

                        <td>
                          <NumberField
                            label={`beta ${item.id}`}
                            value={state.beta[i]}
                            onChange={(v) =>
                              setItem("beta", i, null, v)
                            }
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="panel-foot">
                Начальные значения xᵢ(0) задаются непосредственно
                в диапазоне [0; 1].
              </div>
            </section>

            <section className="data-panel disturbance-panel">
              <div className="panel-heading blue">
                <h2>Внешние возмущения</h2>
              </div>

              <div className="disturbance-list">
                {MODEL.disturbances.map((meta, i) => {
                  const item = state.z[i];

                  const field = (name, step = "0.1") => (
                    <NumberField
                      label={`${name} z${i + 1}`}
                      value={item[name]}
                      step={step}
                      onChange={(v) =>
                        setItem("z", i, name, v)
                      }
                    />
                  );

                  return (
                    <div className="disturbance" key={meta.id}>
                      <div className="disturbance-name">
                        <b>z{i + 1}(t)</b>
                        <span>{meta.name}</span>
                      </div>

                      <label className="shape-select">
                        Сценарий
                        <select
                          value={item.shape}
                          onChange={(e) =>
                            setItem("z", i, "shape", e.target.value)
                          }
                        >
                          {Object.entries(SCENARIOS).map(
                            ([key, v]) => (
                              <option key={key} value={key}>
                                {v.label}
                              </option>
                            )
                          )}
                        </select>
                      </label>

                      {item.shape === "series" ? (
                        <label className="series-field">
                          Ряд t:q
                          <input
                            value={item.series}
                            onChange={(e) =>
                              setItem("z", i, "series", e.target.value)
                            }
                            placeholder="0:20; 0.5:30; 1:25"
                          />
                        </label>
                      ) : (
                        <div className="disturbance-formula">
                          <span>m</span>
                          {field("m")}
                          <span>b</span>
                          {field("b")}

                          {item.shape === "sine" ? (
                            <>
                              <span>g</span>
                              {field("g")}
                              <span>ω</span>
                              {field("omega")}
                              <span>φ</span>
                              {field("phi")}
                            </>
                          ) : (
                            <>
                              <span>Δ</span>
                              {field("delta")}
                              <span>t₀</span>
                              {field("t0")}
                            </>
                          )}
                        </div>
                      )}

                      {meta.kind === "threshold" && (
                        <div className="disturbance-formula threshold-row">
                          <span>{meta.lowLabel}</span>
                          <ThresholdField
                            label={`Нижний порог z${i + 1}`}
                            value={item.low}
                            onChange={(v) =>
                              setItem("z", i, "low", v)
                            }
                          />

                          <span>{meta.critLabel}</span>
                          <ThresholdField
                            label={`Верхний порог z${i + 1}`}
                            value={item.crit}
                            onChange={(v) =>
                              setItem("z", i, "crit", v)
                            }
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="panel-foot">
                Возмущения рассчитываются на каждом шаге интегрирования
                и влияют на связанные показатели.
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
                    fₖ(u) = aₖ·u³ + bₖ·u² + cₖ·u, u ∈ [0; 1].
                  </div>

                  <div className="function-list">
                    {state.functions.map((p, i) => {
                      const n = Math.floor(i / 3) + 1;

                      const arg =
                        i % 3 === 0
                          ? `x${n}`
                          : i % 3 === 1
                            ? `S${n}+`
                            : `S${n}−`;

                      const check = checkFunction(p);

                      return (
                        <div className="function-row" key={i}>
                          <b>f{i + 1}({arg})</b>

                          {["a", "b", "c"].map((k) => (
                            <label className="coefficient-field" key={k}>
                              <span>{k}</span>
                              <NumberField
                                label={`${k}${i + 1}`}
                                value={p[k]}
                                step="0.01"
                                onChange={(v) =>
                                  setItem("functions", i, k, v)
                                }
                              />
                            </label>
                          ))}

                          <span
                            className={`function-check ${
                              check.nonNegative &&
                              check.nonDecreasing
                                ? "ok"
                                : "warn"
                            }`}
                            title="Проверка функции"
                          >
                            {check.nonNegative && check.nonDecreasing
                              ? "✓"
                              : "!"}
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
          </section>

          {warnings.length > 0 && (
            <div className="warnings">
              <b>Предупреждения:</b>
              {warnings.map((w, i) => (
                <p key={i}>{w}</p>
              ))}
            </div>
          )}

          <div className="bottom-controls">
            <button onClick={randomize}>
              Заполнить случайными значениями
            </button>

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
                    <th key={name}>{name}</th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {DEPENDENCY_TABLE.map((row, i) => (
                  <tr key={i}>
                    <th>x{i + 1}</th>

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
            <h3>График изменения показателей во времени (0–1)</h3>
            <LineChart rows={rows} />

            <div className="legend-grid">
              {MODEL.indicators.map((v, i) => (
                <span key={v.id}>
                  <i
                    style={{
                      background: COLORS[i % COLORS.length],
                    }}
                  />
                  x{v.id} — {v.name}
                </span>
              ))}
            </div>
          </section>

          <section className="result-panel">
            <h3>Лепестковые диаграммы</h3>

            <div className="radar-grid">
              {radarRows.map((row, i) => (
                <RadarChart
                  key={i}
                  row={row}
                  initialRow={rows[0]}
                />
              ))}
            </div>
          </section>

          <section className="result-panel summary-panel">
            <div className="summary-main">
              <span>
                Итоговая практичность P при t ={" "}
                {fmt(rows.at(-1).t)}
              </span>
              <b>{fmt(rows.at(-1).P)}</b>
            </div>

            <p>P = (x₁ + x₂ + … + x₂₇) / 27</p>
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

            <div className="equation-formula">
              dxᵢ/dt = f₍₃ᵢ₋₂₎(xᵢ) · [αᵢ·f₍₃ᵢ₋₁₎(Sᵢ⁺) −
              βᵢ·f₍₃ᵢ₎(Sᵢ⁻)·Mᵢ]
            </div>

            <div className="equation-formula">
              Mᵢ = 1 + 0,5 · Σ zᵣ для связанных возмущений
            </div>

            <p>
              Вспомогательные функции: fₖ(u) = aₖu³ + bₖu² + cₖu.
              Интегрирование — методом Рунге — Кутты 4-го порядка;
              значения xᵢ ограничиваются диапазоном [0; 1].
            </p>
          </section>

          <div className="equation-list">
            {equations.map((item) => (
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
                  <div className="equation-expression">
                    {item.equationText}
                  </div>
                </div>

                <div className="equation-section">
                  <b>2. Агрегированные влияния</b>

                  <div className="equation-values">
                    <span>
                      S{item.id}⁺ = {item.sPositiveText} ={" "}
                      <b>{fmt(item.sPositive)}</b>
                    </span>

                    <span>
                      S{item.id}⁻ = {item.sNegativeText} ={" "}
                      <b>{fmt(item.sNegative)}</b>
                    </span>

                    <span>
                      α{item.id} = <b>{fmt(item.alpha)}</b>
                    </span>

                    <span>
                      β{item.id} = <b>{fmt(item.beta)}</b>
                    </span>
                  </div>
                </div>

                <div className="equation-section">
                  <b>3. Подстановка коэффициентов функций</b>

                  {item.functionIds.map((id, i) => {
                    const p = state.functions[id - 1];

                    return (
                      <div
                        className="function-substitution"
                        key={id}
                      >
                        <span>f{id}(u)</span>

                        <code>
                          {p.a}u³ + {p.b}u² + {p.c}u
                        </code>

                        <span>
                          = {fmt(item.functionValues[i])}
                        </span>

                        <div className="equation-small">
                          Аргумент: {item.functionTexts[i]}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="equation-section">
                  <b>4. Влияние внешних возмущений</b>

                  <div className="equation-expression">
                    M{item.id}(0) = 1 +{" "}
                    {item.multiplierText || "0"} ={" "}
                    {fmt(item.externalMultiplier)}
                  </div>

                  {item.multipliers.map((m) => (
                    <span
                      className="equation-inline"
                      key={m.z}
                    >
                      z{m.z}(0) = {fmt(m.value)}; λ = 0,5
                    </span>
                  ))}
                </div>

                <div className="equation-section">
                  <b>5. Полная подстановка</b>
                  <div className="equation-expression">
                    dx{item.id}/dt = {item.substitutedText}
                  </div>
                </div>

                <div className="equation-calculation">
                  <div>
                    B{item.id} ={" "}
                    <b>{fmt(item.positivePart)}</b>
                  </div>

                  <div>
                    D{item.id} ={" "}
                    <b>{fmt(item.negativePart)}</b>
                  </div>

                  <div>
                    dx{item.id}/dt ={" "}
                    <b>{fmt(item.derivative)}</b>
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
