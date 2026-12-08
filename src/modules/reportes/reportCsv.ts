import { displayCell, type ReportColumn, type ReportRow } from './types';

export function csvCell(value: string) {
  const safe = /^[\s]*[=+@\-]/.test(value) ? "'" + value : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function downloadReportCsv(rows: ReportRow[], columns: ReportColumn[], filename: string) {
  const csv = [
    columns.map((c) => csvCell(c.label)).join(','),
    ...rows.map((r) => columns.map((c) => csvCell(displayCell(r[c.key], c.format))).join(',')),
  ].join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
