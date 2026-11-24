import { MODEL, MATRIX_A } from "./modelData.js";

// x_i* — нормирующий множитель. Для нормированной модели x_i* = 1.
const X_STAR = 1;

// Условное демонстрационное значение начальных условий (раздел 6).
export const DEMO_X0 = 0.6;

export const DEFAULT_STATE = {
  // Способ задания начальных условий x_i(0):
  //   "normalized" — из измеренных величин Q_i через нормировку;
  //   "manual"     — напрямую значениями x_i(0).
  x0Mode: "normalized",

  // Условные демонстрационные значения (данных нет).
  x0: Array(27).fill(DEMO_X0),

  // Q_i — измеренные значения, Q_i,min / Q_i,max — границы шкалы (раздел 1.2).
  q: Array(27).fill(60),
  min: Array(27).fill(0),
  max: Array(27).fill(100),
  // Обратная нормировка: x_i = 1 − clip((Q_i − Q_min)/(Q_max − Q_min), 0, 1).
  reverse: Array(27).fill(false),

  // Коэффициенты интенсивности влияния α_i и β_i (раздел 4.2).
  alpha: Array(27).fill(1),
  beta: Array(27).fill(1),

  // λ_ir — сила внешних возмущений (27 × 5).
  lambda: Array.from({ length: 27 }, () => Array(5).fill(0.5)),

  // Веса w_i для взвешенной итоговой оценки (раздел 5).
  weights: Array(27).fill(1 / 27),
  pMode: "equal",

  // Коэффициенты 81 кубической функции (раздел 4.2).
  functions: Array.from({ length: 81 }, () => ({
    a: 0.15,
    b: -0.1,
    c: 0.8,
    d: 0.05,
  })),

  // Внешние возмущения (разделы 2.1–2.2).
  // Пороговые значения z₃ и z₄ задаёт пользователь, по умолчанию не заданы.
  z: [
    { shape: "sine", m: 20, b: 0, g: 10, omega: 1, phi: 0, delta: 20, t0: 0.5, low: null, crit: null, series: "0:20; 0.5:35; 1:25" },
    { shape: "sine", m: 15, b: 0, g: 8, omega: 1, phi: 0, delta: 15, t0: 0.5, low: null, crit: null, series: "0:15; 0.5:30; 1:20" },
    { shape: "sine", m: 60, b: 0, g: 20, omega: 1, phi: 0, delta: 40, t0: 0.5, low: null, crit: null, series: "0:60; 0.5:120; 1:90" },
    { shape: "sine", m: 8, b: 0, g: 2, omega: 1, phi: 0, delta: 4, t0: 0.5, low: null, crit: null, series: "0:8; 0.5:12; 1:10" },
    { shape: "sine", m: 20, b: 0, g: 10, omega: 1, phi: 0, delta: 20, t0: 0.5, low: null, crit: null, series: "0:20; 0.5:40; 1:30" },
  ],

  // Фактические данные для проверки адекватности (раздел 7): «t:значение».
  observed: "",
  observedTarget: "P",
  sensDelta: 0.1,

  duration: 1,
  step: 0.02,
};

const clamp = (value) =>
  Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));

const safe = (value) =>
  Number.isFinite(Number(value)) ? Number(value) : 0;

const isSet = (value) =>
  value !== null &&
  value !== undefined &&
  value !== "" &&
  Number.isFinite(Number(value));

const fmt = (value) => safe(value).toFixed(5);

// f_k(u) = a_k·u³ + b_k·u² + c_k·u + d_k
export const poly = (params, u) =>
  safe(params.a) * u ** 3 +
  safe(params.b) * u ** 2 +
  safe(params.c) * u +
  safe(params.d);

const polyDerivative = (params, u) =>
  3 * safe(params.a) * u ** 2 + 2 * safe(params.b) * u + safe(params.c);

// Проверка условий калибровки: неотрицательность и неубывание на [0;1].
export function checkFunction(params) {
  let nonNegative = true;
  let nonDecreasing = true;

  for (let k = 0; k <= 20; k += 1) {
    const u = k / 20;

    if (poly(params, u) < -1e-9) nonNegative = false;
    if (polyDerivative(params, u) < -1e-9) nonDecreasing = false;
  }

  return { nonNegative, nonDecreasing };
}

const polynomialText = (params, u) =>
  `${fmt(params.a)}·${fmt(u)}³ + ${fmt(params.b)}·${fmt(u)}² + ` +
  `${fmt(params.c)}·${fmt(u)} + ${fmt(params.d)}`;

// Среднее по множеству источников: S_i = (1/|P_i|)·Σ_{j∈P_i} x_j.
// ids — 1-based номера x_j (как в таблице 3 документа);
// x — 0-based массив состояний.
const meanOf = (x, ids) =>
  ids.length
    ? ids.reduce((sum, jDoc) => sum + x[jDoc - 1], 0) / ids.length
    : 0;

// Варианты задания изменения внешних возмущений (раздел 2.2)
export const SCENARIOS = {
  sine: {
    label: "линейный тренд с колебаниями",
    text: "m + b·t + g·sin(ωt + φ)",
  },
  step: {
    label: "внезапный скачок",
    text: "m + b·t + Δ·H(t − t₀)",
  },
  series: {
    label: "временной ряд",
    text: "линейная интерполяция измерений",
  },
};

function parseSeries(text) {
  return String(text ?? "")
    .split(/[;,\n]+/)
    .map((chunk) => chunk.split(":"))
    .map(([t, q]) => [Number(t), Number(q)])
    .filter(([t, q]) => Number.isFinite(t) && Number.isFinite(q))
    .sort((left, right) => left[0] - right[0]);
}

// Линейная интерполяция временного ряда; используется и на промежуточных
// стадиях RK4 (t + h/2, t + h).
function interpolate(points, t) {
  if (!points.length) return NaN;
  if (t <= points[0][0]) return points[0][1];

  const last = points[points.length - 1];
  if (t >= last[0]) return last[1];

  for (let i = 1; i < points.length; i += 1) {
    const [t1, q1] = points[i];
    const [t0, q0] = points[i - 1];

    if (t <= t1) {
      const span = t1 - t0;
      return span > 1e-12 ? q0 + ((q1 - q0) * (t - t0)) / span : q1;
    }
  }

  return last[1];
}

// Исходная величина q_j(t)
export function qValue(t, item) {
  const m = safe(item.m);
  const b = safe(item.b);

  if (item.shape === "step") {
    const h = t >= safe(item.t0) ? 1 : 0;
    return m + b * t + safe(item.delta) * h;
  }

  if (item.shape === "series") {
    const value = interpolate(parseSeries(item.series), t);
    return Number.isFinite(value) ? value : m;
  }

  return m + b * t + safe(item.g) * Math.sin(safe(item.omega) * t + safe(item.phi));
}

// Нормирование возмущений:
//   z = clip(q/100, 0, 1)                        — для долей, %
//   z = clip((q − low)/(crit − low), 0, 1)       — для пороговых величин
export function zValue(t, item, meta) {
  const q = qValue(t, item);

  if (meta.kind === "threshold") {
    // Пороговые значения задаёт пользователь; пока они не заданы,
    // неблагоприятное воздействие не определено и z = 0.
    if (!isSet(item.low) || !isSet(item.crit)) return 0;

    const low = safe(item.low);
    const span = safe(item.crit) - low;

    if (span <= 1e-9) return 0;

    return clamp((q - low) / span);
  }

  return clamp(q / 100);
}

function zAt(t, state) {
  return MODEL.disturbances.map((meta, i) =>
    zValue(t, state.z[i] ?? {}, meta)
  );
}

// Прямая / обратная нормировка показателей (раздел 1.2).
// i — 0-based индекс; соответствует x_{i+1} в документе.
export function normalizeIndicators(state) {
  return state.q.map((value, i) => {
    const low = safe(state.min[i]);
    const span = safe(state.max[i]) - low;
    const base = span > 1e-9 ? (safe(value) - low) / span : 0;

    return state.reverse[i] ? 1 - clamp(base) : clamp(base);
  });
}

// Начальные условия x_i(0) (раздел 6)
export function initialX(state) {
  if (state.x0Mode === "manual") {
    return state.x0.map((value) => clamp(safe(value)));
  }

  return normalizeIndicators(state);
}

// Правая часть системы:
// dx_i/dt = (1/x_i*)·f_{3i−2}(x_i)·[B_i − D_i]
// B_i = α_i·f_{3i−1}(S_i⁺)
// D_i = β_i·f_{3i}(S_i⁻)·M_i
// M_i = 1 + Σ_r λ_ir·z_r
//
// i0 — 0-based индекс (0..26); iDoc = i0 + 1 — номер x_i в документе (1..27).
function deriv(t, x, state, zOverride) {
  const z = zOverride ?? zAt(t, state);

  return MODEL.equations.map((equation, i0) => {
    const iDoc = i0 + 1;

    // f_{3i-2}, f_{3i-1}, f_{3i} в 1-based нумерации документа
    const fSelfId     = 3 * iDoc - 2; // = 3*i0 + 1
    const fPositiveId = 3 * iDoc - 1; // = 3*i0 + 2
    const fNegativeId = 3 * iDoc;     // = 3*i0 + 3

    const fSelf     = state.functions[fSelfId - 1];
    const fPositive = state.functions[fPositiveId - 1];
    const fNegative = state.functions[fNegativeId - 1];

    const sPositive = meanOf(x, equation.positive);
    const sNegative = meanOf(x, equation.negative);

    // M_i = 1 + Σ_{r∈R_i} λ_{i,r}·z_r ; item.z — 1-based номер z_r
    const multiplier = equation.disturbances.reduce(
      (sum, item) =>
        sum + safe(state.lambda[i0][item.z - 1]) * z[item.z - 1],
      1
    );

    const positive = safe(state.alpha[i0]) * poly(fPositive, sPositive);
    const negative =
      safe(state.beta[i0]) * poly(fNegative, sNegative) * multiplier;

    return (1 / X_STAR) * poly(fSelf, x[i0]) * (positive - negative);
  });
}

// Подробное описание уравнений для вкладки «Уравнения модели»
function buildEquationDetails(state, startX) {
  const z = zAt(0, state);

  return MODEL.equations.map((equation, i0) => {
    const iDoc = i0 + 1;
    const indicator = MODEL.indicators[i0];

    // f_{3i-2}, f_{3i-1}, f_{3i} в 1-based нумерации документа
    const functionIds = [3 * iDoc - 2, 3 * iDoc - 1, 3 * iDoc];
    const [fSelf, fPositive, fNegative] = functionIds.map(
      (id) => state.functions[id - 1]
    );

    const currentX = startX[i0];
    const sPositive = meanOf(startX, equation.positive);
    const sNegative = meanOf(startX, equation.negative);

    const alpha = safe(state.alpha[i0]);
    const beta = safe(state.beta[i0]);

    const multipliers = equation.disturbances.map((item) => {
      // item.z — 1-based номер z_r; λ_{i,r} — state.lambda[i0][r-1]
      const lambda = safe(state.lambda[i0][item.z - 1]);
      const value = z[item.z - 1];

      return { z: item.z, lambda, value, product: lambda * value };
    });

    const externalMultiplier =
      1 + multipliers.reduce((sum, item) => sum + item.product, 0);

    const functionValues = [
      poly(fSelf, currentX),
      poly(fPositive, sPositive),
      poly(fNegative, sNegative),
    ];

    const functionTexts = [
      polynomialText(fSelf, currentX),
      polynomialText(fPositive, sPositive),
      polynomialText(fNegative, sNegative),
    ];

    const positive = alpha * functionValues[1];
    const negative = beta * functionValues[2] * externalMultiplier;

    const derivative =
      (1 / X_STAR) * functionValues[0] * (positive - negative);

    const sPositiveText = equation.positive.length
      ? `(1/${equation.positive.length})·(${equation.positive
          .map((id) => `x${id}`)
          .join(" + ")})`
      : "0";

    const sNegativeText = equation.negative.length
      ? `(1/${equation.negative.length})·(${equation.negative
          .map((id) => `x${id}`)
          .join(" + ")})`
      : "0";

    const multiplierText = multipliers.length
      ? multipliers
          .map((item) => `λ${iDoc},${item.z}·z${item.z}`)
          .join(" + ")
      : "";

    return {
      id: iDoc,
      name: indicator?.name ?? `Показатель x${iDoc}`,

      positive: equation.positive,
      negative: equation.negative,

      currentX,
      alpha,
      beta,

      sPositive,
      sNegative,
      sPositiveText,
      sNegativeText,

      functionIds,
      functionTexts,
      functionValues,

      multipliers,
      multiplierText,
      externalMultiplier,

      positivePart: positive,
      negativePart: negative,
      derivative,

      equationText:
        `dx${iDoc}/dt = (1/x${iDoc}*) · f${functionIds[0]}(x${iDoc}) · ` +
        `[α${iDoc}·f${functionIds[1]}(S${iDoc}⁺) − ` +
        `β${iDoc}·f${functionIds[2]}(S${iDoc}⁻)·M${iDoc}]`,

      substitutedText:
        `(1/${fmt(X_STAR)}) × (${fmt(functionValues[0])}) × ` +
        `[${fmt(alpha)} × (${fmt(functionValues[1])}) − ` +
        `${fmt(beta)} × (${fmt(functionValues[2])}) × (${fmt(externalMultiplier)})]`,
    };
  });
}

const add = (x, k, scale) =>
  x.map((value, i) => value + scale * k[i]);

// Итоговая оценка: равновесная (1/27)·Σx_i и взвешенная Σw_i·x_i (раздел 5)
export function practicability(x, weights) {
  const equal = x.reduce((sum, value) => sum + value, 0) / x.length;

  const total = weights.reduce((sum, value) => sum + Math.max(0, safe(value)), 0);
  const weighted =
    total > 1e-12
      ? x.reduce(
          (sum, value, i) => sum + value * (Math.max(0, safe(weights[i])) / total),
          0
        )
      : equal;

  return { equal, weighted };
}

export function calculate(state) {
  const duration = Math.max(0.02, Number(state.duration));

  const steps = Math.ceil(
    duration / Math.max(0.001, Math.min(0.1, Number(state.step)))
  );

  const h = duration / steps;

  let x = initialX(state);

  const equationDetails = buildEquationDetails(state, x);

  let P = practicability(x, state.weights);

  const rows = [
    {
      t: 0,
      x: [...x],
      P: P.equal,
      Pw: P.weighted,
    },
  ];

  // Интегрирование методом Рунге — Кутты 4-го порядка (раздел 6).
  // Возмущения z(t) вычисляются в моменты t, t + h/2 и t + h, для временных
  // рядов выполняется интерполяция в эти моменты.
  for (let n = 0; n < steps; n += 1) {
    const t = n * h;

    const k1 = deriv(t, x, state);
    const k2 = deriv(t + h / 2, add(x, k1, h / 2), state);
    const k3 = deriv(t + h / 2, add(x, k2, h / 2), state);
    const k4 = deriv(t + h, add(x, k3, h), state);

    // После каждого полного шага значения ограничиваются отрезком [0; 1].
    x = x.map((value, i) =>
      clamp(
        value + (h * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i])) / 6
      )
    );

    if (
      (n + 1) % Math.max(1, Math.floor(steps / 100)) === 0 ||
      n === steps - 1
    ) {
      P = practicability(x, state.weights);

      rows.push({
        t: (n + 1) * h,
        x: [...x],
        P: P.equal,
        Pw: P.weighted,
      });
    }
  }

  return {
    rows,
    equations: equationDetails,
  };
}

// Проверка исходных данных перед расчётом
export function validateState(state) {
  const warnings = [];

  MODEL.disturbances.forEach((meta, i) => {
    const item = state.z[i] ?? {};

    if (meta.kind === "threshold") {
      if (!isSet(item.low) || !isSet(item.crit)) {
        warnings.push(
          `z${i + 1}: не заданы пороговые значения ${meta.lowLabel} и ${meta.critLabel} — ` +
            "возмущение принимается равным 0"
        );
      } else if (safe(item.crit) <= safe(item.low)) {
        warnings.push(
          `z${i + 1}: требуется ${meta.critLabel} > ${meta.lowLabel}`
        );
      }
    }

    if (item.shape === "series" && parseSeries(item.series).length < 2) {
      warnings.push(`z${i + 1}: временной ряд содержит меньше двух точек`);
    }
  });

  const invalid = state.functions.filter((params) => {
    const check = checkFunction(params);
    return !check.nonNegative || !check.nonDecreasing;
  }).length;

  if (invalid) {
    warnings.push(
      `Нарушены условия калибровки у ${invalid} из 81 функций: ` +
        "требуется f ≥ 0 и f′ ≥ 0 на [0; 1]"
    );
  }

  if (state.x0Mode === "manual" && state.x0.some((value) => !isSet(value))) {
    warnings.push("Не все начальные значения xᵢ(0) заданы");
  }

  const sum = state.weights.reduce(
    (total, value) => total + Math.max(0, safe(value)),
    0
  );

  if (Math.abs(sum - 1) > 1e-6) {
    warnings.push(
      `Сумма весов wᵢ = ${sum.toFixed(4)} ≠ 1 — при расчёте веса нормируются`
    );
  }

  return warnings;
}

// Фактические данные: «t:значение; t:значение»
export function parseObservations(text) {
  return parseSeries(text);
}

// Значение модельного ряда в произвольный момент t (линейная интерполяция)
function modelValueAt(rows, t, target) {
  const index = target === "P" ? -1 : Number(String(target).replace("x", "")) - 1;
  const valueOf = (row) => (index < 0 ? row.P : row.x[index]);

  if (t <= rows[0].t) return valueOf(rows[0]);

  const last = rows[rows.length - 1];
  if (t >= last.t) return valueOf(last);

  for (let i = 1; i < rows.length; i += 1) {
    if (rows[i].t >= t) {
      const t0 = rows[i - 1].t;
      const t1 = rows[i].t;
      const v0 = valueOf(rows[i - 1]);
      const v1 = valueOf(rows[i]);

      return t1 > t0 ? v0 + ((v1 - v0) * (t - t0)) / (t1 - t0) : v1;
    }
  }

  return valueOf(last);
}

// MAE и RMSE относительно фактических данных (раздел 7)
export function evaluateFit(rows, text, target = "P") {
  const observations = parseObservations(text);

  if (!observations.length) {
    return { count: 0, mae: null, rmse: null, maxError: null, points: [] };
  }

  const points = observations.map(([t, observed]) => {
    const model = modelValueAt(rows, t, target);
    const error = model - observed;

    return {
      t,
      observed,
      model,
      error,
      absError: Math.abs(error),
    };
  });

  const mae =
    points.reduce((sum, point) => sum + point.absError, 0) / points.length;
  const rmse = Math.sqrt(
    points.reduce((sum, point) => sum + point.error * point.error, 0) /
      points.length
  );

  return {
    count: points.length,
    mae,
    rmse,
    maxError: Math.max(...points.map((point) => point.absError)),
    points,
  };
}

const cloneState = (state) =>
  typeof structuredClone === "function"
    ? structuredClone(state)
    : JSON.parse(JSON.stringify(state));

const finalP = (state) => {
  const { rows } = calculate(state);
  return rows[rows.length - 1].P;
};

// Анализ чувствительности итоговой оценки P к параметрам модели (раздел 7)
export function sensitivity(state, delta = 0.1) {
  const step = Math.abs(safe(delta)) || 0.1;
  const base = finalP(state);
  const entries = [];

  const measure = (label, group, apply) => {
    const changed = apply(step);
    const effect = changed - base;

    entries.push({ label, group, effect, relative: effect / step });
  };

  const withState = (mutate) => {
    const copy = cloneState(state);
    mutate(copy);
    return finalP(copy);
  };

  for (let i = 0; i < 27; i += 1) {
    measure(`α${i + 1}`, "α", (d) =>
      withState((s) => {
        s.alpha[i] = Math.max(0, safe(s.alpha[i]) + d);
      })
    );
  }

  for (let i = 0; i < 27; i += 1) {
    measure(`β${i + 1}`, "β", (d) =>
      withState((s) => {
        s.beta[i] = Math.max(0, safe(s.beta[i]) + d);
      })
    );
  }

  MODEL.equations.forEach((equation, i0) => {
    const iDoc = i0 + 1;
    equation.disturbances.forEach((item) => {
      measure(`λ${iDoc},${item.z}`, "λ", (d) =>
        withState((s) => {
          s.lambda[i0][item.z - 1] = Math.max(0, safe(s.lambda[i0][item.z - 1]) + d);
        })
      );
    });
  });

  state.functions.forEach((params, k) => {
    ["a", "b", "c", "d"].forEach((field) => {
      measure(`${field}${k + 1}`, "f", (d) =>
        withState((s) => {
          s.functions[k][field] = safe(s.functions[k][field]) + d;
        })
      );
    });
  });

  MODEL.disturbances.forEach((meta, i) => {
    measure(`z${i + 1}`, "внешние", (d) =>
      withState((s) => {
        const item = s.z[i];
        item.m = safe(item.m) * (1 + d);
        item.g = safe(item.g) * (1 + d);
        item.delta = safe(item.delta) * (1 + d);
      })
    );
  });

  const groups = {};
  entries.forEach((entry) => {
    const group = groups[entry.group] ?? { group: entry.group, count: 0, total: 0, max: 0 };
    group.count += 1;
    group.total += Math.abs(entry.effect);
    group.max = Math.max(group.max, Math.abs(entry.effect));
    groups[entry.group] = group;
  });

  return {
    base,
    delta: step,
    entries: entries.sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect)),
    groups: Object.values(groups).sort((a, b) => b.total - a.total),
  };
}

// Проверка знаков причинно-следственных связей (раздел 7).
// Численно проверяется знак ∂(dx_i/dt)/∂x_j и ∂(dx_i/dt)/∂z_r
// в начальной точке и сравнивается со знаковой матрицей A.
export function signCheck(state) {
  const x = initialX(state);
  const z = zAt(0, state);
  const base = deriv(0, x, state, z);
  const eps = 1e-5;
  const issues = [];
  let internal = 0;
  let external = 0;

  for (let i0 = 0; i0 < 27; i0 += 1) {
    for (let j0 = 0; j0 < 27; j0 += 1) {
      if (i0 === j0) continue;

      const declared = MATRIX_A[i0][j0];
      const probe = [...x];
      probe[j0] = clamp(x[j0] + eps);
      const slope = (deriv(0, probe, state, z)[i0] - base[i0]) / eps;
      const actual = Math.abs(slope) < 1e-6 ? 0 : Math.sign(slope);

      if (declared !== 0) internal += 1;

      if (declared !== 0 && actual !== 0 && actual !== declared) {
        issues.push({
          target: i0 + 1,
          source: `x${j0 + 1}`,
          declared,
          actual,
          slope,
        });
      }

      if (declared === 0 && actual !== 0) {
        issues.push({
          target: i0 + 1,
          source: `x${j0 + 1}`,
          declared: 0,
          actual,
          slope,
          extra: true,
        });
      }
    }

    for (let r0 = 0; r0 < 5; r0 += 1) {
      const declared = MATRIX_A[i0][27 + r0];
      const probe = [...z];
      probe[r0] = clamp(z[r0] + eps);
      const slope = (deriv(0, x, state, probe)[i0] - base[i0]) / eps;
      const actual = Math.abs(slope) < 1e-6 ? 0 : Math.sign(slope);

      if (declared !== 0) external += 1;

      if (declared !== 0 && actual !== 0 && actual !== declared) {
        issues.push({
          target: i0 + 1,
          source: `z${r0 + 1}`,
          declared,
          actual,
          slope,
        });
      }

      if (declared === 0 && actual !== 0) {
        issues.push({
          target: i0 + 1,
          source: `z${r0 + 1}`,
          declared: 0,
          actual,
          slope,
          extra: true,
        });
      }
    }
  }

  return {
    ok: issues.length === 0,
    internal,
    external,
    issues,
  };
}