import { useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Text,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import SmartRhModal from '../../components/SmartRhModal';
import { displayCell, selectReportRows, type ReportRow, type ReportSpec } from './types';
import './reportes.css';

export const CHART_COLORS = [
  'var(--rp-series-1)',
  'var(--rp-series-2)',
  'var(--rp-series-3)',
  'var(--rp-series-4)',
  'var(--rp-series-5)',
  'var(--rp-series-6)',
];
export function ChartTooltip({ active, payload, label, spec }: any) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  return (
    <div className="report-tooltip">
      <strong>{row?.empleado || row?.nombre || row?.name || label}</strong>
      {payload.map((p: any, i: number) => {
        const s = spec.series?.find((s: any) => s.key === p.dataKey);
        return (
          <span key={i}>
            {s?.label || p.name}: <b>{displayCell(p.value, s?.format)}</b>
          </span>
        );
      })}
    </div>
  );
}
function LabelTick({ x, y, payload }: any) {
  return (
    <Text
      x={x - 10}
      y={y}
      width={172}
      textAnchor="end"
      verticalAnchor="middle"
      style={{ fontSize: 12, fill: 'var(--rp-text)', fontWeight: 500 }}
    >
      {String(payload.value)}
    </Text>
  );
}
export function ReportFigure({
  spec,
  print = false,
  onCategory,
}: {
  spec: ReportSpec;
  print?: boolean;
  onCategory?: (key: string) => void;
}) {
  const series = spec.series || [{ key: 'value', label: 'Registros' }];
  const category = spec.categoryKey || 'name';
  const [width, setWidth] = useState(640);
  const compact = (n: any) =>
    new Intl.NumberFormat('es-MX', { notation: 'compact', maximumFractionDigits: 1 }).format(
      Number(n),
    );
  const height =
    spec.kind === 'bar' || !spec.kind ? Math.max(280, spec.rows.length * 62 + 64) : 320;
  const axis = {
    stroke: 'var(--rp-muted)',
    tickLine: false,
    axisLine: false,
    tick: { fontSize: 12, fill: 'var(--rp-muted)' },
  };
  const click = (r: any) => {
    const value = String(r?.key ?? r?.name ?? r?.payload?.key ?? r?.payload?.name ?? '');
    const g = spec.groups?.find((g) => g.key === value || g.label === value);
    if (g) onCategory?.(g.key);
  };
  if (spec.kind === 'metrics')
    return (
      <div className="report-metrics">
        {spec.rows.map((r, i) => (
          <div key={i}>
            <span>{String(r[category])}</span>
            <strong>
              {displayCell(r.value, String(r.unit) === 'percent' ? 'percent' : undefined)}
            </strong>
            <small>{String(r.unitLabel || '')}</small>
          </div>
        ))}
      </div>
    );
  if (!spec.rows.length) return <p className="report-empty">No hay registros para esta gráfica.</p>;
  if (spec.kind === 'donut') {
    const total = spec.rows.reduce((s, r) => s + Number(r[series[0].key] || 0), 0);
    return (
      <div className="report-donut">
        <div className="report-donut-plot">
          <ResponsiveContainer width="100%" height={270}>
            <PieChart>
              <Pie
                data={spec.rows}
                dataKey={series[0].key}
                nameKey={category}
                innerRadius={65}
                outerRadius={100}
                paddingAngle={total ? 2 : 0}
                isAnimationActive={false}
                onClick={click}
              >
                {spec.rows.map((r, i) => (
                  <Cell
                    key={i}
                    fill={String(r.color || CHART_COLORS[i % CHART_COLORS.length])}
                    stroke="var(--rp-surface)"
                    strokeWidth={2}
                  />
                ))}
              </Pie>
              <Tooltip content={<ChartTooltip spec={spec} />} />
            </PieChart>
          </ResponsiveContainer>
          <div className="report-donut-total">
            <strong>{total.toLocaleString('es-MX')}</strong>
            <span>Total</span>
          </div>
        </div>
        <div className="report-legend" aria-label="Valores de la gráfica">
          {spec.rows.map((r, i) => (
            <button
              key={i}
              type="button"
              onClick={() => click(r)}
              disabled={!onCategory || !spec.groups?.length}
            >
              <i style={{ background: String(r.color || CHART_COLORS[i % CHART_COLORS.length]) }} />
              <span>{String(r[category])}</span>
              <b>{displayCell(r[series[0].key])}</b>
              <small>{total ? ((Number(r[series[0].key]) / total) * 100).toFixed(1) : '0'}%</small>
            </button>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className={`report-plot report-plot-${spec.kind || 'bar'}`} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%" onResize={(w) => setWidth(w)}>
        {spec.kind === 'line' ? (
          <ComposedChart data={spec.rows} margin={{ top: 18, right: 20, bottom: 38, left: 10 }}>
            <CartesianGrid stroke="var(--rp-grid)" strokeDasharray="3 3" vertical={false} />
            <XAxis
              {...axis}
              dataKey={category}
              minTickGap={36}
              tickFormatter={(v) => (String(v).length > 16 ? String(v).slice(0, 10) : String(v))}
              height={38}
            />
            <YAxis {...axis} width={70} tickFormatter={compact} />
            <Tooltip content={<ChartTooltip spec={spec} />} />
            {series.map((s, i) => (
              <Line
                key={s.key}
                type="linear"
                dataKey={s.key}
                name={s.label}
                stroke={s.color || CHART_COLORS[i]}
                strokeWidth={2.5}
                dot={spec.rows.length < 16}
                isAnimationActive={false}
              />
            ))}
          </ComposedChart>
        ) : spec.kind === 'scatter' ? (
          <ScatterChart margin={{ top: 18, right: 25, bottom: 38, left: 20 }}>
            <CartesianGrid stroke="var(--rp-grid)" strokeDasharray="3 3" />
            <XAxis
              {...axis}
              type="number"
              dataKey={series[0].key}
              name={series[0].label}
              tickFormatter={compact}
              label={{
                value: series[0].label,
                position: 'insideBottom',
                offset: -24,
                fill: 'var(--rp-muted)',
                fontSize: 12,
              }}
            />
            <YAxis
              {...axis}
              type="number"
              dataKey={series[1].key}
              name={series[1].label}
              width={70}
              tickFormatter={compact}
            />
            <Tooltip content={<ChartTooltip spec={spec} />} />
            <Scatter
              data={spec.rows}
              fill={CHART_COLORS[0]}
              fillOpacity={0.65}
              isAnimationActive={false}
            />
          </ScatterChart>
        ) : (
          <BarChart
            data={spec.rows}
            layout="vertical"
            margin={{ top: 12, right: print ? 70 : 28, bottom: 20, left: 0 }}
            barCategoryGap={18}
          >
            <CartesianGrid stroke="var(--rp-grid)" strokeDasharray="3 3" horizontal={false} />
            <XAxis
              {...axis}
              type="number"
              domain={
                series[0].format === 'index' || series[0].format === 'percent'
                  ? [0, 100]
                  : [0, 'auto']
              }
              tickFormatter={compact}
              allowDecimals={series[0].format === 'money'}
              height={38}
            />
            <YAxis
              {...axis}
              type="category"
              dataKey={category}
              interval={0}
              width={width < 500 ? 160 : 190}
              tick={<LabelTick />}
            />
            <Tooltip cursor={{ fill: 'var(--rp-hover)' }} content={<ChartTooltip spec={spec} />} />
            {series.map((s, i) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.label}
                fill={s.color || CHART_COLORS[i]}
                radius={[0, 6, 6, 0]}
                maxBarSize={30}
                isAnimationActive={false}
                onClick={click}
              />
            ))}
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
export default function ReportCard({ spec, wide = false }: { spec: ReportSpec; wide?: boolean }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState('');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [printing, setPrinting] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);
  const rows = selectReportRows(spec, group);
  const columns = spec.detailColumns || spec.columns;
  const chosen = spec.groups?.find((g) => g.key === group)?.label || 'Todos los registros';
  async function download() {
    if (busy) return;
    setBusy(true);
    setError('');
    setPrinting(true);
    try {
      const { downloadReportPdf } = await import('./reportPdf');
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      await downloadReportPdf(spec, rows, chosen, printRef.current);
    } catch {
      setError('No se pudo generar el PDF. Intenta de nuevo.');
    } finally {
      setBusy(false);
      setPrinting(false);
    }
  }
  function select(key: string) {
    setGroup(spec.details === undefined ? '' : key);
    setPage(1);
    setOpen(true);
  }
  const tools = (
    <div className="report-actions">
      <button type="button" onClick={() => setOpen(true)}>
        Ver datos y personas
      </button>
      <button type="button" className="report-pdf-button" disabled={busy} onClick={download}>
        {busy ? 'Preparando PDF…' : 'Descargar PDF'}
      </button>
    </div>
  );
  return (
    <article className={`report-card${wide ? ' report-card-wide' : ''}`} id={id}>
      <header>
        <div>
          <h2>{spec.title}</h2>
          <p>{spec.description}</p>
        </div>
        {tools}
      </header>
      <ReportFigure spec={spec} onCategory={select} />
      {spec.kind === 'line' && (
        <div className="report-series-legend">
          {spec.series?.map((s, i) => (
            <span key={s.key}>
              <i style={{ background: s.color || CHART_COLORS[i] }} />
              {s.label}
            </span>
          ))}
        </div>
      )}
      <p className="report-note">{spec.note || spec.scope}</p>
      {error && (
        <p role="alert" className="report-error">
          {error}
        </p>
      )}
      <SmartRhModal
        open={open}
        onClose={() => {
          setOpen(false);
          setGroup('');
          setPage(1);
        }}
        size="wide"
        title={spec.title}
        eyebrow="Datos del reporte"
        description={`${spec.scope}. Consulta: ${new Date(spec.generatedAt).toLocaleString('es-MX')}`}
      >
        <div className="reports-scope report-data-dialog">
          <p>{spec.description}</p>
          <div className="report-filter">
            <label>
              Resultado
              <select
                value={group}
                onChange={(e) => {
                  setGroup(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Todos los registros</option>
                {spec.details !== undefined &&
                  spec.groups?.map((g) => (
                    <option key={g.key} value={g.key}>
                      {g.label} ({selectReportRows(spec, g.key).length})
                    </option>
                  ))}
              </select>
            </label>
            <strong>
              {rows.length.toLocaleString('es-MX')}{' '}
              {spec.details ? 'registros de detalle' : 'filas de resumen'}
            </strong>
          </div>
          {spec.details === undefined && (
            <p className="report-note">
              Esta consulta contiene datos agregados. Actualiza el reporte después de instalar el
              backend para incluir el detalle nominal.
            </p>
          )}
          <div className="report-table-scroll">
            <table>
              <thead>
                <tr>
                  {columns.map((c) => (
                    <th key={c.key}>{c.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice((page - 1) * 25, page * 25).map((r, i) => (
                  <tr key={i}>
                    {columns.map((c) => (
                      <td key={c.key}>{displayCell(r[c.key], c.format)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && <p className="report-empty">No hay registros en esta selección.</p>}
          </div>
          <div className="report-pagination">
            <button disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
              Anterior
            </button>
            <span>
              Página {page} de {Math.max(1, Math.ceil(rows.length / 25))}
            </span>
            <button disabled={page * 25 >= rows.length} onClick={() => setPage((p) => p + 1)}>
              Siguiente
            </button>
          </div>
          {tools}
          <p className="report-note">
            El PDF incluye todas las filas de la selección, aunque aquí se muestren 25 por página.
          </p>
          {error && <p role="alert">{error}</p>}
        </div>
      </SmartRhModal>
      {printing &&
        createPortal(
          <div className="reports-scope report-print-stage" data-report-print="true" ref={printRef}>
            <ReportFigure spec={spec} print />
          </div>,
          document.body,
        )}
    </article>
  );
}
