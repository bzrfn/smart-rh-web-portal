import { PERSON_COLUMNS, type ReportRow, type ReportSpec } from './types';
export type Prediction = {
  usuario_id: number;
  nombre_completo: string;
  correo: string;
  rol: string;
  activo: number;
  antiguedad_meses: number;
  dias_vacaciones_disponibles: number;
  score_riesgo: number;
  ausencias_estimadas: number;
  riesgo_real: string;
  riesgo_predicho: string;
  probabilidad: number;
  recomendacion: string;
};
export const ML_NOTE =
  'Modelo educativo. El índice equivale a puntuación + 4, limitado entre 10 y 98. No es una probabilidad calibrada de ausentismo, renuncia o desempeño. La estimación de ausencias no tiene un periodo temporal validado.';
export const LEVELS: Record<string, string> = {
  BAJO: 'Rutina',
  MEDIO: 'Preventivo',
  ALTO: 'Prioritario',
};
export const ML_COLUMNS = [
  ...PERSON_COLUMNS,
  { key: 'rol', label: 'Rol' },
  { key: 'activo', label: 'Activo', format: 'boolean' as const },
  { key: 'nivel', label: 'Seguimiento' },
  { key: 'score_riesgo', label: 'Puntuación / 95' },
  { key: 'probabilidad', label: 'Índice / 100', format: 'index' as const },
  { key: 'ausencias_estimadas', label: 'Ausencias ilustrativas' },
  { key: 'antiguedad_meses', label: 'Antigüedad (meses)' },
  { key: 'dias_vacaciones_disponibles', label: 'Vacaciones (días)' },
  { key: 'recomendacion', label: 'Orientación de revisión' },
];
export function predictionRow(p: Prediction): ReportRow {
  return {
    ...p,
    empleado: p.nombre_completo,
    nivel: LEVELS[p.riesgo_predicho] || p.riesgo_predicho,
  };
}
export function mlReports(
  predictions: Prediction[],
  evaluation: Record<string, number> | null,
  generatedAt: string,
): ReportSpec[] {
  const people = predictions.map(predictionRow);
  const top = [...people]
    .sort(
      (a, b) =>
        Number(b.probabilidad) - Number(a.probabilidad) ||
        Number(a.usuario_id) - Number(b.usuario_id),
    )
    .slice(0, 8);
  const base = {
    generatedAt,
    scope: `${people.length} personas de la consulta actual del análisis educativo`,
    details: people,
    detailColumns: ML_COLUMNS,
    note: ML_NOTE,
  };
  const riskRows = ['BAJO', 'MEDIO', 'ALTO'].map((key, i) => ({
    key,
    name: LEVELS[key],
    value: people.filter((p) => p.riesgo_predicho === key).length,
    color: ['#087F78', '#B45309', '#C13843'][i],
  }));
  const groups = riskRows.map((g) => ({
    key: g.key,
    label: g.name,
    matches: (r: ReportRow) => r.riesgo_predicho === g.key,
  }));
  const bands = [
    { min: 0, max: 30, label: '0 a 30' },
    { min: 30, max: 45, label: 'Más de 30 a 45' },
    { min: 45, max: 60, label: 'Más de 45 a 60' },
    { min: 60, max: 75, label: 'Más de 60 a 75' },
    { min: 75, max: 100, label: 'Más de 75 a 100' },
  ];
  const roleRows = [...new Set(people.map((p) => String(p.rol)))].map((rol) => ({
    name: rol,
    BAJO: people.filter((p) => p.rol === rol && p.riesgo_predicho === 'BAJO').length,
    MEDIO: people.filter((p) => p.rol === rol && p.riesgo_predicho === 'MEDIO').length,
    ALTO: people.filter((p) => p.rol === rol && p.riesgo_predicho === 'ALTO').length,
  }));
  return [
    {
      ...base,
      id: 'modelo-niveles',
      title: 'Nivel de seguimiento preventivo',
      description:
        'Clasificación educativa del personal según las reglas y la comparación de perfiles. La leyenda identifica cantidad y proporción.',
      kind: 'donut',
      rows: riskRows,
      columns: [
        { key: 'name', label: 'Nivel de seguimiento' },
        { key: 'value', label: 'Personas' },
      ],
      groups,
    },
    {
      ...base,
      id: 'modelo-prioridad',
      title: 'Personas con mayor índice preventivo',
      description:
        'Las 8 puntuaciones más altas para orientar una revisión de situación laboral. El índice se expresa sobre 100.',
      rows: top,
      categoryKey: 'empleado',
      series: [{ key: 'probabilidad', label: 'Índice preventivo / 100', format: 'index' }],
      columns: [...PERSON_COLUMNS, { key: 'probabilidad', label: 'Índice / 100', format: 'index' }],
      details: top,
    },
    {
      ...base,
      id: 'modelo-rangos',
      title: 'Personas por intervalo del índice',
      description:
        'Distribución de puntuaciones del índice. Los intervalos incluyen valores decimales sin dejar huecos.',
      rows: bands.map((b, i) => ({
        key: b.label,
        name: b.label,
        value: people.filter(
          (p) =>
            (i === 0 ? Number(p.probabilidad) >= 0 : Number(p.probabilidad) > b.min) &&
            Number(p.probabilidad) <= b.max,
        ).length,
      })),
      columns: [
        { key: 'name', label: 'Índice / 100' },
        { key: 'value', label: 'Personas' },
      ],
      groups: bands.map((b, i) => ({
        key: b.label,
        label: b.label,
        matches: (p) =>
          (i === 0 ? Number(p.probabilidad) >= 0 : Number(p.probabilidad) > b.min) &&
          Number(p.probabilidad) <= b.max,
      })),
    },
    {
      ...base,
      id: 'modelo-rol',
      title: 'Seguimiento por tipo de cuenta',
      description:
        'Conteos por rol. El tipo de cuenta forma parte de las reglas educativas y no mide desempeño.',
      rows: roleRows,
      columns: [
        { key: 'name', label: 'Rol' },
        { key: 'BAJO', label: 'Rutina' },
        { key: 'MEDIO', label: 'Preventivo' },
        { key: 'ALTO', label: 'Prioritario' },
      ],
      series: [
        { key: 'BAJO', label: 'Rutina', color: '#087F78' },
        { key: 'MEDIO', label: 'Preventivo', color: '#B45309' },
        { key: 'ALTO', label: 'Prioritario', color: '#C13843' },
      ],
    },
    {
      ...base,
      id: 'modelo-indice-ausencias',
      title: 'Índice y estimación ilustrativa',
      description:
        'X: índice preventivo / 100. Y: valor ilustrativo de ausencias. Ambos derivan de las mismas reglas.',
      kind: 'scatter',
      rows: people,
      series: [
        { key: 'probabilidad', label: 'Índice preventivo / 100', format: 'index' },
        { key: 'ausencias_estimadas', label: 'Ausencias ilustrativas' },
      ],
      columns: ML_COLUMNS,
      note: `${ML_NOTE} La relación visual es consecuencia de la fórmula compartida, no evidencia independiente.`,
    },
    {
      ...base,
      id: 'modelo-vacaciones',
      title: 'Vacaciones disponibles y puntuación',
      description:
        'X: días disponibles. Y: puntuación preventiva de 5 a 95. Los días de vacaciones ya intervienen en la fórmula.',
      kind: 'scatter',
      rows: people,
      series: [
        { key: 'dias_vacaciones_disponibles', label: 'Vacaciones disponibles (días)' },
        { key: 'score_riesgo', label: 'Puntuación preventiva' },
      ],
      columns: ML_COLUMNS,
    },
    {
      ...base,
      id: 'modelo-actividad',
      title: 'Cuentas activas e inactivas',
      description:
        'Estado de las personas incluidas. La inactividad incrementa la puntuación de las reglas actuales.',
      rows: [
        {
          key: 'activo',
          name: 'Activos',
          value: people.filter((p) => Number(p.activo) === 1).length,
        },
        {
          key: 'inactivo',
          name: 'Inactivos',
          value: people.filter((p) => Number(p.activo) !== 1).length,
        },
      ],
      columns: [
        { key: 'name', label: 'Estado' },
        { key: 'value', label: 'Personas' },
      ],
      groups: [
        { key: 'activo', label: 'Activos', matches: (p) => Number(p.activo) === 1 },
        { key: 'inactivo', label: 'Inactivos', matches: (p) => Number(p.activo) !== 1 },
      ],
    },
    {
      ...base,
      id: 'modelo-metricas',
      title: 'Comprobación interna del cálculo',
      description:
        'Cada indicador mantiene su unidad. Se compara contra etiquetas y referencias generadas por las reglas del propio sistema.',
      kind: 'metrics',
      rows: [
        {
          name: 'Coincidencia de clasificación',
          value: Number(evaluation?.accuracy || 0),
          unit: 'percent',
          unitLabel: 'Porcentaje dentro de estos datos',
        },
        {
          name: 'Diferencia absoluta media',
          value: Number(evaluation?.mae || 0),
          unitLabel: 'Unidades de estimación de ausencias',
        },
        {
          name: 'Diferencia cuadrática media',
          value: Number(evaluation?.mse || 0),
          unitLabel: 'Unidades de estimación al cuadrado',
        },
      ],
      columns: [
        { key: 'name', label: 'Indicador' },
        { key: 'value', label: 'Valor' },
        { key: 'unitLabel', label: 'Unidad' },
      ],
      note: 'La coincidencia interna no es exactitud validada sobre trabajadores futuros. No hay evaluación independiente con ausencias reales ni horizonte temporal validado.',
    },
  ];
}
