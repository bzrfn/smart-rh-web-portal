import { csvCell } from '../modules/reportes/reportCsv';
import { dashboardReports, type AnalyticsData } from '../modules/reportes/analyticsReports';
import { etlReports } from '../modules/reportes/etlReports';
import { mlReports, predictionRow, type Prediction } from '../modules/reportes/mlReports';
import { displayCell, selectReportRows } from '../modules/reportes/types';
import type { ETLReporteData } from '../types/etl';
function data(): ETLReporteData {
  const usuarios = Array.from({ length: 509 }, (_, i) => ({
    usuario_id: i + 1,
    empleado: `Persona ${i + 1}`,
    correo: `demo${i + 1}@example.invalid`,
    con_foto: i >= 7,
    activo: i < 508 ? 1 : 0,
    rol: 'empleado',
  }));
  return {
    generatedAt: '2026-12-08T00:00:00Z',
    detalle: { usuarios, nominas: [], vacaciones: [], asistencias: [], contratos: [] },
    insights: [],
    resumen: { totalUsuarios: 509, totalNominas: 0, totalSolicitudesVacaciones: 0 } as any,
    usuarios: { total: 509, activos: 508, inactivos: 1, conFoto: 502, sinFoto: 7, porRol: [] },
    nomina: { componentes: [], porEstado: [], porPeriodo: [] },
    vacaciones: {
      porEstado: [],
      porFecha: [],
      totalSolicitudes: 0,
      totalDiasSolicitados: 0,
      promedioDiasSolicitados: 0,
    },
  } as unknown as ETLReporteData;
}
describe('Reportes nominales y significado de los indicadores', () => {
  test('Sin foto devuelve exactamente las siete identidades del mismo resumen, sin paginar la exportación', () => {
    const report = etlReports(data()).find((r) => r.id === 'datos-usuarios')!;
    expect(selectReportRows(report, 'sin-foto').map((r) => r.usuario_id)).toEqual([
      1, 2, 3, 4, 5, 6, 7,
    ]);
    expect(selectReportRows(report, '').length).toBe(509);
    expect(selectReportRows(report, 'con-foto').length).toBe(502);
    expect(selectReportRows(report, 'inactivos').map((r) => r.usuario_id)).toEqual([509]);
  });
  test('cada una de las 12 visualizaciones de Datos define columnas y un identificador único de exportación', () => {
    const reports = etlReports(data());
    expect(reports).toHaveLength(12);
    expect(new Set(reports.map((r) => r.id)).size).toBe(12);
    reports.forEach((r) => {
      expect(r.columns.length).toBeGreaterThan(0);
      expect(r.detailColumns?.length).toBeGreaterThan(0);
      expect(r.generatedAt).toBe(data().generatedAt);
    });
  });
  test('las gráficas de días y solicitudes conservan unidades independientes', () => {
    const r = etlReports(data()).find((r) => r.id === 'datos-vacaciones-balance')!;
    expect(r.kind).toBe('metrics');
    expect(r.columns.map((c) => c.key)).toContain('unitLabel');
  });
  test('los intervalos del índice cuentan valores decimales sin huecos', () => {
    const p = [30, 30.1, 45, 45.1, 60.5, 75.2, 98].map(
      (probabilidad, i) =>
        ({
          usuario_id: i + 1,
          probabilidad,
          nombre_completo: 'Persona',
          correo: 'x@example.invalid',
          riesgo_predicho: 'MEDIO',
          rol: 'empleado',
          activo: 1,
        }) as Prediction,
    );
    const report = mlReports(p, null, '2026-12-08')[2];
    expect(report.rows.map((r) => r.value)).toEqual([1, 2, 1, 1, 2]);
    expect(report.rows.reduce((n, r) => n + Number(r.value), 0)).toBe(7);
  });
  test('MAE y MSE no se multiplican por cien ni se presentan como porcentajes', () => {
    const metrics = mlReports([], { accuracy: 98, mae: 0.1234, mse: 0.5678 }, '2026-12-08')[7];
    expect(metrics.kind).toBe('metrics');
    expect(metrics.rows.map((r) => r.value)).toEqual([98, 0.1234, 0.5678]);
    expect(metrics.rows[0].unit).toBe('percent');
    expect(metrics.rows[1].unit).toBeUndefined();
  });
  test('un índice de 75 conserva su significado y no introduce un porcentaje de riesgo', () => {
    expect(displayCell(75, 'index')).toBe('75.0 / 100');
    expect(csvCell('=1+1')).toBe("\"'=1+1\"");
    const row = predictionRow({
      usuario_id: 1,
      nombre_completo: 'Persona',
      riesgo_predicho: 'ALTO',
      probabilidad: 75,
    } as Prediction);
    expect(row.nivel).toBe('Prioritario');
    expect(mlReports([], null, '2026-12-08')[0].note).toContain('No es una probabilidad calibrada');
  });
  test('el detalle diario se limita a las fechas realmente mostradas e incluye pendientes por revisión', () => {
    const a = {
      generatedAt: '2026-12-08',
      kpis: {},
      charts: {
        asistenciasPorFecha: [
          { fecha: '2026-12-01', pendientes: 2, pendientes_revision: 3, rechazadas: 1 },
        ],
      },
      detalle: {
        usuarios: [],
        nominas: [],
        vacaciones: [],
        contratos: [],
        asistencias: [
          { id: 1, fecha: '2026-12-01', estado: 'INVALIDA_PENDIENTE_REVISION' },
          { id: 2, fecha: '2026-11-01', estado: 'pendiente' },
        ],
      },
      interpretaciones: {},
    } as AnalyticsData;
    const reports = dashboardReports(a, null);
    expect(Object.values(reports).flat()).toHaveLength(11);
    expect(reports.operativa[2].rows[0].pendientes).toBe(5);
    expect(reports.operativa[2].details?.map((r) => r.id)).toEqual([1]);
  });
});
