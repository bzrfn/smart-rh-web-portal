import { useLayoutEffect, useRef, useState } from 'react';

export const QR_CYCLE_MS = 20_000;

export function qrTimeRemaining(expiresAt: number | null, now: number) {
  return expiresAt === null ? 0 : Math.max(0, Math.min(QR_CYCLE_MS, expiresAt - now));
}

type Props = {
  dataUrl: string;
  expiresAt: number | null;
  loading: boolean;
};

export default function TerminalQrCode({ dataUrl, expiresAt, loading }: Props) {
  const bar = useRef<HTMLSpanElement>(null);
  const [seconds, setSeconds] = useState(0);

  useLayoutEffect(() => {
    let frame = 0;
    let previousSecond = -1;
    const duration = qrTimeRemaining(expiresAt, Date.now());
    const deadline = performance.now() + duration;
    const expiryTimer = window.setTimeout(() => {
      cancelAnimationFrame(frame);
      if (bar.current) bar.current.style.transform = 'scaleX(0)';
      previousSecond = 0;
      setSeconds(0);
    }, duration);

    const update = () => {
      // Monotonic time prevents the countdown increasing if the device clock moves back.
      const remaining = Math.max(0, Math.min(deadline - performance.now(), qrTimeRemaining(expiresAt, Date.now())));
      if (bar.current) bar.current.style.transform = `scaleX(${remaining / QR_CYCLE_MS})`;
      const nextSecond = Math.ceil(remaining / 1000);
      if (nextSecond !== previousSecond) {
        previousSecond = nextSecond;
        setSeconds(nextSecond);
      }
      if (remaining > 0) frame = requestAnimationFrame(update);
    };

    const resume = () => {
      cancelAnimationFrame(frame);
      update();
    };

    update();
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('focus', resume);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(expiryTimer);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('focus', resume);
    };
  }, [expiresAt]);

  const usable = Boolean(dataUrl && expiresAt && seconds > 0);

  return (
    <>
      <div className="terminal-kiosk-code-space">
        <div className="terminal-kiosk-code-frame">
          {usable ? (
            <img src={dataUrl} alt="Código QR de asistencia SMART RH" />
          ) : (
            <div className="terminal-kiosk-placeholder" role="status">
              {loading ? 'Actualizando código…' : 'Código no disponible'}
            </div>
          )}
        </div>
      </div>
      <div className="terminal-kiosk-countdown">
        <div className="terminal-kiosk-countdown-copy">
          <span>Se renueva en</span>
          <output role="timer" aria-live="off" aria-label="Vigencia del QR">00:{String(seconds).padStart(2, '0')}</output>
        </div>
        <div className="terminal-kiosk-progress" role="progressbar" aria-label="Tiempo restante del QR"
          aria-valuemin={0} aria-valuemax={20} aria-valuenow={seconds}>
          <span ref={bar} />
        </div>
      </div>
    </>
  );
}
