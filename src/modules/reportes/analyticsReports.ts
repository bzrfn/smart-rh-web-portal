import {
  ATTENDANCE_COLUMNS,
  CONTRACT_COLUMNS,
  PAYROLL_COLUMNS,
  PERSON_COLUMNS,
  VACATION_COLUMNS,
  normalizeStatus,
  statusGroups,
  statusLabel,
  type ReportDetails,
  type ReportRow,
  type ReportSpec,
} from './types';
export type AnalyticsData = {
  generatedAt: string;
  detalle?: ReportDetails;
  kpis: Record<string, number>;
  charts: Record<string, ReportRow[]>;
  interpretaciones: Record<string, string>;
};
export type ClusterResult = {
  mejorResultado: {
    silhouette: number;
    clusters: {
      cluster: number;
      total: number;
      porcentaje: number;
      perfil: string;
      empleados?: { usuario_id: number; nombre: string; apellido: string; correo: string }[];
    }[];
  };
};
const valueColumns = [
  { key: 'name', label: 'Estado' },
  { key: 'value', label: 'Registros' },
];
function statusRows(rows: ReportRow[]) {
  return rows.map((r) => ({ ...r, key: String(r.name), name: statusLabel(r.name) }));
}
export function dashboardReports(
  a: AnalyticsData,
  k: ClusterResult | null,
): Record<string, ReportSpec[]> {
  const c = a.charts,
    d = a.detalle;
  const base = {
    generatedAt: a.generatedAt,
    scope: 'Personal activo con rol distinto de administrador. Historial disponible al consultar',
  };
  function status(
    id: string,
    title: string,
    description: string,
    rows: ReportRow[],
    details: ReportRow[] | undefined,
    columns: any,
    kind: 'bar' | 'donut' = 'bar',
  ): ReportSpec {
    return {
      ...base,
      id,
      title,
      description,
      rows: statusRows(rows),
      columns: valueColumns,
      details,
      detailColumns: columns,
      groups: statusGroups(details || rows.map((r) => ({ estado: r.name }))),
      kind,
    };
  }
  const dates = new Set((c.asistenciasPorFecha || []).map((r) => r.fecha));
  const daily = d?.asistencias.filter((r) => dates.has(r.fecha));
  const cases = daily?.filter((r) =>
    ['pendiente', 'pendiente_revision', 'rechazada'].includes(normalizeStatus(r.estado)),
  );
  const incidents = (c.asistenciasPorFecha || []).map((r) => ({
    ...r,
    pendientes: Number(r.pendientes || 0) + Number(r.pendientes_revision || 0),
  }));
  const employees =
    k?.mejorResultado.clusters.flatMap((g) =>
      (g.empleados || []).map((e) => ({
        usuario_id: e.usuario_id,
        empleado: `${e.nombre} ${e.apellido}`.trim(),
        correo: e.correo,
        grupo: `Grupo ${g.cluster + 1}`,
        perfil: g.perfil,
      })),
    ) || [];
  const clusterRows =
    k?.mejorResultado.clusters.map((g) => ({
      key: String(g.cluster),
      name: `Grupo ${g.cluster + 1}`,
      value: g.total,
      perfil: g.perfil,
    })) || [];
  const clusterBase = {
    ...base,
    scope: 'Personas incluidas en la ejecución actual de K-means',
    columns: [
      { key: 'name', label: 'Grupo' },
      { key: 'value', label: 'Personas' },
      { key: 'perfil', label: 'Perfil descriptivo' },
    ],
    rows: clusterRows,
    details: k ? employees : undefined,
    detailColumns: [
      ...PERSON_COLUMNS,
      { key: 'grupo', label: 'Grupo' },
      { key: 'perfil', label: 'Perfil' },
    ],
    groups: k?.mejorResultado.clusters.map((g) => ({
      key: String(g.cluster),
      label: `Grupo ${g.cluster + 1}`,
      matches: (r: ReportRow) => r.grupo === `Grupo ${g.cluster + 1}`,
    })),
    note: 'K-means agrupa perfiles similares. Los grupos no son una calificación de desempeño ni una predicción individual.',
  };
  return {
    operativa: [
      status(
        'asistencias-estado',
        'Asistencias por estado',
        'Conteo de registros. Selecciona un estado en “Ver datos y personas” para identificar sus empleados.',
        c.asistenciasPorEstado || [],
        d?.asistencias,
        ATTENDANCE_COLUMNS,
      ),
      {
        ...base,
        id: 'asistencias-fecha',
        title: 'Asistencias por fecha',
        description:
          'Registros en las últimas 20 fechas con actividad. El eje horizontal conserva las fechas reales.',
        kind: 'line',
        rows: c.asistenciasPorFecha || [],
        categoryKey: 'fecha',
        columns: [
          { key: 'fecha', label: 'Fecha' },
          { key: 'asistencias', label: 'Registros' },
          { key: 'aprobadas', label: 'Aprobados' },
          { key: 'pendientes', label: 'Pendientes' },
          { key: 'pendientes_revision', label: 'Por revisión' },
          { key: 'rechazadas', label: 'Rechazados' },
        ],
        series: [
          { key: 'asistencias', label: 'Total' },
          { key: 'aprobadas', label: 'Aprobadas' },
          { key: 'pendientes', label: 'Pendientes' },
          { key: 'pendientes_revision', label: 'Por revisión' },
          { key: 'rechazadas', label: 'Rechazadas' },
        ],
        details: daily,
        detailColumns: ATTENDANCE_COLUMNS,
        note: 'Solo se incluyen las fechas mostradas. Aprobación es el estado del registro, no una tasa de presencia laboral.',
      },
      {
        ...base,
        id: 'incidencias-fecha',
        title: 'Casos pendientes o rechazados',
        description:
          'Seguimiento de asistencias pendientes, por revisión y rechazadas en las mismas 20 fechas.',
        kind: 'line',
        rows: incidents,
        categoryKey: 'fecha',
        columns: [
          { key: 'fecha', label: 'Fecha' },
          { key: 'pendientes', label: 'Pendientes y por revisión' },
          { key: 'rechazadas', label: 'Rechazadas' },
        ],
        series: [
          { key: 'pendientes', label: 'Pendientes y por revisión' },
          { key: 'rechazadas', label: 'Rechazadas' },
        ],
        details: cases,
        detailColumns: ATTENDANCE_COLUMNS,
      },
    ],
    administrativa: [
      {
        ...base,
        id: 'nomina-promedio',
        title: 'Nómina neta promedio por persona',
        description:
          'Las 10 personas con mayor promedio de los registros de nómina disponibles. Importes en MXN.',
        rows: c.nominaTopEmpleados || [],
        columns: [
          ...PERSON_COLUMNS.filter((c) => c.key !== 'correo'),
          { key: 'promedio_nomina', label: 'Promedio neto (MXN)', format: 'money' },
        ],
        categoryKey: 'empleado',
        series: [{ key: 'promedio_nomina', label: 'Promedio neto (MXN)', format: 'money' }],
        details: d?.nominas.filter((r) =>
          (c.nominaTopEmpleados || []).some((p) => p.usuario_id === r.usuario_id),
        ),
        detailColumns: PAYROLL_COLUMNS,
        note: 'Promedio por registro de nómina de cada persona, sin homologar la duración de sus periodos. El PDF identifica las nóminas que lo componen.',
      },
      status(
        'vacaciones-estado',
        'Vacaciones por estado',
        'Solicitudes agrupadas por respuesta administrativa. La leyenda muestra cantidad y porcentaje.',
        c.vacacionesPorEstado || [],
        d?.vacaciones,
        VACATION_COLUMNS,
        'donut',
      ),
      {
        ...base,
        id: 'vacaciones-dias',
        title: 'Días de vacaciones solicitados',
        description:
          'Las 10 personas con más días solicitados, incluyendo solicitudes de todos los estados.',
        rows: c.vacacionesPorEmpleado || [],
        columns: [
          ...PERSON_COLUMNS.filter((c) => c.key !== 'correo'),
          { key: 'solicitudes', label: 'Solicitudes' },
          { key: 'dias_solicitados', label: 'Días solicitados' },
        ],
        categoryKey: 'empleado',
        series: [{ key: 'dias_solicitados', label: 'Días solicitados' }],
        details: d?.vacaciones.filter((r) =>
          (c.vacacionesPorEmpleado || []).some((p) => p.usuario_id === r.usuario_id),
        ),
        detailColumns: VACATION_COLUMNS,
      },
      status(
        'contratos-estado',
        'Contratos por estado',
        'Conteo de contratos del personal activo. Un empleado puede tener más de un contrato histórico.',
        c.contratosPorEstado || [],
        d?.contratos,
        CONTRACT_COLUMNS,
      ),
    ],
    comparativa: [
      {
        ...base,
        id: 'asistencia-nomina',
        title: 'Aprobación de registros y nómina',
        description:
          'Cada punto representa una persona. X: proporción de sus registros aprobados. Y: promedio neto en MXN.',
        kind: 'scatter',
        rows: (c.asistenciaVsNomina || []).map((r) => ({
          ...r,
          aprobacion: Number(r.tasa_asistencia) * 100,
        })),
        columns: [
          ...PERSON_COLUMNS,
          { key: 'aprobacion', label: 'Registros aprobados (%)', format: 'percent' },
          { key: 'nomina_promedio', label: 'Neto promedio (MXN)', format: 'money' },
        ],
        series: [
          { key: 'aprobacion', label: 'Registros aprobados (%)', format: 'percent' },
          { key: 'nomina_promedio', label: 'Neto promedio (MXN)', format: 'money' },
        ],
        details: (c.asistenciaVsNomina || []).map((r) => ({
          ...r,
          aprobacion: Number(r.tasa_asistencia) * 100,
        })),
        detailColumns: [
          ...PERSON_COLUMNS,
          { key: 'aprobacion', label: 'Aprobación (%)', format: 'percent' },
          { key: 'nomina_promedio', label: 'Neto promedio', format: 'money' },
        ],
        note: 'Registros aprobados / registros de asistencia existentes. No mide ausencias de días sin registro ni demuestra causalidad con el salario.',
      },
      {
        ...base,
        id: 'casos-vacaciones',
        title: 'Casos de asistencia y solicitudes',
        description:
          'X: asistencias pendientes, por revisión o rechazadas. Y: cantidad de solicitudes de vacaciones.',
        kind: 'scatter',
        rows: c.asistenciaVsNomina || [],
        columns: [
          ...PERSON_COLUMNS,
          { key: 'incidencias', label: 'Casos de asistencia' },
          { key: 'solicitudes_vacaciones', label: 'Solicitudes' },
        ],
        series: [
          { key: 'incidencias', label: 'Casos de asistencia' },
          { key: 'solicitudes_vacaciones', label: 'Solicitudes de vacaciones' },
        ],
        details: c.asistenciaVsNomina || [],
        detailColumns: [
          ...PERSON_COLUMNS,
          { key: 'incidencias', label: 'Casos de asistencia' },
          { key: 'solicitudes_vacaciones', label: 'Solicitudes' },
        ],
        note: 'Comparación descriptiva de conteos. No atribuye los casos de asistencia a las vacaciones.',
      },
    ],
    segmentos: [
      {
        ...clusterBase,
        id: 'grupos-cantidad',
        title: 'Personas por grupo',
        description: 'Cantidad de personas asignadas a cada grupo de K-means.',
      },
      {
        ...clusterBase,
        id: 'grupos-proporcion',
        title: 'Proporción de los grupos',
        description: 'Distribución de la población de la ejecución actual.',
        kind: 'donut',
      },
    ],
  };
}
