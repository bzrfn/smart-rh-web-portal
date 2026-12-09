import { api } from '../../services/api';
import { MAX_PHOTO_PDF_TARGETS } from './max.transport';

export async function downloadMissingPhotoPdf(target: string, signal: AbortSignal) {
  if (!MAX_PHOTO_PDF_TARGETS.has(target)) throw new Error('El reporte solicitado no es válido.');
  const [, estado, rol] = target.split(':');
  const response = await api.get(`/chatbot/reportes/personas-sin-foto.pdf?estado=${estado}&rol=${rol}`, {
    responseType: 'blob', timeout: 30000, signal,
  });
  const contentType = String(response.headers?.['content-type'] || '').split(';')[0].trim().toLowerCase();
  const pdf = response.data;
  if (signal.aborted) throw new Error('Descarga cancelada.');
  if (contentType !== 'application/pdf' || !(pdf instanceof Blob) || pdf.size < 5 || pdf.size > 8 * 1024 * 1024) {
    throw new Error('No pude confirmar el PDF. Reintenta la descarga.');
  }
  const signature = new Uint8Array(await pdf.slice(0, 5).arrayBuffer());
  if (signal.aborted) throw new Error('Descarga cancelada.');
  if (String.fromCharCode(...signature) !== '%PDF-') throw new Error('El servicio no entregó un PDF válido.');
  const url = URL.createObjectURL(pdf);
  const anchor = document.createElement('a');
  try {
    anchor.href = url;
    anchor.download = `SMART_RH_personas_sin_foto_${estado}_${rol}_${new Date().toISOString().slice(0, 10)}.pdf`;
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
