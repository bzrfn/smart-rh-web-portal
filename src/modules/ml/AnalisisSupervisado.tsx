import { useEffect, useMemo, useState } from 'react';
import AnalyticsModuleNav from '../../components/AnalyticsModuleNav';
import SmartRhModal from '../../components/SmartRhModal';
import { api } from '../../services/api';
import ReportCard from '../reportes/ReportCard';
import {
  LEVELS,
  ML_COLUMNS,
  ML_NOTE,
  mlReports,
  predictionRow,
  type Prediction,
} from '../reportes/mlReports';
import { displayCell } from '../reportes/types';
import { downloadReportCsv } from '../reportes/reportCsv';
import '../reportes/mlReport.css';
const TABS = [
  ['resumen', 'Panorama'],
  ['graficas', 'Gráficas'],
  ['personas', 'Personas'],
  ['modelo', 'Cómo se calcula'],
];
export default function AnalisisSupervisado() {
  const [people, setPeople] = useState<Prediction[]>([]);
  const [evaluation, setEvaluation] = useState<Record<string, number> | null>(null);
  const [generatedAt, setGeneratedAt] = useState('');
  const [tab, setTab] = useState('resumen');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [selected, setSelected] = useState<Prediction | null>(null);
  const [search, setSearch] = useState('');
  const [risk, setRisk] = useState('');
  const [active, setActive] = useState('');
  const [role, setRole] = useState('');
  const [sort, setSort] = useState('indice');
  const [page, setPage] = useState(1);
  async function load(train = false) {
    if (busy) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const { data } = train ? await api.post('/ml/entrenar') : await api.get('/ml/predicciones');
      if (!data.ok) throw new Error(data.message);
      setPeople(
        (data.predicciones || []).filter(
          (p: Prediction) =>
            !String(p.nombre_completo).toLowerCase().includes('cuenta eliminada') &&
            !String(p.correo).includes('@deleted.'),
        ),
      );
      setEvaluation(data.evaluacion || null);
      setGeneratedAt(new Date().toISOString());
      if (train) setSuccess('Análisis educativo actualizado.');
    } catch (e: any) {
      setError(e?.response?.data?.message || e.message || 'No se pudo consultar el análisis.');
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  useEffect(() => setPage(1), [search, risk, active, role, sort]);
  const reports = useMemo(
    () => mlReports(people, evaluation, generatedAt),
    [people, evaluation, generatedAt],
  );
  const filtered = useMemo(
    () =>
      people
        .filter(
          (p) =>
            (!search ||
              `${p.nombre_completo} ${p.correo}`.toLowerCase().includes(search.toLowerCase())) &&
            (!risk || p.riesgo_predicho === risk) &&
            (!active || String(p.activo) === active) &&
            (!role || p.rol === role),
        )
        .sort((a, b) =>
          sort === 'nombre'
            ? a.nombre_completo.localeCompare(b.nombre_completo)
            : Number(b.probabilidad) - Number(a.probabilidad) || a.usuario_id - b.usuario_id,
        ),
    [people, search, risk, active, role, sort],
  );
  const filteredSpec = {
    ...reports[0],
    id: 'modelo-personas-filtradas',
    title: 'Personas del análisis seleccionado',
    description: `Filtros: búsqueda ${search || 'todas'}, nivel ${LEVELS[risk] || 'todos'}, actividad ${active === '' ? 'todas' : active === '1' ? 'activos' : 'inactivos'}, rol ${role || 'todos'}.`,
    kind: 'bar' as const,
    rows: [],
    details: filtered.map(predictionRow),
    columns: ML_COLUMNS,
    groups: undefined,
  };
  return (
    <div className="reports-scope reports-page">
      <AnalyticsModuleNav />
      <section className="report-hero">
        <div>
          <h1>Análisis preventivo de personal</h1>
          <p>
            Organiza la revisión de la situación laboral según antigüedad, estado de la cuenta y
            vacaciones disponibles. El índice es una puntuación educativa, no una probabilidad de un
            evento laboral.
          </p>
        </div>
        <div className="report-actions">
          <button disabled={busy} onClick={() => load(true)}>
            {busy ? 'Consultando…' : 'Actualizar análisis'}
          </button>
          <button disabled={busy} onClick={() => load()}>
            Consultar resultados
          </button>
        </div>
      </section>
      {error && (
        <p role="alert" className="report-error">
          {error}
        </p>
      )}
      {success && <p role="status">{success}</p>}
      <nav className="report-tabs" aria-label="Secciones del análisis">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            className={tab === id ? 'is-active' : ''}
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>
      {!generatedAt ? (
        <p role="status">
          {busy ? 'Consultando información…' : 'Aún no hay una consulta disponible.'}
        </p>
      ) : (
        <>
          {tab === 'resumen' && (
            <>
              <div className="report-metrics">
                <div>
                  <span>Personas incluidas</span>
                  <strong>{people.length}</strong>
                </div>
                <div>
                  <span>Seguimiento preventivo</span>
                  <strong>{people.filter((p) => p.riesgo_predicho === 'MEDIO').length}</strong>
                </div>
                <div>
                  <span>Seguimiento prioritario</span>
                  <strong>{people.filter((p) => p.riesgo_predicho === 'ALTO').length}</strong>
                </div>
                <div>
                  <span>Fecha de consulta</span>
                  <strong style={{ fontSize: 17 }}>
                    {new Date(generatedAt).toLocaleString('es-MX')}
                  </strong>
                </div>
              </div>
              <p className="report-note">{ML_NOTE}</p>
              <div className="report-grid">
                <ReportCard spec={reports[0]} />
                <section className="report-card">
                  <h2>Personas sugeridas para revisión</h2>
                  <p>
                    Mayor índice preventivo, ordenado sobre 100. Selecciona una persona para revisar
                    sus factores.
                  </p>
                  <div className="ml-person-list">
                    {[...people]
                      .sort(
                        (a, b) =>
                          Number(b.probabilidad) - Number(a.probabilidad) ||
                          a.usuario_id - b.usuario_id,
                      )
                      .slice(0, 5)
                      .map((p) => (
                        <button key={p.usuario_id} onClick={() => setSelected(p)}>
                          <span>
                            <strong>{p.nombre_completo}</strong>
                            <small>
                              {LEVELS[p.riesgo_predicho]} — {p.correo}
                            </small>
                          </span>
                          <b>{p.probabilidad} / 100</b>
                        </button>
                      ))}
                  </div>
                  <p className="report-note">
                    El índice no indica riesgo de despido, renuncia ni una probabilidad validada de
                    ausentismo. Revisa el contexto de cada caso con la persona.
                  </p>
                </section>
              </div>
            </>
          )}
          {tab === 'graficas' && (
            <section className="report-grid">
              {reports.map((r) => (
                <ReportCard key={r.id} spec={r} />
              ))}
            </section>
          )}
          {tab === 'personas' && (
            <>
              <div className="ml-report-filters">
                <label>
                  Buscar
                  <input
                    placeholder="Nombre o correo"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
                <label>
                  Seguimiento
                  <select value={risk} onChange={(e) => setRisk(e.target.value)}>
                    <option value="">Todos</option>
                    {Object.entries(LEVELS).map(([key, value]) => (
                      <option key={key} value={key}>
                        {value}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Actividad
                  <select value={active} onChange={(e) => setActive(e.target.value)}>
                    <option value="">Todas</option>
                    <option value="1">Activos</option>
                    <option value="0">Inactivos</option>
                  </select>
                </label>
                <label>
                  Rol
                  <select value={role} onChange={(e) => setRole(e.target.value)}>
                    <option value="">Todos</option>
                    {[...new Set(people.map((p) => p.rol))].map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Ordenar
                  <select value={sort} onChange={(e) => setSort(e.target.value)}>
                    <option value="indice">Índice descendente</option>
                    <option value="nombre">Nombre</option>
                  </select>
                </label>
              </div>
              <div className="report-actions">
                <button
                  onClick={() =>
                    downloadReportCsv(
                      filtered.map(predictionRow),
                      ML_COLUMNS,
                      'SMART_RH_analisis_seleccion.csv',
                    )
                  }
                >
                  CSV de la selección
                </button>
                <button
                  onClick={() =>
                    downloadReportCsv(
                      people.map(predictionRow),
                      ML_COLUMNS,
                      'SMART_RH_analisis_completo.csv',
                    )
                  }
                >
                  CSV de todas las personas
                </button>
              </div>
              <p>
                {filtered.length} de {people.length} personas. La descarga conserva estos filtros.
              </p>
              <div className="report-table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Persona</th>
                      <th>Seguimiento</th>
                      <th>Índice / 100</th>
                      <th>Puntuación</th>
                      <th>Detalle</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.slice((page - 1) * 20, page * 20).map((p) => (
                      <tr key={p.usuario_id}>
                        <td>
                          <strong>{p.nombre_completo}</strong>
                          <br />
                          {p.correo}
                        </td>
                        <td>{LEVELS[p.riesgo_predicho]}</td>
                        <td>{p.probabilidad}</td>
                        <td>{p.score_riesgo} / 95</td>
                        <td>
                          <button onClick={() => setSelected(p)}>Ver factores</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="report-pagination">
                <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Anterior
                </button>
                <span>
                  Página {page} de {Math.max(1, Math.ceil(filtered.length / 20))}
                </span>
                <button
                  disabled={page * 20 >= filtered.length}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Siguiente
                </button>
              </div>
              <ReportCard spec={filteredSpec} />
            </>
          )}
          {tab === 'modelo' && (
            <div className="report-card ml-method">
              <h2>Qué significa el resultado</h2>
              <p>{ML_NOTE}</p>
              <h3>Puntuación preventiva, de 5 a 95</h3>
              <p>
                Base: 35 puntos. Cuenta inactiva: +25. Antigüedad de hasta 3 meses: +18. Entre más
                de 3 y 12 meses: +8. Hasta 2 días de vacaciones disponibles: +18. Desde 14 días
                disponibles: −8. Rol administrativo: −6. El resultado se limita entre 5 y 95.
              </p>
              <h3>Clasificación educativa KNN</h3>
              <p>
                Las etiquetas de referencia se obtienen con reglas: menos de 45, rutina. De 45 a 69,
                preventivo. Desde 70, prioritario. El clasificador compara perfiles del conjunto
                actual. El nivel predicho puede diferir del nivel de referencia.
              </p>
              <h3>Índice preventivo sobre 100</h3>
              <p>
                Se suma 4 a la puntuación y se limita el resultado entre 10 y 98. Por ejemplo, 71
                puntos producen un índice de 75 / 100. El índice ordena la revisión y no representa
                un 75% de probabilidad de un evento.
              </p>
              <h3>Estimación ilustrativa de ausencias</h3>
              <p>
                Puntuación / 18, más 1.2 si la antigüedad es de hasta 3 meses y más 0.8 si quedan
                hasta 2 días de vacaciones. Se limita entre 0 y 12. La fórmula no utiliza ausencias
                reales como objetivo validado y no define una ventana temporal. Debe interpretarse
                como una demostración matemática.
              </p>
              <h3>Qué comprueban las métricas</h3>
              <p>
                La coincidencia compara el nivel predicho con la etiqueta de las propias reglas. MAE
                y MSE comparan la estimación con puntuación / 18. No son una prueba independiente
                sobre el futuro ni demuestran capacidad predictiva en personal real.
              </p>
              <h3>Cómo utilizarlo</h3>
              <p>
                Valida los datos y el contexto laboral antes de actuar. La herramienta no sanciona,
                no sustituye una entrevista y no debe usarse sola para decisiones laborales.
              </p>
            </div>
          )}
        </>
      )}
      <SmartRhModal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        size="wide"
        title={selected?.nombre_completo || 'Detalle'}
        eyebrow="Factores del seguimiento educativo"
        description={selected?.correo}
      >
        {selected && (
          <div className="reports-scope ml-detail-content">
            <div className="report-metrics">
              <div>
                <span>Nivel sugerido</span>
                <strong>{LEVELS[selected.riesgo_predicho]}</strong>
              </div>
              <div>
                <span>Índice preventivo</span>
                <strong>{selected.probabilidad} / 100</strong>
              </div>
              <div>
                <span>Puntuación por reglas</span>
                <strong>{selected.score_riesgo} / 95</strong>
              </div>
            </div>
            <dl className="ml-detail-factors">
              <div>
                <dt>Estado</dt>
                <dd>{Number(selected.activo) === 1 ? 'Activo' : 'Inactivo'}</dd>
              </div>
              <div>
                <dt>Antigüedad</dt>
                <dd>
                  {selected.antiguedad_meses} {selected.antiguedad_meses === 1 ? 'mes' : 'meses'}
                </dd>
              </div>
              <div>
                <dt>Vacaciones disponibles</dt>
                <dd>{selected.dias_vacaciones_disponibles} días</dd>
              </div>
              <div>
                <dt>Estimación ilustrativa de ausencias</dt>
                <dd>{displayCell(selected.ausencias_estimadas)} — sin periodo validado</dd>
              </div>
            </dl>
            <h3>Qué revisar</h3>
            <p>
              Confirma la fecha de ingreso, la vigencia de la cuenta y el saldo de vacaciones.
              Contrasta cualquier señal con el historial real y una conversación con la persona.
            </p>
            <p className="report-note">{ML_NOTE}</p>
            <ReportCard
              spec={{
                ...reports[0],
                id: `modelo-persona-${selected.usuario_id}`,
                title: 'Ficha de seguimiento',
                description: 'Factores del cálculo para esta persona.',
                kind: 'metrics',
                rows: [{ name: 'Índice preventivo / 100', value: selected.probabilidad }],
                columns: [
                  { key: 'name', label: 'Indicador' },
                  { key: 'value', label: 'Valor' },
                ],
                details: [predictionRow(selected)],
                groups: undefined,
              }}
            />
          </div>
        )}
      </SmartRhModal>
    </div>
  );
}
