export const MODEL = {
  indicators: [
    { id: 1, name: "Понятность интерфейса" },
    { id: 2, name: "Логичность структуры" },
    { id: 3, name: "Понятность терминологии" },
    { id: 4, name: "Информативность обратной связи" },
    { id: 5, name: "Визуальная различимость элементов" },
    { id: 6, name: "Понятность навигации" },
    { id: 7, name: "Понятность ошибок" },
    { id: 8, name: "Эффективность взаимодействия" },
    { id: 9, name: "Простота выполнения операций" },
    { id: 10, name: "Комфортность взаимодействия" },
    { id: 11, name: "Предсказуемость поведения" },
    { id: 12, name: "Доступность функций" },
    { id: 13, name: "Адаптивность интерфейса" },
    { id: 14, name: "Восстанавливаемость после ошибочных действий" },
    { id: 15, name: "Простота первоначального освоения" },
    { id: 16, name: "Доступность обучающих материалов" },
    { id: 17, name: "Последовательность освоения функций" },
    { id: 18, name: "Закрепление навыков" },
    { id: 19, name: "Простота освоения новых функций" },
    { id: 20, name: "Самостоятельность пользователя" },
    { id: 21, name: "Эстетичность интерфейса" },
    { id: 22, name: "Визуальная согласованность" },
    { id: 23, name: "Эмоциональное восприятие" },
    { id: 24, name: "Заинтересованность пользователя" },
    { id: 25, name: "Субъективная привлекательность" },
    { id: 26, name: "Удовлетворённость взаимодействием" },
    { id: 27, name: "Желание повторного использования" },
  ],

  // Компоненты X1–X4 в данной редакции модели отсутствуют: все 27
  // характеристик — динамические переменные, промежуточных компонентов нет.

  // id — 1-based номер z_r (r = 1..5), совпадает с обозначением в документе.
  // kind: "percent"   — z = clip(q / 100, 0, 1);
  //       "threshold" — z = clip((q − low) / (crit − low), 0, 1).
  disturbances: [
    {
      id: 1,
      kind: "percent",
      name: "Доля пользователей с недостаточным уровнем подготовки, %",
    },
    {
      id: 2,
      kind: "percent",
      name: "Доля конфигураций, не соответствующих оптимальным условиям, %",
    },
    {
      id: 3,
      kind: "threshold",
      lowLabel: "L₀",
      critLabel: "Lкр",
      name: "Средняя сетевая задержка, мс",
    },
    {
      id: 4,
      kind: "threshold",
      lowLabel: "n₀",
      critLabel: "nкр",
      name: "Среднее количество операций в пользовательском сценарии, шт.",
    },
    {
      id: 5,
      kind: "percent",
      name: "Доля сценариев, затронутых изменением регламентов, %",
    },
  ],

  // P_i — positive (1-based номера x_j), N_i — negative (1-based), R_i — disturbances.
  // Для показателя x_i (i = 1..27) используются функции:
  //   f_{3i-2} — при x_i,
  //   f_{3i-1} — от среднего текущих x_j из positive,
  //   f_{3i}   — от текущего x_j из negative (по одному источнику в строке).
  // В коде x_i соответствует индексу i-1; f_k — индексу k-1.
  equations: [
    { x: 1, positive: [2, 3, 5], negative: [12], disturbances: [{ z: 1 }] },
    { x: 2, positive: [6, 17], negative: [13], disturbances: [{ z: 1 }] },
    { x: 3, positive: [1, 16], negative: [12], disturbances: [{ z: 1 }] },
    { x: 4, positive: [7, 14], negative: [10], disturbances: [] },
    { x: 5, positive: [1, 6], negative: [22], disturbances: [{ z: 2 }] },
    { x: 6, positive: [2, 5, 15], negative: [12], disturbances: [{ z: 4 }, { z: 5 }] },
    { x: 7, positive: [4, 14], negative: [12], disturbances: [] },
    { x: 8, positive: [9, 11, 12], negative: [13], disturbances: [{ z: 3 }, { z: 4 }] },
    { x: 9, positive: [6, 11], negative: [12], disturbances: [{ z: 4 }, { z: 5 }] },
    { x: 10, positive: [9, 13, 22], negative: [12], disturbances: [{ z: 3 }, { z: 4 }] },
    { x: 11, positive: [2, 17], negative: [13], disturbances: [{ z: 3 }] },
    { x: 12, positive: [8, 20], negative: [13], disturbances: [{ z: 2 }] },
    { x: 13, positive: [10, 12], negative: [11], disturbances: [{ z: 2 }] },
    { x: 14, positive: [4, 7, 11], negative: [13], disturbances: [{ z: 2 }, { z: 3 }] },
    { x: 15, positive: [1, 2, 6, 16, 17], negative: [12], disturbances: [{ z: 1 }, { z: 4 }] },
    { x: 16, positive: [3, 15, 19], negative: [12], disturbances: [{ z: 1 }] },
    { x: 17, positive: [2, 16, 18], negative: [12], disturbances: [{ z: 5 }] },
    { x: 18, positive: [15, 17, 19], negative: [13], disturbances: [{ z: 1 }] },
    { x: 19, positive: [16, 17, 18], negative: [12], disturbances: [{ z: 4 }, { z: 5 }] },
    { x: 20, positive: [7, 14, 15, 18], negative: [12], disturbances: [{ z: 1 }, { z: 5 }] },
    { x: 21, positive: [22, 23, 25], negative: [13], disturbances: [{ z: 2 }] },
    { x: 22, positive: [2, 5, 21], negative: [13], disturbances: [] },
    { x: 23, positive: [10, 21, 25], negative: [12], disturbances: [{ z: 3 }] },
    { x: 24, positive: [23, 25], negative: [12], disturbances: [{ z: 5 }] },
    { x: 25, positive: [21, 22, 23], negative: [13], disturbances: [] },
    { x: 26, positive: [8, 10, 14, 24], negative: [12], disturbances: [{ z: 3 }] },
    { x: 27, positive: [24, 25, 26], negative: [13], disturbances: [{ z: 5 }] },
  ],
};

// Знаковая матрица A размером 27 × 32 (таблица 3.2).
// Столбцы: x₁…x₂₇ (j = 0..26), затем z₁…z₅ (j = 27..31).
// +1 — положительная внутренняя связь, −1 — отрицательная внутренняя
// или внешняя (возмущение), 0 — связи нет. Диагональ нулевая.
export const MATRIX_A = MODEL.equations.map((equation, i0) => {
  const row = Array.from({ length: 32 }, () => 0);

  // jDoc — 1-based номер x_j (P_i или N_i из таблицы 3 документа)
  equation.positive.forEach((jDoc) => {
    row[jDoc - 1] = 1;
  });

  equation.negative.forEach((jDoc) => {
    row[jDoc - 1] = -1;
  });

  if (row[i0] !== 0) {
    throw new Error(
      `Матрица A: ненулевой диагональный элемент в строке x${i0 + 1}`
    );
  }

  // item.z — 1-based номер z_r; столбец z_r имеет индекс 27 + (r - 1).
  equation.disturbances.forEach((item) => {
    row[27 + item.z - 1] = -1;
  });

  return row;
});

export const MATRIX_COLUMNS = [
  ...MODEL.indicators.map((item) => `x${item.id}`),
  ...MODEL.disturbances.map((item) => `z${item.id}`),
];

// Контрольные суммы по таблице 3.2 документа:
// +1: 75 (внутренние положительные связи P_i)
// −1: 27 (внутренние отрицательные N_i)
// −1: 31 (связи от внешних возмущений R_i)
// Всего ненулевых: 133
export const MATRIX_CHECKS = {
  positive: 75,
  negativeInternal: 27,
  negativeExternal: 31,
  total: 133,
};

export const MATRIX_SPARSE = MATRIX_A.flatMap((row, i0) =>
  row
    .map((value, j0) => ({ value, j0 }))
    .filter(({ value }) => value !== 0)
    .map(({ value, j0 }) => ({
      row: i0 + 1,
      col: j0 + 1,
      value,
    }))
);

// Экспорт таблицы зависимостей (27×32) для вкладки «Зависимость признаков».
export const DEPENDENCY_TABLE = MATRIX_A;

export function matrixToCsv(matrix) {
  const header = ["x_i", ...MATRIX_COLUMNS].join(",");
  const lines = matrix.map((row, i0) =>
    [`x${i0 + 1}`, ...row].join(",")
  );
  return [header, ...lines].join("\n");
}

export function verifyMatrix(matrix) {
  const actual = {
    positive: 0,
    negativeInternal: 0,
    negativeExternal: 0,
    total: 0,
  };

  matrix.forEach((row, i0) => {
    row.forEach((value, j0) => {
      if (value === 0) return;
      actual.total += 1;
      if (value === 1) {
        actual.positive += 1;
        return;
      }
      // value === -1
      if (j0 < 27) {
        actual.negativeInternal += 1;
      } else {
        actual.negativeExternal += 1;
      }
    });
    if (row[i0] !== 0) {
      // Диагональ должна быть нулевой — отметим как расхождение.
      actual.diagonalNonZero = (actual.diagonalNonZero ?? 0) + 1;
    }
  });

  const ok =
    actual.positive === MATRIX_CHECKS.positive &&
    actual.negativeInternal === MATRIX_CHECKS.negativeInternal &&
    actual.negativeExternal === MATRIX_CHECKS.negativeExternal &&
    actual.total === MATRIX_CHECKS.total &&
    !actual.diagonalNonZero;

  return { ok, actual };
}
