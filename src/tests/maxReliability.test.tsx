import React from 'react';
import { jest } from '@jest/globals';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AsistenteSmartRh from '../modules/chatbot/AsistenteSmartRh';
import { api } from '../services/api';
import { AuthProvider } from '../app/auth/AuthContext';
import { prepareMaxRequest, verifiedMaxResponse, readMaxSessions, redactMaxMessage } from '../modules/chatbot/max.transport';

const answer = (extra: any = {}) => ({ data: { ok: true, respuesta: { respuesta: 'Respuesta comprobada.', intent: 'orientacion', categoria: 'Ayuda', titulo: 'Ayuda', pasos: [], acciones: [], sugerencias: [], ...extra } } });
function mount() {
  localStorage.setItem('rrhh_auth', JSON.stringify({ token: 'fixture-only', user: { id: 1, role: 'admin' } }));
  return render(<MemoryRouter><AuthProvider><AsistenteSmartRh /></AuthProvider></MemoryRouter>);
}
async function open() { const button = screen.getByRole('button', { name: /Abrir Max/ }); button.focus(); fireEvent.keyDown(button, { key: 'Enter' }); return screen.findByRole('textbox', { name: 'Mensaje para Max' }); }
const submit = (text: string) => { fireEvent.change(screen.getByRole('textbox', { name: 'Mensaje para Max' }), { target: { value: text } }); fireEvent.click(screen.getByRole('button', { name: 'Enviar mensaje a Max' })); };

describe('Max: límites de transporte y recuperación del portal', () => {
  beforeEach(() => { localStorage.clear(); HTMLElement.prototype.scrollTo = jest.fn(); jest.spyOn(api, 'get').mockResolvedValue({ data: { sugerencias: [] } }); });
  afterEach(() => { cleanup(); jest.restoreAllMocks(); });
  it('conserva confirmación e identificador incluso al reintentar desde el formulario', () => {
    const id = jest.fn(() => 'same');
    const first = prepareMaxRequest(null, 'chat', 'Sí, crear el ticket', true, id);
    const retry = prepareMaxRequest(first, 'chat', 'Sí, crear el ticket', false, id);
    expect(retry).toBe(first); expect(retry.confirmTicket).toBe(true); expect(id).toHaveBeenCalledTimes(1);
    expect(prepareMaxRequest(first, 'another', 'Sí, crear el ticket', false, () => 'new').id).toBe('new');
  });
  it('descarta acciones externas y convierte listas inválidas en listas vacías', () => {
    const r = verifiedMaxResponse(answer({ pasos: {}, sugerencias: 'no es una lista', acciones: [null, { label: 'Ataque', target: '//otro.example', scope: 'web' }, { label: 'Inválido', target: 'javascript:alert(1)', scope: 'web' }, { label: 'Reporte', target: '/portal/etl', scope: 'web' }] }).data);
    expect(r.pasos).toEqual([]); expect(r.sugerencias).toEqual([]); expect(r.acciones).toEqual([{ label: 'Reporte', target: '/portal/etl', scope: 'web' }]);
  });
  it('valida caducidad y forma del historial antes de abrirlo', () => {
    const now = Date.now();
    const valid = { id: 'valid', title: 'Ejemplo', savedAt: now, messages: [{ id: 'm', author: 'assistant', text: 'Hola', response: { respuesta: 'Hola', pasos: 'corrupto' } }] };
    const sessions = readMaxSessions({ sessions: [null, valid, { ...valid, id: 'old', savedAt: now - 8 * 86400000 }, { ...valid, id: 'future', savedAt: now + 86400000 }, { ...valid, id: 'broken', messages: null }] }, now);
    expect(sessions).toHaveLength(1); expect(sessions[0].messages[0].response.pasos).toEqual([]);
  });
  it('omite credenciales explícitas antes de almacenarlas o enviarlas sin cambiar el diagnóstico', () => {
    expect(redactMaxMessage('Mi contraseña: "fixture-value-123"')).not.toContain('fixture-value-123');
    expect(redactMaxMessage('Mi contraseña es incorrecta')).toBe('Mi contraseña es incorrecta');
    const r = verifiedMaxResponse(answer({ privateCredential: 'not-for-the-ui' }).data);
    expect(r).not.toHaveProperty('privateCredential');
  });
  it('muestra todos los pasos recibidos y cierra con Escape devolviendo el foco', async () => {
    jest.spyOn(api, 'post').mockResolvedValue(answer({ pasos: ['Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco', 'Seis'] }));
    mount(); const trigger = screen.getByRole('button', { name: /Abrir Max/ }); await open(); submit('Ayuda');
    await screen.findByText('Seis'); expect(screen.getByRole('dialog', { name: 'Chat con Max' })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Chat con Max' })).not.toBeInTheDocument());
    expect(document.activeElement).toBe(trigger);
  });
  it('no pierde la conversación cuando el almacenamiento local no permite guardar', async () => {
    mount(); jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Quota exceeded'); });
    jest.spyOn(api, 'post').mockResolvedValue(answer());
    await open(); submit('Ayuda'); await screen.findByText('Respuesta comprobada.');
  });
  it('reintenta una confirmación fallida conservando el mismo contrato de solicitud', async () => {
    const post = jest.spyOn(api, 'post').mockResolvedValueOnce(answer({ intent: 'ticket_borrador_listo', puede_crear_ticket: true }))
      .mockRejectedValueOnce(new Error('Sin conexión'))
      .mockResolvedValueOnce({ data: { ok: true, respuesta: { respuesta: 'Creé el ticket con folio 6ac3e3c9b0f9047825cd714a.', intent: 'ticket_creado' }, ticket: { _id: '6ac3e3c9b0f9047825cd714a', estado: 'abierto' } } });
    mount(); await open(); submit('Crear un ticket');
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar creación del ticket' }));
    await screen.findByText('Sin conexión'); fireEvent.click(screen.getByRole('button', { name: 'Enviar mensaje a Max' }));
    await screen.findByText(/Creé el ticket con folio/);
    const first = post.mock.calls[1][1] as any, retry = post.mock.calls[2][1] as any;
    expect(first.solicitud_id).toBe(retry.solicitud_id); expect(retry.crear_ticket).toBe(true);
    expect(post.mock.calls[2][2]).toEqual({ timeout: 30000 });
  });
});
