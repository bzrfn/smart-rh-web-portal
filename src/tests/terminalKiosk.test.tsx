import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { jest } from '@jest/globals';
import TerminalKiosk from '../modules/terminal/TerminalKiosk';

const savedProperties = [
  [HTMLElement.prototype, 'requestFullscreen'], [HTMLElement.prototype, 'webkitRequestFullscreen'],
  [document, 'exitFullscreen'], [document, 'webkitExitFullscreen'],
  [document, 'fullscreenElement'], [document, 'webkitFullscreenElement'],
].map(([target, name]) => ({ target: target as object, name: name as string,
  descriptor: Object.getOwnPropertyDescriptor(target, name as string) }));

afterEach(() => {
  for (const { target, name, descriptor } of savedProperties) {
    if (descriptor) Object.defineProperty(target, name, descriptor);
    else Reflect.deleteProperty(target, name);
  }
});

function fullscreenApi(legacy = false) {
  let current: Element | null = null;
  const eventName = legacy ? 'webkitfullscreenchange' : 'fullscreenchange';
  const change = (element: Element | null) => { current = element; fireEvent(document, new Event(eventName)); };
  Object.defineProperty(document, legacy ? 'webkitFullscreenElement' : 'fullscreenElement',
    { configurable: true, get: () => current });
  const request = jest.fn(() => { change(screen.getByRole('main')); return Promise.resolve(); });
  const exit = jest.fn(() => { change(null); return Promise.resolve(); });
  Object.defineProperty(HTMLElement.prototype, legacy ? 'webkitRequestFullscreen' : 'requestFullscreen',
    { configurable: true, value: request });
  Object.defineProperty(document, legacy ? 'webkitExitFullscreen' : 'exitFullscreen',
    { configurable: true, value: exit });
  return { request, exit, change };
}

function props() {
  return { theme: 'light' as const, timeText: '03:08 p.m.', dateText: 'lunes, 07 de diciembre de 2026',
    dataUrl: 'data:image/png;base64,VEVTVA==', expiresAt: Date.now() + 20_000,
    loading: false, error: '', onRenew: jest.fn(), onBack: jest.fn() };
}

describe('iPad QR kiosk', () => {
  test('keeps Renew QR prominent with discreet back and fullscreen controls', () => {
    render(<TerminalKiosk {...props()} />);
    expect(screen.getAllByRole('button')).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Renovar QR' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Pantalla completa' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByText('Opciones')).toBeNull();
    expect(screen.getByRole('button', { name: 'Volver al selector' })).toBeEnabled();
  });

  test('renew is a direct action and cannot submit a second request while loading', () => {
    const values = props();
    const view = render(<TerminalKiosk {...values} />);
    fireEvent.click(screen.getByRole('button', { name: 'Renovar QR' }));
    expect(values.onRenew).toHaveBeenCalledTimes(1);
    view.rerender(<TerminalKiosk {...values} loading />);
    fireEvent.click(screen.getByRole('button', { name: 'Renovar QR' }));
    expect(values.onRenew).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Renovar QR' })).toBeDisabled();
  });

  test('does not share the authorization class that applies the legacy fullscreen grid', () => {
    render(<TerminalKiosk {...props()} />);
    expect(screen.getByRole('main')).toHaveClass('terminal-kiosk');
    expect(screen.getByRole('main')).not.toHaveClass('terminal-experience');
  });

  test('retains the QR and countdown when the system theme changes', () => {
    const values = props();
    const view = render(<TerminalKiosk {...values} />);
    view.rerender(<TerminalKiosk {...values} theme="dark" />);
    expect(screen.getByRole('main')).toHaveAttribute('data-terminal-theme', 'dark');
    expect(screen.getByRole('img')).toBeInTheDocument();
    expect(screen.getByRole('timer')).toHaveTextContent('00:20');
    expect(screen.getAllByRole('button')).toHaveLength(3);
  });

  test('shows a connection error without adding other controls', () => {
    render(<TerminalKiosk {...props()} error="No fue posible renovar el código." />);
    expect(screen.getByRole('alert')).toHaveTextContent('No fue posible renovar');
    expect(screen.getAllByRole('button')).toHaveLength(3);
  });

  test('the back arrow remains usable while a QR is loading and calls only the return action', () => {
    const values = props();
    render(<TerminalKiosk {...values} loading />);
    fireEvent.click(screen.getByRole('button', { name: 'Volver al selector' }));
    expect(values.onBack).toHaveBeenCalledTimes(1);
    expect(values.onRenew).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Renovar QR' })).toBeDisabled();
  });

  test('enters the terminal fullscreen and exits using the same button', async () => {
    const api = fullscreenApi();
    render(<TerminalKiosk {...props()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pantalla completa' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salir de pantalla completa' })).toBeEnabled());
    expect(api.request).toHaveBeenCalledTimes(1);
    expect(api.request.mock.contexts[0]).toBe(screen.getByRole('main'));
    expect(screen.getByRole('button', { name: 'Salir de pantalla completa' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Salir de pantalla completa' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Pantalla completa' })).toBeEnabled());
    expect(api.exit).toHaveBeenCalledTimes(1);
  });

  test('updates its label when fullscreen is closed by the browser', async () => {
    const api = fullscreenApi();
    render(<TerminalKiosk {...props()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pantalla completa' }));
    await screen.findByRole('button', { name: 'Salir de pantalla completa' });
    act(() => api.change(null));
    expect(screen.getByRole('button', { name: 'Pantalla completa' })).toHaveAttribute('aria-pressed', 'false');
  });

  test('uses the prefixed WebKit fullscreen API when the standard API is unavailable', async () => {
    Reflect.deleteProperty(HTMLElement.prototype, 'requestFullscreen');
    const api = fullscreenApi(true);
    render(<TerminalKiosk {...props()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pantalla completa' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salir de pantalla completa' })).toBeEnabled());
    expect(api.request).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Salir de pantalla completa' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Pantalla completa' })).toBeEnabled());
    expect(api.exit).toHaveBeenCalledTimes(1);
  });

  test('keeps the QR and renew action available when a browser rejects fullscreen', async () => {
    const api = fullscreenApi();
    api.request.mockRejectedValueOnce(new Error('Not allowed'));
    const values = props();
    render(<TerminalKiosk {...values} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pantalla completa' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Puedes seguir usando la terminal');
    expect(screen.getByRole('button', { name: 'Pantalla completa' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('img')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Renovar QR' }));
    expect(values.onRenew).toHaveBeenCalledTimes(1);
  });

  test('handles browsers without a fullscreen API without hiding the QR', async () => {
    Reflect.deleteProperty(HTMLElement.prototype, 'requestFullscreen');
    Reflect.deleteProperty(HTMLElement.prototype, 'webkitRequestFullscreen');
    render(<TerminalKiosk {...props()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pantalla completa' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cambiar');
    expect(screen.getByRole('img')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Renovar QR' })).toBeEnabled();
  });
});
