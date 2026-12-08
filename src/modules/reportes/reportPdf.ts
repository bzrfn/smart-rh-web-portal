import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import { displayCell, type ReportRow, type ReportSpec } from './types';

async function figurePng(element: HTMLElement | null) {
  const original = element?.querySelector('svg');
  if (!original) return null;
  const clone = original.cloneNode(true) as SVGSVGElement;
  const a = [original, ...Array.from(original.querySelectorAll('*'))];
  const b = [clone, ...Array.from(clone.querySelectorAll('*'))];
  a.forEach((node, i) => {
    const cs = getComputedStyle(node);
    for (const key of [
      'fill',
      'stroke',
      'stroke-width',
      'font-family',
      'font-size',
      'font-weight',
      'opacity',
      'text-anchor',
    ])
      (b[i] as SVGElement).style.setProperty(key, cs.getPropertyValue(key));
  });
  const rect = original.getBoundingClientRect();
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(rect.width));
  clone.setAttribute('height', String(rect.height));
  const blob = new Blob([new XMLSerializer().serializeToString(clone)], {
    type: 'image/svg+xml;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = rect.width * 2;
    canvas.height = rect.height * 2;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return { data: canvas.toDataURL('image/png'), width: rect.width, height: rect.height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function buildReportPdf(
  spec: ReportSpec,
  rows: ReportRow[],
  selection: string,
  figure: HTMLElement | null,
) {
  const chart = await figurePng(figure);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
  doc.setProperties({
    title: `SMART RH - ${spec.title}`,
    author: 'SMART RH',
    subject: spec.scope,
    creator: 'SMART RH Reportes',
  });
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();
  const m = 14;
  function heading(text: string, y: number) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor('#0A57A4');
    doc.text(text, m, y);
  }
  heading(spec.title, 40);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor('#334155');
  const description = doc.splitTextToSize(spec.description, w - m * 2);
  doc.text(description, m, 47);
  let y = 47 + description.length * 4;
  const meta = [
    `Consulta: ${new Date(spec.generatedAt).toLocaleString('es-MX')}`,
    `Alcance: ${spec.scope}`,
    `Selección del detalle: ${selection}. Filas incluidas: ${rows.length}.`,
  ];
  for (const line of meta) {
    const lines = doc.splitTextToSize(line, w - m * 2);
    doc.text(lines, m, y + 5);
    y += lines.length * 4 + 1;
  }
  if (spec.note) {
    const lines = doc.splitTextToSize(spec.note, w - m * 2);
    doc.setFontSize(8);
    doc.text(lines, m, y + 5);
    y += lines.length * 3.5 + 3;
  }
  if (chart) {
    const chartH = Math.min(82, (chart.height / chart.width) * (w - m * 2));
    const chartW = (chart.width / chart.height) * chartH;
    doc.addImage(chart.data, 'PNG', (w - chartW) / 2, y + 5, chartW, chartH);
    y += chartH + 13;
  }
  if (y + 36 > h - 18) {
    doc.addPage();
    y = 34;
  }
  heading('Valores de la gráfica completa', y + 6);
  const base = {
    margin: { left: m, right: m, top: 36, bottom: 18 },
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.4,
      textColor: [30, 41, 59] as [number, number, number],
      overflow: 'linebreak' as const,
    },
    headStyles: {
      fillColor: [10, 87, 164] as [number, number, number],
      textColor: 255,
      fontStyle: 'bold' as const,
    },
    alternateRowStyles: { fillColor: [242, 247, 251] as [number, number, number] },
    rowPageBreak: 'avoid' as const,
    showHead: 'everyPage' as const,
  };
  autoTable(doc, {
    ...base,
    startY: y + 10,
    head: [spec.columns.map((c) => c.label)],
    body: spec.rows.map((r) => spec.columns.map((c) => displayCell(r[c.key], c.format))),
  });
  // The complete selected dataset is passed to AutoTable; no pagination slice or top-N truncation.
  if (spec.details !== undefined) {
    const finalY = (doc as any).lastAutoTable?.finalY || 160;
    let detailY = finalY + 16;
    if (detailY + 55 > h - 18) {
      doc.addPage();
      detailY = 40;
    }
    heading(`Detalle nominal: ${selection}`, detailY);
    doc.setFontSize(9);
    doc.setTextColor('#334155');
    const unique = new Set(rows.map((r) => r.usuario_id).filter((v) => v !== undefined));
    doc.text(
      `${rows.length} registros${unique.size ? ` de ${unique.size} personas` : ''}. Misma consulta que la gráfica.`,
      m,
      detailY + 7,
    );
    const columns = spec.detailColumns || spec.columns;
    autoTable(doc, {
      ...base,
      startY: detailY + 13,
      head: [columns.map((c) => c.label)],
      body: rows.map((r) => columns.map((c) => displayCell(r[c.key], c.format))),
      styles: { ...base.styles, fontSize: columns.length > 9 ? 6.5 : 8 },
    });
    if (!rows.length) doc.text('Sin registros en esta selección.', m, detailY + 22);
  } else {
    const fy = (doc as any).lastAutoTable?.finalY || 120;
    doc.setFontSize(8);
    doc.text(
      'Este reporte contiene datos agregados. No incluye un listado nominal de personas.',
      m,
      Math.min(fy + 10, h - 22),
    );
  }
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFillColor('#0A57A4');
    doc.rect(0, 0, w, 28, 'F');
    doc.setFillColor('#0F9F96');
    doc.rect(0, 28, w, 1.4, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(19);
    doc.setTextColor('#FFFFFF');
    doc.text('SMART RH', m, 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text('Gestión de recursos humanos', m, 21);
    doc.text('REPORTE ADMINISTRATIVO', w - m, 16, { align: 'right' });
    doc.setDrawColor('#D9E1EC');
    doc.line(m, h - 13, w - m, h - 13);
    doc.setTextColor('#475569');
    doc.setFontSize(8);
    doc.text(
      'Uso interno. Información de personal. Compartir únicamente con acceso autorizado.',
      m,
      h - 8,
    );
    doc.text(`${p} / ${pages}`, w - m, h - 8, { align: 'right' });
  }
  return doc;
}
export async function downloadReportPdf(
  spec: ReportSpec,
  rows: ReportRow[],
  selection: string,
  figure: HTMLElement | null,
) {
  const doc = await buildReportPdf(spec, rows, selection, figure);
  doc.save(`SMART_RH_${spec.id}_${new Date().toISOString().slice(0, 10)}.pdf`);
}
