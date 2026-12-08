import { useEffect, useMemo, useState } from 'react';
import AnalyticsModuleNav from '../components/AnalyticsModuleNav';
import { api } from '../services/api';
import ReportCard from '../modules/reportes/ReportCard';
import {
  dashboardReports,
  type AnalyticsData,
  type ClusterResult,
} from '../modules/reportes/analyticsReports';
import { displayCell } from '../modules/reportes/types';
const VIEWS = [
  { id: 'operativa', label: 'Operación diaria' },
  { id: 'administrativa', label: 'Administración' },
  { id: 'comparativa', label: 'Comparaciones' },
  { id: 'segmentos', label: 'Grupos de personal' },
];
export default function DashboardAnalitico() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [clusters, setClusters] = useState<ClusterResult | null>(null);
  const [view, setView] = useState('operativa');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  async function load() {
    setLoading(true);
    setError('');
    try {
      const a = await api.get('/analytics/resumen-visual');
      setData(a.data);
      try {
        const k = await api.post('/kmeans/entrenar', { k: 3, trials: 10, maxIterations: 100 });
        setClusters(k.data);
      } catch {
        setClusters(null);
      }
    } catch (e: any) {
      setError(e?.response?.data?.message || 'No se pudieron consultar los reportes.');
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  const reports = useMemo(() => (data ? dashboardReports(data, clusters) : {}), [data, clusters]);
  return (
    <div className="reports-scope reports-page">
      <AnalyticsModuleNav />
      <section className="report-hero">
        <div>
          <h1>Reportes de Recursos Humanos</h1>
          <p>
            Consulta los resultados y descarga cada gráfica con los registros que la componen. Los
            PDF conservan el alcance y la fecha de esta consulta.
          </p>
        </div>
        <button disabled={loading} onClick={load}>
          {loading ? 'Actualizando…' : 'Actualizar reportes'}
        </button>
      </section>
      {error && (
        <p role="alert" className="report-error">
          {error}
        </p>
      )}
      {data && (
        <>
          <div className="report-metrics">
            <div>
              <span>Personal activo incluido</span>
              <strong>{displayCell(data.kpis.totalEmpleados)}</strong>
            </div>
            <div>
              <span>Asistencias pendientes y por revisión</span>
              <strong>
                {displayCell(
                  Number(data.kpis.asistenciasPendientes || 0) +
                    Number(data.kpis.asistenciasPendientesRevision || 0),
                )}
              </strong>
            </div>
            <div>
              <span>Neto promedio por registro de nómina</span>
              <strong>{displayCell(data.kpis.promedioNomina, 'money')}</strong>
            </div>
            <div>
              <span>Consulta</span>
              <strong style={{ fontSize: 18 }}>
                {new Date(data.generatedAt).toLocaleString('es-MX')}
              </strong>
            </div>
          </div>
          {!data.detalle && (
            <p className="report-note">
              La API todavía entrega únicamente resúmenes. Instala la actualización del backend y
              pulsa “Actualizar reportes” para incluir listados nominales.
            </p>
          )}
          <nav className="report-tabs" aria-label="Vistas del reporte">
            {VIEWS.map((v) => (
              <button
                key={v.id}
                className={view === v.id ? 'is-active' : ''}
                aria-pressed={view === v.id}
                onClick={() => setView(v.id)}
              >
                {v.label}
              </button>
            ))}
          </nav>
          <section className="report-grid" aria-busy={loading}>
            {(reports[view] || []).map((spec) => (
              <ReportCard key={spec.id} spec={spec} />
            ))}
          </section>
        </>
      )}
      {loading && !data && <p role="status">Preparando información…</p>}
    </div>
  );
}
