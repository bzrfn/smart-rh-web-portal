import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import TerminalAttendance from '../modules/terminal/TerminalAttendance';
import AdminDestination from '../modules/terminal/AdminDestination';
import { AuthProvider } from '../app/auth/AuthContext';
import { clearTerminalSessionMemory, getTerminalSessionMemory, setTerminalSessionMemory } from '../services/terminalSessionMemory';

test('the terminal arrow returns to the selector, cancels QR loading and removes only terminal credentials', async () => {
  const originalFetch = globalThis.fetch;
  let requestSignal: AbortSignal | null = null;
  globalThis.fetch = ((_url: unknown, init: RequestInit) => {
    requestSignal = init.signal as AbortSignal;
    return new Promise<Response>((_resolve, reject) => {
      requestSignal!.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    });
  }) as typeof fetch;
  setTerminalSessionMemory({ token: 'test-terminal-token', terminalId: 'test-terminal', source: 'admin-direct' });
  const adminSession = JSON.stringify({ token: 'test-admin-token', user: {
    id: 1, nombre: 'Evaluador', apellido: 'Prueba', role: 'admin', correo: 'brandonbernal413@gmail.com',
  } });
  localStorage.setItem('rrhh_auth', adminSession);
  try {
    const view = render(
      <MemoryRouter initialEntries={['/terminal']}>
        <AuthProvider>
          <Routes>
            <Route path="/terminal" element={<TerminalAttendance />} />
            <Route path="/admin/destino" element={<AdminDestination />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Volver al selector' }));
    expect(await screen.findByRole('heading', { name: '¿A dónde quieres ingresar?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Portal administrativo/ })).toBeEnabled();
    expect(screen.getByRole('button', { name: /Terminal QR de asistencia/ })).toBeEnabled();
    expect(getTerminalSessionMemory()).toBeNull();
    expect(requestSignal).not.toBeNull();
    expect((requestSignal as unknown as AbortSignal).aborted).toBe(true);
    expect(localStorage.getItem('rrhh_auth')).toBe(adminSession);
    view.unmount();
  } finally {
    globalThis.fetch = originalFetch;
    clearTerminalSessionMemory();
    localStorage.removeItem('rrhh_auth');
  }
});
