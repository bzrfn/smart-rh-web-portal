import { fireEvent, render, screen } from '@testing-library/react';
import { jest } from '@jest/globals';
import TerminalKiosk from '../modules/terminal/TerminalKiosk';

function props() {
  return { theme: 'light' as const, timeText: '03:08 p.m.', dateText: 'lunes, 07 de diciembre de 2026',
    dataUrl: 'data:image/png;base64,VEVTVA==', expiresAt: Date.now() + 20_000,
    loading: false, error: '', onRenew: jest.fn() };
}

describe('iPad QR kiosk', () => {
  test('offers only the Renew QR button in the active view', () => {
    render(<TerminalKiosk {...props()} />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Renovar QR' })).toBeEnabled();
    expect(screen.queryByText('Opciones')).toBeNull();
    expect(screen.queryByText('Volver al selector')).toBeNull();
  });

  test('renew is a direct action and cannot submit a second request while loading', () => {
    const values = props();
    const view = render(<TerminalKiosk {...values} />);
    fireEvent.click(screen.getByRole('button', { name: 'Renovar QR' }));
    expect(values.onRenew).toHaveBeenCalledTimes(1);
    view.rerender(<TerminalKiosk {...values} loading />);
    fireEvent.click(screen.getByRole('button', { name: 'Renovar QR' }));
    expect(values.onRenew).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button')).toBeDisabled();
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
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  test('shows a connection error without adding other controls', () => {
    render(<TerminalKiosk {...props()} error="No fue posible renovar el código." />);
    expect(screen.getByRole('alert')).toHaveTextContent('No fue posible renovar');
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });
});
