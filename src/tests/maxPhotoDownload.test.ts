import { jest } from '@jest/globals';
import { Blob as NodeBlob } from 'node:buffer';
import { api } from '../services/api';
import { downloadMissingPhotoPdf } from '../modules/chatbot/max.photo-download';
import { MAX_PHOTO_PDF_TARGETS, verifiedMaxResponse } from '../modules/chatbot/max.transport';

const target = 'MaxPersonasSinFotoPDF:activos:empleados';
const originalBlob = globalThis.Blob;
describe('Max: descarga autenticada y validada de personas sin foto', () => {
  let click: ReturnType<typeof jest.spyOn>;
  beforeEach(() => {
    Object.assign(globalThis, { Blob: NodeBlob });
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: jest.fn(() => 'blob:test-only') });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: jest.fn() });
    click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });
  afterEach(() => { jest.restoreAllMocks(); Object.assign(globalThis, { Blob: originalBlob }); });
  it('admite exactamente los seis filtros y retira acciones arbitrarias', () => {
    expect(MAX_PHOTO_PDF_TARGETS.size).toBe(6);
    const data = verifiedMaxResponse({ ok: true, respuesta: { respuesta: 'Consulta actual', acciones: [
      { label: 'PDF', target, scope: 'web' }, { label: 'PDF falso', target: target + ':otro', scope: 'web' },
      { label: 'Externo', target: 'https://example.invalid/personas', scope: 'web' },
    ] } });
    expect(data.acciones).toEqual([{ label: 'PDF', target, scope: 'web' }]);
  });
  it('consulta con el filtro exacto, valida el PDF y no deja enlaces en la página', async () => {
    const get = jest.spyOn(api, 'get').mockResolvedValue({ data: new NodeBlob(['%PDF-1.7\nfixture']), headers: { 'content-type': 'application/pdf; charset=binary' } });
    const signal = new AbortController().signal;
    await downloadMissingPhotoPdf(target, signal);
    expect(get).toHaveBeenCalledWith('/chatbot/reportes/personas-sin-foto.pdf?estado=activos&rol=empleados', expect.objectContaining({ responseType: 'blob', timeout: 30000, signal }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(document.querySelectorAll('a[download]')).toHaveLength(0);
  });
  it.each([
    { type: 'text/html', body: '%PDF-fixture' },
    { type: 'application/pdf', body: '<html>Error</html>' },
    { type: 'application/pdf', body: '' },
  ])('no descarga una respuesta inválida: $type / $body', async ({ type, body }) => {
    jest.spyOn(api, 'get').mockResolvedValue({ data: new NodeBlob([body]), headers: { 'content-type': type } });
    await expect(downloadMissingPhotoPdf(target, new AbortController().signal)).rejects.toThrow();
    expect(click).not.toHaveBeenCalled();
  });
  it('rechaza un destino no permitido antes de solicitar datos', async () => {
    const get = jest.spyOn(api, 'get');
    await expect(downloadMissingPhotoPdf('MaxPersonasSinFotoPDF:todos:admin', new AbortController().signal)).rejects.toThrow();
    expect(get).not.toHaveBeenCalled();
  });
  it('cancela sin descargar al cerrar sesión durante la solicitud', async () => {
    const controller = new AbortController();
    jest.spyOn(api, 'get').mockImplementation(async () => { controller.abort(); return { data: new NodeBlob(['%PDF-fixture']), headers: { 'content-type': 'application/pdf' } }; });
    await expect(downloadMissingPhotoPdf(target, controller.signal)).rejects.toThrow('cancelada');
    expect(click).not.toHaveBeenCalled();
  });
});
