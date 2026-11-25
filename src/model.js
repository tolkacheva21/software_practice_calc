import { MODEL } from "./modelData.js";

export const DEMO_X0 = 0.6;

const clamp = (v) =>
  Math.min(
    1,
    Math.max(
      0,
      Number.isFinite(Number(v)) ? Number(v) : 0
    )
  );

const safe = (v) =>
  Number.isFinite(Number(v)) ? Number(v) : 0;

const fmt = (v) => safe(v).toFixed(5);

// Коэффициент влияния возмущений.
// Он остаётся внутренним параметром модели, а не полем интерфейса.
const FIXED_LAMBDA = 0.5;

export const DEFAULT_STATE = {
  x0: Array(27).fill(DEMO_X0),

  alpha: Array(27).fill(1),

  beta: Array(27).fill(1),

  functions: Array.from(
    { length: 81 },
    () => ({
      a: 0.15,
      b: -0.1,
      c: 0.8,
    })
  ),

  z: [
    {
      shape: "sine",
      m: 20,
      b: 0,
      g: 10,
      omega: 1,
      phi: 0,
      delta: 20,
      t0: 0.5,
      low: null,
      crit: null,
      series: "0:20; 0.5:35; 1:25",
    },
    {
      shape: "sine",
      m: 15,
      b: 0,
      g: 8,
      omega: 1,
      phi: 0,
      delta: 15,
      t0: 0.5,
      low: null,
      crit: null,
      series: "0:15; 0.5:30; 1:20",
    },
    {
      shape: "sine",
      m: 60,
      b: 0,
      g: 20,
      omega: 1,
      phi: 0,
      delta: 40,
      t0: 0.5,
      low: 20,
      crit: 120,
      series: "0:60; 0.5:120; 1:90",
    },
    {
      shape: "sine",
      m: 8,
      b: 0,
      g: 2,
      omega: 1,
      phi: 0,
      delta: 4,
      t0: 0.5,
      low: 2,
      crit: 17,
      series: "0:8; 0.5:12; 1:10",
    },
    {
      shape: "sine",
      m: 20,
      b: 0,
      g: 10,
      omega: 1,
      phi: 0,
      delta: 20,
      t0: 0.5,
      low: null,
      crit: null,
      series: "0:20; 0.5:40; 1:30",
    },
  ],

  duration: 1,
  step: 0.01,
};

export const SCENARIOS = {
  sine: {
    label: "Тренд с колебаниями",
    text: "m + b·t + g·sin(ωt + φ)",
  },

  step: {
    label: "Внезапный скачок",
    text: "m + b·t + Δ·H(t − t₀)",
  },

  series: {
    label: "Временной ряд",
    text: "линейная интерполяция измерений",
  },
};

// Кубическая функция без свободного члена d.
export const poly = (p, u) =>
  safe(p.a) * u ** 3 +
  safe(p.b) * u ** 2 +
  safe(p.c) * u;

const derivativePoly = (p, u) =>
  3 * safe(p.a) * u ** 2 +
  2 * safe(p.b) * u +
  safe(p.c);

export function checkFunction(p) {
  let nonNegative = true;
  let nonDecreasing = true;

  for (let k = 0; k <= 40; k += 1) {
    const u = k / 40;

    if (poly(p, u) < -1e-9) {
      nonNegative = false;
    }

    if (derivativePoly(p, u) < -1e-9) {
      nonDecreasing = false;
    }
  }

  return {
    nonNegative,
    nonDecreasing,
  };
}

const polynomialText = (p, u) =>
  `${fmt(p.a)}·${fmt(u)}³ + ` +
  `${fmt(p.b)}·${fmt(u)}² + ` +
  `${fmt(p.c)}·${fmt(u)}`;

const meanOf = (x, ids) =>
  ids.length
    ? ids.reduce(
        (sum, id) => sum + x[id - 1],
        0
      ) / ids.length
    : 0;

const parseSeries = (value) =>
  String(value ?? "")
    .split(/[;,\n]+/)
    .map((s) => s.split(":"))
    .map(([t, v]) => [Number(t), Number(v)])
    .filter(
      ([t, v]) =>
        Number.isFinite(t) &&
        Number.isFinite(v)
    )
    .sort((a, b) => a[0] - b[0]);

function interpolate(points, t) {
  if (!points.length) return NaN;

  if (t <= points[0][0]) {
    return points[0][1];
  }

  if (t >= points.at(-1)[0]) {
    return points.at(-1)[1];
  }

  for (let i = 1; i < points.length; i += 1) {
    if (t <= points[i][0]) {
      const [t1, v1] = points[i];
      const [t0, v0] = points[i - 1];

      return t1 === t0
        ? v1
        : v0 +
            ((v1 - v0) * (t - t0)) /
              (t1 - t0);
    }
  }

  return points.at(-1)[1];
}

// Исходное значение возмущения q(t).
export function qValue(t, item) {
  const m = safe(item.m);
  const b = safe(item.b);

  if (item.shape === "step") {
    return (
      m +
      b * t +
      (t >= safe(item.t0) ? safe(item.delta) : 0)
    );
  }

  if (item.shape === "series") {
    const v = interpolate(
      parseSeries(item.series),
      t
    );

    return Number.isFinite(v) ? v : m;
  }

  return (
    m +
    b * t +
    safe(item.g) *
      Math.sin(
        safe(item.omega) * t +
          safe(item.phi)
      )
  );
}

// Нормированное значение возмущения z(t).
export function zValue(t, item, meta) {
  const q = qValue(t, item);

  if (meta.kind === "threshold") {
    if (
      item.low === null ||
      item.crit === null ||
      item.low === "" ||
      item.crit === ""
    ) {
      return 0;
    }

    const span =
      safe(item.crit) - safe(item.low);

    return span > 1e-9
      ? clamp(
          (q - safe(item.low)) / span
        )
      : 0;
  }

  return clamp(q / 100);
}

const zAt = (t, state) =>
  MODEL.disturbances.map((meta, i) =>
    zValue(t, state.z[i] ?? {}, meta)
  );

// Начальные условия x_i(0) задаются напрямую.
export function initialX(state) {
  return Array.from(
    { length: 27 },
    (_, i) =>
      clamp(state.x0?.[i] ?? DEMO_X0)
  );
}

// Правая часть системы дифференциальных уравнений.
function deriv(t, x, state, zOverride) {
  const z = zOverride ?? zAt(t, state);

  return MODEL.equations.map((eq, i) => {
    const f0 = state.functions[3 * i];
    const fPlus = state.functions[3 * i + 1];
    const fMinus = state.functions[3 * i + 2];

    const sPlus = meanOf(x, eq.positive);
    const sMinus = meanOf(x, eq.negative);

    const multiplier =
      1 +
      eq.disturbances.reduce(
        (sum, item) =>
          sum +
          FIXED_LAMBDA * z[item.z - 1],
        0
      );

    return (
      poly(f0, x[i]) *
      (
        safe(state.alpha[i]) *
          poly(fPlus, sPlus) -
        safe(state.beta[i]) *
          poly(fMinus, sMinus) *
          multiplier
      )
    );
  });
}

// Формирование подробностей для вкладки уравнений.
function buildEquationDetails(state, x) {
  const z = zAt(0, state);

  return MODEL.equations.map((eq, i) => {
    const id = i + 1;

    const ids = [
      3 * id - 2,
      3 * id - 1,
      3 * id,
    ];

    const funcs = ids.map(
      (n) => state.functions[n - 1]
    );

    const sPositive = meanOf(
      x,
      eq.positive
    );

    const sNegative = meanOf(
      x,
      eq.negative
    );

    const alpha = safe(state.alpha[i]);
    const beta = safe(state.beta[i]);

    const multipliers = eq.disturbances.map(
      (item) => ({
        z: item.z,
        lambda: FIXED_LAMBDA,
        value: z[item.z - 1],
        product:
          FIXED_LAMBDA * z[item.z - 1],
      })
    );

    const externalMultiplier =
      1 +
      multipliers.reduce(
        (sum, item) => sum + item.product,
        0
      );

    const functionValues = [
      poly(funcs[0], x[i]),
      poly(funcs[1], sPositive),
      poly(funcs[2], sNegative),
    ];

    const functionTexts = [
      polynomialText(funcs[0], x[i]),
      polynomialText(funcs[1], sPositive),
      polynomialText(funcs[2], sNegative),
    ];

    const positivePart =
      alpha * functionValues[1];

    const negativePart =
      beta *
      functionValues[2] *
      externalMultiplier;

    const value =
      functionValues[0] *
      (positivePart - negativePart);

    const listText = (idsList) =>
      idsList.length
        ? `(1/${idsList.length})·(${idsList
            .map((n) => `x${n}`)
            .join(" + ")})`
        : "0";

    const multiplierText = multipliers
      .map((m) => `0.5·z${m.z}`)
      .join(" + ");

    return {
      id,

      name:
        MODEL.indicators[i]?.name ??
        `Показатель x${id}`,

      sPositive,
      sNegative,

      sPositiveText: listText(eq.positive),
      sNegativeText: listText(eq.negative),

      alpha,
      beta,

      functionIds: ids,
      functionTexts,
      functionValues,

      multipliers,
      multiplierText,
      externalMultiplier,

      positivePart,
      negativePart,
      derivative: value,

      equationText:
        `dx${id}/dt = f${ids[0]}(x${id}) · ` +
        `[α${id}·f${ids[1]}(S${id}⁺) − ` +
        `β${id}·f${ids[2]}(S${id}⁻)·M${id}]`,

      substitutedText:
        `(${fmt(functionValues[0])}) × ` +
        `[${fmt(alpha)} × ` +
        `(${fmt(functionValues[1])}) − ` +
        `${fmt(beta)} × ` +
        `(${fmt(functionValues[2])}) × ` +
        `(${fmt(externalMultiplier)})]`,
    };
  });
}

const add = (x, k, s) =>
  x.map((v, i) => v + s * k[i]);

// Итоговая оценка — среднее арифметическое 27 показателей.
export function practicability(x) {
  return (
    x.reduce((sum, v) => sum + v, 0) /
    x.length
  );
}

// Численное интегрирование методом Рунге — Кутты 4-го порядка.
export function calculate(state) {
  const duration = Math.max(
    0.02,
    safe(state.duration) || 1
  );

  const steps = Math.ceil(
    duration /
      Math.max(
        0.001,
        Math.min(
          0.1,
          safe(state.step) || 0.01
        )
      )
  );

  const h = duration / steps;

  let x = initialX(state);

  const equations = buildEquationDetails(
    state,
    x
  );

  const rows = [
    {
      t: 0,
      x: [...x],
      P: practicability(x),
    },
  ];

  for (let n = 0; n < steps; n += 1) {
    const t = n * h;

    const k1 = deriv(t, x, state);

    const k2 = deriv(
      t + h / 2,
      add(x, k1, h / 2),
      state
    );

    const k3 = deriv(
      t + h / 2,
      add(x, k2, h / 2),
      state
    );

    const k4 = deriv(
      t + h,
      add(x, k3, h),
      state
    );

    x = x.map((v, i) =>
      clamp(
        v +
          (h *
            (
              k1[i] +
              2 * k2[i] +
              2 * k3[i] +
              k4[i]
            )) /
            6
      )
    );

    if (
      (n + 1) %
        Math.max(1, Math.floor(steps / 120)) ===
        0 ||
      n === steps - 1
    ) {
      rows.push({
        t: (n + 1) * h,
        x: [...x],
        P: practicability(x),
      });
    }
  }

  return {
    rows,
    equations,
  };
}

// Проверка корректности исходных данных.
export function validateState(state) {
  const warnings = [];

  MODEL.disturbances.forEach((meta, i) => {
    const item = state.z[i] ?? {};

    if (
      meta.kind === "threshold" &&
      (
        item.low === null ||
        item.crit === null ||
        safe(item.crit) <= safe(item.low)
      )
    ) {
      warnings.push(
        `Для z${i + 1} необходимо задать пороги: ` +
        `верхний порог должен быть больше нижнего.`
      );
    }

    if (
      item.shape === "series" &&
      parseSeries(item.series).length < 2
    ) {
      warnings.push(
        `Временной ряд z${i + 1} должен содержать минимум две точки.`
      );
    }
  });

  if (
    state.functions.some((p) =>
      ![p.a, p.b, p.c].every(
        (v) => Number.isFinite(Number(v))
      )
    )
  ) {
    warnings.push(
      "Проверьте коэффициенты функций."
    );
  }

  return warnings;
}
