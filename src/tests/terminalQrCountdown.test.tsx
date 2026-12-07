import { act, render, screen } from '@testing-library/react';
import { jest } from '@jest/globals';
import TerminalQrCode, { QR_CYCLE_MS, qrTimeRemaining } from '../modules/terminal/TerminalQrCode';

const dataUrl = 'data:image/png;base64,VEVTVA==';

describe('QR terminal countdown', () => {
  beforeEach(() => { jest.useFakeTimers(); jest.setSystemTime(new Date('2026-12-07T20:00:00Z')); });
  afterEach(() => { jest.useRealTimers(); });

  test('caps a future expiry at 20 seconds and preserves an earlier server expiry', () => {
    expect(qrTimeRemaining(Date.now() + 20_900, Date.now())).toBe(QR_CYCLE_MS);
    expect(qrTimeRemaining(Date.now() + 4_200, Date.now())).toBe(4_200);
    expect(qrTimeRemaining(Date.now() - 1, Date.now())).toBe(0);
    expect(qrTimeRemaining(null, Date.now())).toBe(0);
  });

  test('each of four complete cycles starts at 20, reaches zero and never displays 21', () => {
    const view = render(<TerminalQrCode dataUrl={dataUrl} expiresAt={Date.now() + QR_CYCLE_MS} loading={false} />);
    for (let cycle = 0; cycle < 4; cycle++) {
      if (cycle) view.rerender(<TerminalQrCode dataUrl={dataUrl} expiresAt={Date.now() + QR_CYCLE_MS} loading={false} />);
      expect(screen.getByLabelText('Vigencia del QR')).toHaveTextContent('00:20');
      for (let second = 19; second >= 0; second--) {
        act(() => { jest.advanceTimersByTime(1000); });
        const displayed = Number(screen.getByLabelText('Vigencia del QR').textContent?.slice(3));
        expect(displayed).toBeLessThanOrEqual(20);
        expect(displayed).toBeLessThanOrEqual(second + 1); // RAF may follow the boundary by <16ms.
      }
      expect(screen.getByLabelText('Vigencia del QR')).toHaveTextContent('00:00');
      expect(screen.queryByRole('img')).toBeNull();
    }
  });

  test('the progress changes within the same second instead of waiting for integer steps', () => {
    const view = render(<TerminalQrCode dataUrl={dataUrl} expiresAt={Date.now() + QR_CYCLE_MS} loading={false} />);
    const bar = view.container.querySelector('.terminal-kiosk-progress > span') as HTMLElement;
    act(() => { jest.advanceTimersByTime(100); });
    const first = bar.style.transform;
    act(() => { jest.advanceTimersByTime(100); });
    expect(bar.style.transform).not.toBe(first);
    expect(screen.getByLabelText('Vigencia del QR')).toHaveTextContent('00:20');
    expect(bar.style.transform).not.toBe('scaleX(1)');
  });

  test('does not add seconds when the device clock moves backwards', () => {
    render(<TerminalQrCode dataUrl={dataUrl} expiresAt={Date.now() + QR_CYCLE_MS} loading={false} />);
    act(() => { jest.advanceTimersByTime(5000); });
    act(() => { jest.setSystemTime(Date.now() - 60_000); jest.advanceTimersByTime(1000); });
    expect(Number(screen.getByLabelText('Vigencia del QR').textContent?.slice(3))).toBeLessThanOrEqual(15);
  });

  test('respects short server validity and hides the expired QR while a replacement loads', () => {
    render(<TerminalQrCode dataUrl={dataUrl} expiresAt={Date.now() + 4000} loading />);
    expect(screen.getByLabelText('Vigencia del QR')).toHaveTextContent('00:04');
    act(() => { jest.advanceTimersByTime(4000); });
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Actualizando código');
  });

  test('returning to the tab clears a QR that expired while hidden', () => {
    render(<TerminalQrCode dataUrl={dataUrl} expiresAt={Date.now() + QR_CYCLE_MS} loading={false} />);
    act(() => { jest.setSystemTime(Date.now() + 60_000); document.dispatchEvent(new Event('visibilitychange')); });
    expect(screen.getByLabelText('Vigencia del QR')).toHaveTextContent('00:00');
    expect(screen.queryByRole('img')).toBeNull();
  });

  test('cleans up the animation frame on unmount', () => {
    const view = render(<TerminalQrCode dataUrl={dataUrl} expiresAt={Date.now() + QR_CYCLE_MS} loading={false} />);
    expect(jest.getTimerCount()).toBe(2);
    view.unmount();
    expect(jest.getTimerCount()).toBe(0);
  });
});
