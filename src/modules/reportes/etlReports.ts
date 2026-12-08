import type { ETLReporteData } from '../../types/etl';
import {
  PAYROLL_COLUMNS,
  USER_COLUMNS,
  VACATION_COLUMNS,
  normalizeStatus,
  statusGroups,
  statusLabel,
  type ReportRow,
  type ReportSpec,
} from './types';
export function etlReports(r: ETLReporteData): ReportSpec[] {
  const d = r.detalle;
  const base = {
    generatedAt: r.generatedAt,
    scope:
      'Todas las cuentas y registros incluidos por el resumen de Datos. Incluye administradores e inactivos',
  };
  const counts = [
    { key: 'name', label: 'Categoría' },
    { key: 'value', label: 'Cantidad' },
  ];
  const money = [
    { key: 'name', label: 'Componente' },
    { key: 'value', label: 'Importe (MXN)', format: 'money' as const },
  ];
  const moneySeries = [{ key: 'value', label: 'Importe (MXN)', format: 'money' as const }];
  const userGroups = [
    { key: 'activos', label: 'Activos', matches: (u: ReportRow) => Number(u.activo) === 1 },
    { key: 'inactivos', label: 'Inactivos', matches: (u: ReportRow) => Number(u.activo) !== 1 },
    { key: 'con-foto', label: 'Con foto', matches: (u: ReportRow) => u.con_foto === true },
    { key: 'sin-foto', label: 'Sin foto', matches: (u: ReportRow) => u.con_foto === false },
  ];
  const payRows = r.nomina.componentes.map((v) => ({ ...v }));
  const payrollDetail = { details: d?.nominas, detailColumns: PAYROLL_COLUMNS };
  return [
    {
      ...base,
      id: 'datos-volumen',
      title: 'Registros incluidos en el resumen',
      description:
        'Cantidad de filas consultadas por fuente. Usuarios, nóminas y solicitudes son entidades distintas.',
      rows: [
        { name: 'Usuarios', value: r.resumen.totalUsuarios },
        { name: 'Nóminas', value: r.resumen.totalNominas },
        { name: 'Solicitudes de vacaciones', value: r.resumen.totalSolicitudesVacaciones },
      ],
      columns: counts,
      details: d
        ? [
            ...d.usuarios.map((u) => ({ ...u, fuente: 'Usuario' })),
            ...d.nominas.map((u) => ({ ...u, fuente: 'Nómina' })),
            ...d.vacaciones.map((u) => ({ ...u, fuente: 'Vacaciones' })),
          ]
        : undefined,
      detailColumns: [
        { key: 'fuente', label: 'Fuente' },
        { key: 'id', label: 'Registro' },
        { key: 'usuario_id', label: 'ID persona' },
        { key: 'empleado', label: 'Persona' },
        { key: 'correo', label: 'Correo' },
      ],
      note: 'Una persona puede aportar varios registros. Las cantidades no se suman como total de empleados.',
    },
    {
      ...base,
      id: 'datos-roles',
      title: 'Usuarios por rol',
      description: 'Cantidad de cuentas por tipo de acceso.',
      rows: r.usuarios.porRol.map((g) => ({ ...g })),
      columns: counts,
      details: d?.usuarios,
      detailColumns: USER_COLUMNS,
      groups: r.usuarios.porRol.map((g) => ({
        key: g.name,
        label: g.name,
        matches: (u: ReportRow) => u.rol === g.name,
      })),
    },
    {
      ...base,
      id: 'datos-usuarios',
      title: 'Estado de usuarios y fotografía',
      description:
        'Compara actividad de la cuenta y presencia de una foto. En “Ver datos y personas” elige “Sin foto” para conocer los nombres.',
      rows: [
        { key: 'activos', name: 'Activos', value: r.usuarios.activos },
        { key: 'inactivos', name: 'Inactivos', value: r.usuarios.inactivos },
        { key: 'con-foto', name: 'Con foto', value: r.usuarios.conFoto },
        { key: 'sin-foto', name: 'Sin foto', value: r.usuarios.sinFoto },
      ],
      columns: counts,
      details: d?.usuarios,
      detailColumns: USER_COLUMNS,
      groups: userGroups,
      note: 'Actividad y fotografía son dos clasificaciones independientes. Una cuenta activa también puede estar dentro de “Con foto” o “Sin foto”.',
    },
    {
      ...base,
      id: 'datos-vacaciones-estado',
      title: 'Vacaciones por estado',
      description: 'Cantidad y proporción de solicitudes por respuesta administrativa.',
      kind: 'donut',
      rows: r.vacaciones.porEstado.map((g) => ({
        ...g,
        key: normalizeStatus(g.name),
        name: statusLabel(g.name),
      })),
      columns: counts,
      details: d?.vacaciones,
      detailColumns: VACATION_COLUMNS,
      groups: statusGroups(
        d?.vacaciones || r.vacaciones.porEstado.map((g) => ({ estado: g.name })),
      ),
    },
    {
      ...base,
      id: 'datos-vacaciones-balance',
      title: 'Balance de vacaciones',
      description:
        'Los días y las solicitudes se presentan por separado para conservar sus unidades.',
      kind: 'metrics',
      rows: [
        {
          name: 'Días solicitados',
          value: r.vacaciones.totalDiasSolicitados,
          unitLabel: 'Días acumulados',
        },
        {
          name: 'Promedio por solicitud',
          value: r.vacaciones.promedioDiasSolicitados,
          unitLabel: 'Días por solicitud',
        },
        { name: 'Pendientes', value: r.vacaciones.pendientes, unitLabel: 'Solicitudes' },
        { name: 'Aprobadas', value: r.vacaciones.aprobadas, unitLabel: 'Solicitudes' },
        { name: 'Rechazadas', value: r.vacaciones.rechazadas, unitLabel: 'Solicitudes' },
      ],
      columns: [...counts, { key: 'unitLabel', label: 'Unidad' }],
      details: d?.vacaciones,
      detailColumns: VACATION_COLUMNS,
    },
    {
      ...base,
      id: 'datos-vacaciones-fecha',
      title: 'Solicitudes por fecha de inicio',
      description: 'Cantidad de solicitudes de vacaciones según su fecha de inicio.',
      kind: 'line',
      rows: [...r.vacaciones.porFecha].sort((a, b) => a.fecha.localeCompare(b.fecha)),
      categoryKey: 'fecha',
      series: [{ key: 'solicitudes', label: 'Solicitudes' }],
      columns: [
        { key: 'fecha', label: 'Fecha de inicio' },
        { key: 'solicitudes', label: 'Solicitudes' },
        { key: 'dias', label: 'Días solicitados' },
      ],
      details: d?.vacaciones,
      detailColumns: VACATION_COLUMNS,
      note: 'El gráfico utiliza solicitudes. Los días acumulados están disponibles en la tabla y el PDF, con su unidad independiente.',
    },
    {
      ...base,
      id: 'datos-nomina-componentes',
      title: 'Componentes de nómina',
      description: 'Importes acumulados de base, bonos, deducciones y neto registrado.',
      rows: payRows,
      columns: money,
      series: moneySeries,
      ...payrollDetail,
    },
    {
      ...base,
      id: 'datos-resumen-pagos',
      title: 'Resumen de pagos registrados',
      description:
        'Base más bonos menos deducciones. El neto refleja los registros existentes, con independencia de su estado.',
      rows: payRows,
      columns: money,
      series: moneySeries,
      ...payrollDetail,
      note: 'Un registro pendiente no acredita un pago realizado. Revisa su estado en el listado.',
    },
    {
      ...base,
      id: 'datos-nomina-estado',
      title: 'Nómina por estado',
      description:
        'Conteo de registros por categoría administrativa. Las categorías no representan una evolución temporal.',
      rows: r.nomina.porEstado.map((g) => ({ ...g })),
      columns: counts,
      ...payrollDetail,
      groups: statusGroups(d?.nominas || r.nomina.porEstado.map((g) => ({ estado: g.name }))),
    },
    {
      ...base,
      id: 'datos-composicion-nomina',
      title: 'Composición de la nómina',
      description: 'Los componentes monetarios se comparan en una misma escala de MXN.',
      rows: payRows,
      columns: money,
      series: moneySeries,
      ...payrollDetail,
    },
    {
      ...base,
      id: 'datos-nomina-periodo',
      title: 'Nómina por periodo',
      description:
        'Importes registrados por periodo completo. Los periodos pueden tener distinta duración.',
      kind: 'line',
      rows: [...r.nomina.porPeriodo].sort((a, b) => a.periodo.localeCompare(b.periodo)),
      categoryKey: 'periodo',
      series: [
        { key: 'salarioBase', label: 'Base (MXN)', format: 'money' },
        { key: 'bonos', label: 'Bonos (MXN)', format: 'money' },
        { key: 'deducciones', label: 'Deducciones (MXN)', format: 'money' },
        { key: 'total', label: 'Neto (MXN)', format: 'money' },
      ],
      columns: [
        { key: 'periodo', label: 'Periodo completo' },
        { key: 'salarioBase', label: 'Base', format: 'money' },
        { key: 'bonos', label: 'Bonos', format: 'money' },
        { key: 'deducciones', label: 'Deducciones', format: 'money' },
        { key: 'total', label: 'Neto', format: 'money' },
      ],
      ...payrollDetail,
    },
    {
      ...base,
      id: 'datos-apartados',
      title: 'Información por apartado',
      description: 'Conteos por tipo de registro. Se omiten unidades incompatibles del mismo eje.',
      rows: [
        { name: 'Cuentas de usuario', value: r.usuarios.total },
        { name: 'Registros de nómina', value: r.nomina.totalRegistros },
        { name: 'Solicitudes de vacaciones', value: r.vacaciones.totalSolicitudes },
      ],
      columns: counts,
      details: d
        ? [
            ...d.usuarios.map((u) => ({ ...u, fuente: 'Usuario' })),
            ...d.nominas.map((u) => ({ ...u, fuente: 'Nómina' })),
            ...d.vacaciones.map((u) => ({ ...u, fuente: 'Vacaciones' })),
          ]
        : undefined,
      detailColumns: [
        { key: 'fuente', label: 'Apartado' },
        { key: 'id', label: 'Registro' },
        { key: 'usuario_id', label: 'ID persona' },
        { key: 'empleado', label: 'Persona' },
        { key: 'correo', label: 'Correo' },
      ],
    },
  ];
}
