export type ReportRow = Record<string, string | number | boolean | null | undefined>;
export type ReportColumn = {
  key: string;
  label: string;
  format?: 'money' | 'percent' | 'index' | 'number' | 'boolean';
  width?: number;
};
export type ReportDetails = {
  usuarios: ReportRow[];
  nominas: ReportRow[];
  vacaciones: ReportRow[];
  asistencias: ReportRow[];
  contratos: ReportRow[];
};
export type ReportGroup = { key: string; label: string; matches: (row: ReportRow) => boolean };
export type ReportSpec = {
  id: string;
  title: string;
  description: string;
  generatedAt: string;
  scope: string;
  rows: ReportRow[];
  columns: ReportColumn[];
  details?: ReportRow[];
  detailColumns?: ReportColumn[];
  groups?: ReportGroup[];
  note?: string;
  kind?: 'bar' | 'donut' | 'line' | 'scatter' | 'metrics';
  categoryKey?: string;
  series?: { key: string; label: string; format?: ReportColumn['format']; color?: string }[];
};
export const PERSON_COLUMNS: ReportColumn[] = [
  { key: 'usuario_id', label: 'ID' },
  { key: 'empleado', label: 'Persona' },
  { key: 'correo', label: 'Correo' },
];
export const USER_COLUMNS: ReportColumn[] = [
  ...PERSON_COLUMNS,
  { key: 'rol', label: 'Rol' },
  { key: 'activo', label: 'Activo', format: 'boolean' },
  { key: 'con_foto', label: 'Con foto', format: 'boolean' },
];
export const PAYROLL_COLUMNS: ReportColumn[] = [
  { key: 'id', label: 'Registro' },
  ...PERSON_COLUMNS,
  { key: 'periodo_inicio', label: 'Inicio' },
  { key: 'periodo_fin', label: 'Fin' },
  { key: 'estado', label: 'Estado' },
  { key: 'salario_base', label: 'Base (MXN)', format: 'money' },
  { key: 'bonos', label: 'Bonos (MXN)', format: 'money' },
  { key: 'deducciones', label: 'Deducciones (MXN)', format: 'money' },
  { key: 'total', label: 'Neto (MXN)', format: 'money' },
];
export const VACATION_COLUMNS: ReportColumn[] = [
  { key: 'id', label: 'Solicitud' },
  ...PERSON_COLUMNS,
  { key: 'fecha_inicio', label: 'Inicio' },
  { key: 'fecha_fin', label: 'Fin' },
  { key: 'estado', label: 'Estado' },
  { key: 'dias_solicitados', label: 'Días' },
];
export const ATTENDANCE_COLUMNS: ReportColumn[] = [
  { key: 'id', label: 'Registro' },
  ...PERSON_COLUMNS,
  { key: 'fecha', label: 'Fecha' },
  { key: 'estado', label: 'Estado' },
];
export const CONTRACT_COLUMNS: ReportColumn[] = [
  { key: 'id', label: 'Contrato' },
  ...PERSON_COLUMNS,
  { key: 'estado', label: 'Estado' },
  { key: 'fecha_inicio', label: 'Inicio' },
  { key: 'fecha_fin', label: 'Fin' },
  { key: 'salario_base', label: 'Salario (MXN)', format: 'money' },
];
export function displayCell(value: unknown, format?: ReportColumn['format']): string {
  if (value === null || value === undefined || value === '') return 'Sin dato';
  if (format === 'boolean') return value === true || Number(value) === 1 ? 'Sí' : 'No';
  if (format === 'money')
    return new Intl.NumberFormat('es-MX', {
      style: 'currency',
      currency: 'MXN',
      maximumFractionDigits: 2,
    }).format(Number(value));
  if (format === 'percent')
    return `${new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 }).format(Number(value))}%`;
  if (format === 'index') return `${Number(value).toFixed(1)} / 100`;
  if (typeof value === 'number')
    return new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 }).format(value);
  return String(value);
}
export function normalizeStatus(value: unknown): string {
  const s = String(value || '')
    .trim()
    .toLowerCase();
  if (s === 'invalida_pendiente_revision') return 'pendiente_revision';
  if (s.includes('aprob')) return 'aprobada';
  if (s.includes('rech')) return 'rechazada';
  if (s.includes('pend')) return 'pendiente';
  return s;
}
export const STATUS_LABELS: Record<string, string> = {
  aprobada: 'Aprobadas',
  pendiente: 'Pendientes',
  pendiente_revision: 'Por revisión',
  rechazada: 'Rechazadas',
  activo: 'Activos',
  inactivo: 'Inactivos',
  finalizado: 'Finalizados',
  pagado: 'Pagadas',
  procesada: 'Procesadas',
};
export function statusLabel(value: unknown) {
  const s = normalizeStatus(value);
  return STATUS_LABELS[s] || String(value || 'Sin estado');
}
export function statusGroups(rows: ReportRow[], field = 'estado'): ReportGroup[] {
  return [...new Set(rows.map((r) => normalizeStatus(r[field])))].map((key) => ({
    key,
    label: statusLabel(key),
    matches: (r) => normalizeStatus(r[field]) === key,
  }));
}
export function selectReportRows(spec: ReportSpec, group: string) {
  const rows = spec.details ?? spec.rows;
  const filter = spec.groups?.find((g) => g.key === group);
  return filter ? rows.filter(filter.matches) : rows;
}
