import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  useNavigate,
} from 'react-router-dom';

import {
  clearTerminalSessionMemory,
  getTerminalSessionMemory,
  setTerminalSessionMemory,
} from '../../services/terminalSessionMemory';

import SmartRhIcon from '../../components/SmartRhIcon';

import {
  useTerminalTheme,
} from './terminalTheme';

import './terminalExperience.css';
import './terminalKiosk.css';
import TerminalQrCode, { QR_CYCLE_MS } from './TerminalQrCode';


const viteEnv =
  import.meta.env ??
  {};

const API_BASE_URL =
  String(
    viteEnv.VITE_API_URL ??
    'http://localhost:4000'
  )
    .trim()
    .replace(
      /\/+$/,
      ''
    );

const DEFAULT_TERMINAL_ID =
  'terminal-asistencia-01';



type AccessStatus =
  | 'idle'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'expired';


type JsonObject = {
  [key:
    string]:
    unknown;
};


async function responseJson(
  response:
    Response
): Promise<JsonObject> {
  const text =
    await response.text();

  if (!text) {
    return {};
  }

  try {
    return JSON.parse(
      text
    ) as JsonObject;
  } catch {
    return {
      message:
        text,
    };
  }
}


function messageFrom(
  value:
    JsonObject,
  fallback:
    string
) {
  return String(
    value.message ??
    value.error ??
    fallback
  );
}


function parseDateTime(
  value:
    unknown
): number | null {
  if (!value) {
    return null;
  }

  const date =
    new Date(
      String(
        value
      )
    );

  const time =
    date.getTime();

  return Number.isFinite(
    time
  )
    ? time
    : null;
}


function countdown(
  milliseconds:
    number
) {
  const total =
    Math.max(
      0,
      Math.ceil(
        milliseconds /
        1000
      )
    );

  const minutes =
    Math.floor(
      total /
      60
    );

  const seconds =
    total %
    60;

  return `${String(
    minutes
  ).padStart(
    2,
    '0'
  )}:${String(
    seconds
  ).padStart(
    2,
    '0'
  )}`;
}


function jwtExpiry(
  token:
    string
): number | null {
  try {
    const encoded =
      token.split(
        '.'
      )[1];

    if (!encoded) {
      return null;
    }

    let normalized =
      encoded
        .replace(
          /-/g,
          '+'
        )
        .replace(
          /_/g,
          '/'
        );

    while (
      normalized.length %
        4 !==
      0
    ) {
      normalized +=
        '=';
    }

    const payload =
      JSON.parse(
        window.atob(
          normalized
        )
      ) as {
        exp?:
          number;
      };

    if (
      typeof payload.exp !==
      'number'
    ) {
      return null;
    }

    return (
      payload.exp *
      1000
    );

  } catch {
    return null;
  }
}


export default function TerminalAttendance() {
  const navigate =
    useNavigate();

  const {
    theme,
    toggleTheme,
  } =
    useTerminalTheme();

  const initialSession =
    useMemo(
      () =>
        getTerminalSessionMemory(),
      []
    );

  const [
    terminalId,
    setTerminalId,
  ] =
    useState(
      initialSession
        ?.terminalId ??
      DEFAULT_TERMINAL_ID
    );

  const [
    terminalToken,
    setTerminalToken,
  ] =
    useState(
      initialSession
        ?.token ??
      ''
    );

  const [
    accessStatus,
    setAccessStatus,
  ] =
    useState<AccessStatus>(
      initialSession
        ?.token
        ? 'approved'
        : 'idle'
    );

  const [
    challengeId,
    setChallengeId,
  ] =
    useState(
      ''
    );

  const [
    sessionProof,
    setSessionProof,
  ] =
    useState(
      ''
    );

  const [
    authorizationExpiresAt,
    setAuthorizationExpiresAt,
  ] =
    useState<number | null>(
      null
    );

  const [
    qrDataUrl,
    setQrDataUrl,
  ] =
    useState(
      ''
    );

  const [
    qrExpiresAt,
    setQrExpiresAt,
  ] =
    useState<number | null>(
      null
    );

  const [
    now,
    setNow,
  ] =
    useState(
      Date.now()
    );

  const [
    loadingQr,
    setLoadingQr,
  ] =
    useState(
      false
    );

  const [
    requesting,
    setRequesting,
  ] =
    useState(
      false
    );

  const [
    error,
    setError,
  ] =
    useState(
      ''
    );

  const [
    lastQrUpdate,
    setLastQrUpdate,
  ] =
    useState<number | null>(
      null
    );

  const qrRequestRef = useRef<AbortController | null>(null);
  const optionsRef = useRef<HTMLDetailsElement>(null);

  const pollRef =
    useRef<number | null>(
      null
    );

  const refreshRef =
    useRef<number | null>(
      null
    );

  const terminalSessionExpiresAt =
    useMemo(
      () =>
        terminalToken
          ? jwtExpiry(
              terminalToken
            )
          : null,
      [
        terminalToken,
      ]
    );

  useEffect(
    () => {
      const clock =
        window.setInterval(
          () =>
            setNow(
              Date.now()
            ),
          1000
        );

      return () =>
        window.clearInterval(
          clock
        );
    },
    []
  );

  const dateText =
    new Intl.DateTimeFormat(
      'es-MX',
      {
        weekday:
          'long',

        day:
          '2-digit',

        month:
          'long',

        year:
          'numeric',
      }
    ).format(
      new Date(
        now
      )
    );

  const timeText =
    new Intl.DateTimeFormat(
      'es-MX',
      {
        hour:
          '2-digit',

        minute:
          '2-digit',

        second:
          '2-digit',

        hour12:
          true,
      }
    ).format(
      new Date(
        now
      )
    );

  const generateQr = useCallback(async () => {
    if (!terminalToken || qrRequestRef.current) return;
    if (refreshRef.current) window.clearTimeout(refreshRef.current);
    const controller = new AbortController();
    let retry = true;
    qrRequestRef.current = controller;
    setLoadingQr(true);
    setError('');
    try {
      const response = await fetch(`${API_BASE_URL}/terminal/qr`, {
        method: 'GET',
        cache: 'no-store',
        headers: { Authorization: `Bearer ${terminalToken}` },
        signal: controller.signal,
      });
      const body = await responseJson(response);
      if (controller.signal.aborted || qrRequestRef.current !== controller) return;
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          retry = false;
          clearTerminalSessionMemory();
          setTerminalToken('');
          setAccessStatus('idle');
          setQrDataUrl('');
          setQrExpiresAt(null);
        }
        throw new Error(messageFrom(body, 'No fue posible generar el QR.'));
      }
      const dataUrl = String(body.dataUrl ?? '');
      const expiresAt = parseDateTime(body.expiresAt);
      const receivedAt = Date.now();
      if (!dataUrl || !expiresAt || expiresAt <= receivedAt) {
        throw new Error('El servidor entregó un QR incompleto o vencido.');
      }
      const cycleExpiresAt = Math.min(expiresAt, receivedAt + QR_CYCLE_MS);
      setQrDataUrl(dataUrl);
      setQrExpiresAt(cycleExpiresAt);
      setLastQrUpdate(receivedAt);
      setNow(receivedAt);
    } catch (requestError: unknown) {
      if (controller.signal.aborted || qrRequestRef.current !== controller) return;
      setError(requestError instanceof Error ? requestError.message : 'No fue posible generar el QR.');
      // Retry a transient failure; the expired image remains hidden while waiting.
      if (retry) {
        refreshRef.current = window.setTimeout(() => void generateQr(), 2000);
      }
    } finally {
      if (qrRequestRef.current === controller) {
        qrRequestRef.current = null;
        setLoadingQr(false);
      }
    }
  }, [terminalToken]);

  useEffect(() => {
    if (terminalToken) void generateQr();
    return () => {
      qrRequestRef.current?.abort();
      qrRequestRef.current = null;
      if (refreshRef.current) window.clearTimeout(refreshRef.current);
    };
  }, [terminalToken, generateQr]);

  useEffect(() => {
    const dismiss = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      if (event.type === 'pointerdown' && optionsRef.current?.contains(event.target as Node)) return;
      if (optionsRef.current) optionsRef.current.open = false;
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', dismiss);
    };
  }, []);

  useEffect(
    () => {
      if (
        refreshRef.current
      ) {
        window.clearTimeout(
          refreshRef.current
        );
      }

      if (
        !terminalToken ||
        !qrExpiresAt
      ) {
        return;
      }

      const delay =
        Math.max(
          0,
          qrExpiresAt -
            Date.now()
        );

      refreshRef.current =
        window.setTimeout(
          () =>
            void generateQr(),
          delay
        );

      return () => {
        if (
          refreshRef.current
        ) {
          window.clearTimeout(
            refreshRef.current
          );
        }
      };
    },
    [
      terminalToken,
      qrExpiresAt,
      generateQr,
    ]
  );

  const consumeApprovedRequest =
    useCallback(
      async () => {
        if (
          !challengeId ||
          !sessionProof
        ) {
          return;
        }

        const response =
          await fetch(
            `${API_BASE_URL}/auth/terminal-access/session`,
            {
              method:
                'POST',

              headers: {
                'Content-Type':
                  'application/json',
              },

              body:
                JSON.stringify({
                  challengeId,
                  sessionProof,
                }),
            }
          );

        const body =
          await responseJson(
            response
          );

        if (!response.ok) {
          throw new Error(
            messageFrom(
              body,
              'No fue posible crear la sesión del terminal.'
            )
          );
        }

        const token =
          String(
            body.token ??
            ''
          ).trim();

        const approvedTerminal =
          String(
            body.terminalId ??
            terminalId
          ).trim();

        if (!token) {
          throw new Error(
            'No se pudo confirmar el acceso de esta terminal. Solicita autorización nuevamente.'
          );
        }

        setTerminalSessionMemory({
          token,
          terminalId:
            approvedTerminal,

          source:
            'approved-device',
        });

        setTerminalId(
          approvedTerminal
        );

        setTerminalToken(
          token
        );

        setAccessStatus(
          'approved'
        );

        setSessionProof(
          ''
        );
      },
      [
        challengeId,
        sessionProof,
        terminalId,
      ]
    );

  useEffect(
    () => {
      if (
        pollRef.current
      ) {
        window.clearInterval(
          pollRef.current
        );
      }

      if (
        accessStatus !==
          'pending' ||
        !challengeId
      ) {
        return;
      }

      pollRef.current =
        window.setInterval(
          async () => {
            try {
              const response =
                await fetch(
                  `${API_BASE_URL}/auth/terminal-access/status?challengeId=${encodeURIComponent(
                    challengeId
                  )}`
                );

              const body =
                await responseJson(
                  response
                );

              if (!response.ok) {
                throw new Error(
                  messageFrom(
                    body,
                    'No fue posible consultar el estado de autorización.'
                  )
                );
              }

              const status =
                String(
                  body.status ??
                  ''
                )
                  .trim()
                  .toLowerCase();

              if (
                status ===
                'approved'
              ) {
                if (
                  pollRef.current
                ) {
                  window.clearInterval(
                    pollRef.current
                  );
                }

                await consumeApprovedRequest();

                return;
              }

              if (
                status ===
                'rejected'
              ) {
                setAccessStatus(
                  'rejected'
                );

                setSessionProof(
                  ''
                );

                return;
              }

              if (
                status ===
                  'expired' ||
                (
                  authorizationExpiresAt !==
                    null &&
                  authorizationExpiresAt <=
                    Date.now()
                )
              ) {
                setAccessStatus(
                  'expired'
                );

                setSessionProof(
                  ''
                );
              }

            } catch (
              statusError:
                unknown
            ) {
              setError(
                statusError instanceof Error
                  ? statusError.message
                  : 'No fue posible consultar la autorización.'
              );
            }
          },
          2000
        );

      return () => {
        if (
          pollRef.current
        ) {
          window.clearInterval(
            pollRef.current
          );
        }
      };
    },
    [
      accessStatus,
      challengeId,
      authorizationExpiresAt,
      consumeApprovedRequest,
    ]
  );

  async function requestAccess() {
    setRequesting(
      true
    );

    setError(
      ''
    );

    try {
      const response =
        await fetch(
          `${API_BASE_URL}/auth/terminal-access/request`,
          {
            method:
              'POST',

            headers: {
              'Content-Type':
                'application/json',
            },

            body:
              JSON.stringify({
                terminalId:
                  terminalId.trim(),
              }),
          }
        );

      const body =
        await responseJson(
          response
        );

      if (!response.ok) {
        throw new Error(
          messageFrom(
            body,
            'No fue posible solicitar autorización.'
          )
        );
      }

      const nextChallenge =
        String(
          body.challengeId ??
          ''
        ).trim();

      const proof =
        String(
          body.sessionProof ??
          ''
        ).trim();

      if (
        !nextChallenge ||
        !proof
      ) {
        throw new Error(
          'La solicitud de terminal está incompleta.'
        );
      }

      const expiresAt =
        parseDateTime(
          body.expiresAt
        );

      const expiresMinutes =
        Number(
          body.expiresInMinutes ??
          5
        );

      setChallengeId(
        nextChallenge
      );

      setSessionProof(
        proof
      );

      setAuthorizationExpiresAt(
        expiresAt ??
        (
          Date.now() +
          expiresMinutes *
            60 *
            1000
        )
      );

      setAccessStatus(
        'pending'
      );

    } catch (
      requestError:
        unknown
    ) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'No fue posible solicitar autorización.'
      );

    } finally {
      setRequesting(
        false
      );
    }
  }

  function resetWaiting() {
    if (
      pollRef.current
    ) {
      window.clearInterval(
        pollRef.current
      );
    }

    setChallengeId(
      ''
    );

    setSessionProof(
      ''
    );

    setAuthorizationExpiresAt(
      null
    );

    setAccessStatus(
      'idle'
    );

    setError(
      ''
    );
  }

  function closeTerminal() {
    clearTerminalSessionMemory();

    setTerminalToken(
      ''
    );

    setQrDataUrl(
      ''
    );

    setQrExpiresAt(
      null
    );

    navigate(
      '/admin/destino',
      {
        replace:
          true,
      }
    );
  }

  async function toggleFullscreen() {
    try {
      if (
        document.fullscreenElement
      ) {
        await document.exitFullscreen();

        return;
      }

      const terminalSurface = document.querySelector('.terminal-experience');

      if (!terminalSurface) {
        throw new Error('Terminal no disponible');
      }

      await terminalSurface.requestFullscreen();

    } catch {
      setError(
        'El navegador no permitió cambiar a pantalla completa.'
      );
    }
  }

  const authorizationRemaining =
    authorizationExpiresAt
      ? countdown(
          authorizationExpiresAt -
          now
        )
      : '--:--';

  const sessionRemaining =
    terminalSessionExpiresAt
      ? countdown(
          terminalSessionExpiresAt -
          now
        )
      : '--:--';

  const active =
    Boolean(
      terminalToken
    );

  return (
    <main
      className={`terminal-experience terminal-theme-${theme} ${
        active
          ? 'terminal-kiosk'
          : 'terminal-experience-inactive'
      }`}
    >
      {active ? (
        <header className="terminal-kiosk-header">
          <div className="terminal-kiosk-brand">
            <span className="terminal-kiosk-logo" aria-hidden="true">RH</span>
            <div><h1>SMART RH</h1><p>Control de asistencia</p></div>
          </div>
          <div className="terminal-kiosk-actions">
            <div className="terminal-kiosk-clock">
              <time aria-label="Hora">{timeText}</time>
              <span aria-label="Fecha">{dateText}</span>
            </div>
            <button type="button" className="terminal-kiosk-action" onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              title={theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}>
              <SmartRhIcon name={theme === 'dark' ? 'sun' : 'moon'} />
            </button>
            <button type="button" className="terminal-kiosk-action" onClick={() => void toggleFullscreen()}
              aria-label="Pantalla completa" title="Pantalla completa">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5" />
              </svg>
            </button>
            <details ref={optionsRef} className="terminal-kiosk-options">
              <summary>Opciones <SmartRhIcon name="chevronDown" width="16" height="16" /></summary>
              <div className="terminal-kiosk-options-panel">
                <dl>
                  <dt>Identificador terminal</dt><dd>{terminalId}</dd>
                  <dt>Sesión de terminal</dt><dd>Activa · {sessionRemaining}</dd>
                  <dt>Última actualización</dt><dd>{lastQrUpdate ? new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(lastQrUpdate) : 'Pendiente'}</dd>
                </dl>
                <button type="button" className="terminal-secondary-button" disabled={loadingQr}
                  onClick={() => void generateQr()}>{loadingQr ? 'Renovando…' : 'Renovar QR'}</button>
                <button type="button" className="terminal-secondary-button" onClick={closeTerminal}>Volver al selector</button>
                <small>Renovación automática. No es necesario actualizar manualmente.</small>
              </div>
            </details>
          </div>
        </header>
      ) : (
        <>
      <header className="terminal-topbar">
        <div className="terminal-brand">
          <span className="terminal-logo-mark">
            RH
          </span>

          <div>
            <span className="terminal-brand-kicker">
              SMART RH · CONTROL DE ASISTENCIA
            </span>

            <h1>
              Terminal QR
            </h1>
          </div>
        </div>

        <div className="terminal-topbar-actions">
          <div className="terminal-topbar-status">
            <span
              className={`terminal-status-dot ${
                active
                  ? 'terminal-status-dot-online'
                  : ''
              }`}
            />

            {active
              ? 'Terminal autorizada'
              : 'Autorización requerida'}
          </div>

          <button
            type="button"
            className="terminal-theme-toggle terminal-theme-toggle-compact"
            onClick={
              toggleTheme
            }
            aria-label={
              theme ===
                'dark'
                ? 'Cambiar a modo claro'
                : 'Cambiar a modo oscuro'
            }
          >
            <span className="terminal-theme-toggle-icon">
              <SmartRhIcon
                name={
                  theme ===
                    'dark'
                    ? 'sun'
                    : 'moon'
                }
              />
            </span>

            {theme ===
              'dark'
              ? 'Modo claro'
              : 'Modo oscuro'}
          </button>

          <button
            type="button"
            className="terminal-icon-button"
            onClick={
              () =>
                void toggleFullscreen()
            }
          >
            Pantalla completa
          </button>
        </div>
      </header>

      <section className="terminal-clock-panel">
        <article>
          <span>
            Hora
          </span>

          <strong>
            {timeText}
          </strong>
        </article>

        <article>
          <span>
            Fecha
          </span>

          <strong className="terminal-capitalize">
            {dateText}
          </strong>
        </article>

        <article>
          <span>
            Identificador terminal
          </span>

          <strong>
            {terminalId}
          </strong>
        </article>
      </section>

        </>
      )}

      {error && (
        <div
          className="terminal-message terminal-message-error"
          role="alert"
        >
          <strong>
            Atención
          </strong>

          <span>
            {error}
          </span>
        </div>
      )}

      {!active ? (
        <section className="terminal-auth-layout">
          <article className="terminal-auth-card">
            <span className="terminal-section-eyebrow">
              AUTORIZACIÓN SEGURA
            </span>

            <h2>
              Activar esta terminal
            </h2>

            <p>
              Este dispositivo necesita aprobación antes de mostrar el código de asistencia.
              La cuenta del administrador permanece protegida.
            </p>

            <label className="terminal-field">
              <span>
                Nombre del dispositivo
              </span>

              <input
                value={
                  terminalId
                }
                maxLength={
                  64
                }
                autoComplete="off"
                disabled={
                  accessStatus ===
                  'pending'
                }
                onChange={
                  event =>
                    setTerminalId(
                      event.target.value
                    )
                }
              />
            </label>

            {accessStatus ===
              'pending' && (
              <div className="terminal-pending-grid">
                <div>
                  <span>
                    Estado
                  </span>

                  <strong>
                    Esperando aprobación
                  </strong>
                </div>

                <div>
                  <span>
                    Tiempo restante
                  </span>

                  <strong>
                    {authorizationRemaining}
                  </strong>
                </div>
              </div>
            )}

            {accessStatus ===
              'rejected' && (
              <div className="terminal-message terminal-message-warning">
                La solicitud fue rechazada por el administrador.
              </div>
            )}

            {accessStatus ===
              'expired' && (
              <div className="terminal-message terminal-message-warning">
                La solicitud venció. Genera una nueva autorización.
              </div>
            )}

            <div className="terminal-button-row">
              {accessStatus !==
              'pending' ? (
                <button
                  type="button"
                  className="terminal-primary-button"
                  disabled={
                    requesting ||
                    terminalId
                      .trim()
                      .length <
                      3
                  }
                  onClick={
                    () =>
                      void requestAccess()
                  }
                >
                  {requesting
                    ? 'Solicitando…'
                    : 'Solicitar autorización'}
                </button>
              ) : (
                <button
                  type="button"
                  className="terminal-secondary-button"
                  onClick={
                    resetWaiting
                  }
                >
                  Cancelar solicitud
                </button>
              )}
            </div>
          </article>

          <article className="terminal-auth-help">
            <span className="terminal-section-eyebrow">
              PASOS PARA ACTIVARLA
            </span>

            <h2>
              Autorización del dispositivo
            </h2>

            <div className="terminal-step-list">
              <div>
                <strong>
                  01
                </strong>

                <span>
                  Este dispositivo envía una solicitud de autorización.
                </span>
              </div>

              <div>
                <strong>
                  02
                </strong>

                <span>
                  El administrador recibe un correo con
                  el botón para revisar la solicitud.
                </span>
              </div>

              <div>
                <strong>
                  03
                </strong>

                <span>
                  Al aprobarla, este dispositivo muestra el código de asistencia.
                </span>
              </div>
            </div>
          </article>
        </section>
      ) : (
        <section className="terminal-kiosk-content" aria-label="Terminal de asistencia">
          <header className="terminal-kiosk-heading">
            <span className="terminal-kiosk-ready">
              <span className="terminal-status-dot terminal-status-dot-online" />
              {loadingQr && !qrDataUrl ? 'Conectando…' : error ? 'Reconectando…' : 'Terminal lista'}
            </span>
            <h2>Registra tu asistencia</h2>
            <p>Abre SMART RH en tu teléfono y escanea el código.</p>
          </header>
          <TerminalQrCode dataUrl={qrDataUrl} expiresAt={qrExpiresAt} loading={loadingQr} />
        </section>
      )}

      {!active && (
      <footer className="terminal-footer">
        <span>
          SMART RH · Sistema de Recursos Humanos
        </span>

        <span>
          Código renovable · Acceso controlado · Registro protegido
        </span>
      </footer>
      )}
    </main>
  );
}
