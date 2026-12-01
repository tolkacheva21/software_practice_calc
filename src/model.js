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

export const formatEquationValue = (v) => safe(v).toFixed(5);

// Коэффициент влияния возмущений.
// Он остаётся внутренним параметром модели, а не полем интерфейса.
const FIXED_LAMBDA = 0.5;

export const DEFAULT_STATE = {
  x0: Array(27).fill(DEMO_X0),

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
      m: 20,
      b: 0,
      g: 10,
      omega: 1,
      phi: 0,
      low: null,
      crit: null,
    },
    {
      m: 15,
      b: 0,
      g: 8,
      omega: 1,
      phi: 0,
      low: null,
      crit: null,
    },
    {
      m: 60,
      b: 0,
      g: 20,
      omega: 1,
      phi: 0,
      low: 20,
      crit: 120,
    },
    {
      m: 8,
      b: 0,
      g: 2,
      omega: 1,
      phi: 0,
      low: 2,
      crit: 17,
    },
    {
      m: 20,
      b: 0,
      g: 10,
      omega: 1,
      phi: 0,
      low: null,
      crit: null,
    },
  ],

  duration: 1,
  step: 0.01,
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

const polynomialText = (p, u) => {
  const argument = `(${formatEquationValue(u)})`;
  const signedTerm = (coefficient, power) => {
    const sign = safe(coefficient) < 0 ? "−" : "+";
    return `${sign} ${formatEquationValue(Math.abs(safe(coefficient)))}·${argument}${power}`;
  };
  return `${formatEquationValue(p.a)}·${argument}³ ${signedTerm(p.b, "²")} ${signedTerm(p.c, "")}`;
};

export const functionSources = (eq) => [
  [eq.x],
  eq.positive,
  eq.negative,
];

export function formatArgument(ids) {
  const terms = ids.map((id) => `x${id}`);
  if (terms.length < 2) return terms[0] ?? "0";
  return `(${terms.join(" + ")})/${terms.length}`;
}

function meanOf(x, ids) {
  if (ids.length === 1) return x[ids[0] - 1];
  if (ids.length === 0) return 0;
  return ids.reduce((sum, id) => sum + x[id - 1], 0) / ids.length;
}

// Исходное значение возмущения q(t).
export function qValue(t, item) {
  const m = safe(item.m);
  const b = safe(item.b);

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

function evaluateEquation(eq, x, functions, z) {
  const first = 3 * (eq.x - 1);
  const argumentsAtX = functionSources(eq).map((ids) => meanOf(x, ids));
  const functionValues = argumentsAtX.map((u, i) => poly(functions[first + i], u));
  const disturbanceSum = eq.disturbances.reduce(
    (sum, { z: id }) => sum + z[id - 1],
    0
  );
  const externalMultiplier = 1 + FIXED_LAMBDA * disturbanceSum;
  const [own, positive, negative] = functionValues;
  const derivative = own * (positive - negative * externalMultiplier);

  return { argumentsAtX, functionValues, externalMultiplier, derivative };
}

// Правая часть системы дифференциальных уравнений.
function deriv(t, x, state) {
  const z = zAt(t, state);
  return MODEL.equations.map(
    (eq) => evaluateEquation(eq, x, state.functions, z).derivative
  );
}

// Формирование подробностей для вкладки уравнений.
function buildEquationDetails(state, x) {
  const z = zAt(0, state);

  return MODEL.equations.map((eq) => {
    const id = eq.x;
    const result = evaluateEquation(eq, x, state.functions, z);
    const { argumentsAtX, functionValues, externalMultiplier } = result;
    const functions = functionSources(eq).map((sources, i) => {
      const functionId = 3 * id - 2 + i;
      return {
        id: functionId,
        argument: formatArgument(sources),
        input: argumentsAtX[i],
        substitution: polynomialText(state.functions[functionId - 1], argumentsAtX[i]),
        value: functionValues[i],
      };
    });
    const [own, positive, negative] = functions.map(
      (f) => `f${f.id}(${f.argument})`
    );
    const disturbances = eq.disturbances.map(({ z: id }) => ({
      id,
      value: z[id - 1],
    }));
    const hasDisturbances = disturbances.length > 0;
    const multiplierText = (terms) =>
      `1 + ${FIXED_LAMBDA}·${terms.length === 1 ? terms[0] : `(${terms.join(" + ")})`}`;
    const symbolicMultiplier = hasDisturbances
      ? multiplierText(disturbances.map(({ id }) => `z${id}`))
      : "";
    const numericMultiplier = hasDisturbances
      ? multiplierText(disturbances.map(({ value }) => formatEquationValue(value)))
      : "";
    const [ownValue, positiveValue, negativeValue] = functionValues.map(formatEquationValue);

    return {
      id,
      name: MODEL.indicators[id - 1].name,
      functions,
      disturbances,
      symbolicMultiplier,
      numericMultiplier,
      externalMultiplier,
      derivative: result.derivative,
      equationText:
        `dx${id}/dt = ${own} · [${positive} − ${negative}` +
        (hasDisturbances ? ` · (${symbolicMultiplier})]` : "]"),
      substitutedText:
        `(${ownValue}) × [(${positiveValue}) − (${negativeValue})` +
        (hasDisturbances ? ` × (${formatEquationValue(externalMultiplier)})]` : "]"),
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
