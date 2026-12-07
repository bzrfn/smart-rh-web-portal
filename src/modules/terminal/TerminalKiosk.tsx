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
};

export default function TerminalKiosk({ theme, timeText, dateText, dataUrl, expiresAt, loading, error, onRenew }: Props) {
  return (
    <main className="terminal-kiosk" data-terminal-theme={theme}>
      <header className="terminal-kiosk-header">
        <div className="terminal-kiosk-brand">
          <span className="terminal-kiosk-logo" aria-hidden="true">RH</span>
          <div><h1>SMART RH</h1><p>Control de asistencia</p></div>
        </div>
        <div className="terminal-kiosk-clock">
          <time aria-label="Hora">{timeText}</time>
          <span aria-label="Fecha">{dateText}</span>
        </div>
      </header>

      {error && <div className="terminal-kiosk-error" role="alert">{error}</div>}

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
