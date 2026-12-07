import { useEffect, useRef, useState } from 'react';
import TerminalQrCode from './TerminalQrCode';
import './terminalKiosk.css';

type Props = {
  theme: 'light' | 'dark';
  timeText: string;
  dateText: string;
  dataUrl: string;
  expiresAt: number | null;
  loading: boolean;
  error: string;
  onRenew: () => void;
  onBack: () => void;
};

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type FullscreenSurface = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

export default function TerminalKiosk({ theme, timeText, dateText, dataUrl, expiresAt, loading, error, onRenew, onBack }: Props) {
  const surface = useRef<HTMLElement>(null);
  const changingFullscreen = useRef(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenPending, setFullscreenPending] = useState(false);
  const [fullscreenError, setFullscreenError] = useState('');

  useEffect(() => {
    const doc = document as FullscreenDocument;
    const sync = () => setFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    sync();
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('webkitfullscreenchange', sync);
    };
  }, []);

  async function toggleFullscreen() {
    if (changingFullscreen.current) return;
    changingFullscreen.current = true;
    setFullscreenPending(true);
    setFullscreenError('');
    const doc = document as FullscreenDocument;
    const target = surface.current as FullscreenSurface | null;
    try {
      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        if (doc.exitFullscreen) await doc.exitFullscreen();
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
        else throw new Error('Fullscreen unavailable');
      } else if (target?.requestFullscreen) {
        await target.requestFullscreen();
      } else if (target?.webkitRequestFullscreen) {
        await target.webkitRequestFullscreen();
      } else {
        throw new Error('Fullscreen unavailable');
      }
      setFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    } catch {
      setFullscreenError('No se pudo cambiar a pantalla completa. Puedes seguir usando la terminal en esta ventana.');
    } finally {
      changingFullscreen.current = false;
      setFullscreenPending(false);
    }
  }

  const fullscreenLabel = fullscreen ? 'Salir de pantalla completa' : 'Pantalla completa';
  return (
    <main ref={surface} className="terminal-kiosk" data-terminal-theme={theme}>
      <header className="terminal-kiosk-header">
        <div className="terminal-kiosk-header-start">
          <button type="button" className="terminal-kiosk-icon-button terminal-kiosk-back" onClick={onBack}
            title="Volver al selector" aria-label="Volver al selector">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
              <path d="m12 5-7 7 7 7M5 12h14" />
            </svg>
          </button>
          <div className="terminal-kiosk-brand">
            <span className="terminal-kiosk-logo" aria-hidden="true">RH</span>
            <div><h1>SMART RH</h1><p>Control de asistencia</p></div>
          </div>
        </div>
        <div className="terminal-kiosk-header-actions">
          <div className="terminal-kiosk-clock">
            <time aria-label="Hora">{timeText}</time>
            <span aria-label="Fecha">{dateText}</span>
          </div>
          <button type="button" className="terminal-kiosk-icon-button terminal-kiosk-fullscreen" onClick={() => void toggleFullscreen()}
            title={fullscreenLabel} aria-label={fullscreenLabel} aria-pressed={fullscreen}
            disabled={fullscreenPending} aria-busy={fullscreenPending}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
              <path d={fullscreen
                ? 'M8 3v5H3m18 0h-5V3M3 16h5v5m8 0v-5h5'
                : 'M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5'} />
            </svg>
          </button>
        </div>
      </header>

      {(error || fullscreenError) && <div className="terminal-kiosk-error" role="alert">{error || fullscreenError}</div>}

      <section className="terminal-kiosk-content" aria-label="Terminal de asistencia">
        <header className="terminal-kiosk-heading">
          <h2>Registra tu asistencia</h2>
          <p>Abre SMART RH en tu teléfono y escanea el código.</p>
        </header>
        <TerminalQrCode dataUrl={dataUrl} expiresAt={expiresAt} loading={loading} />
        <button type="button" className="terminal-kiosk-renew" onClick={onRenew}
          disabled={loading} aria-busy={loading} aria-label="Renovar QR">
          {loading ? 'Renovando…' : 'Renovar QR'}
        </button>
      </section>
    </main>
  );
}
