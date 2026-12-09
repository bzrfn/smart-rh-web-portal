import { assertSaved } from '../../services/feedback';
import { CSSProperties, FormEvent, PointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { createPortal } from 'react-dom';
import './max.widget.css';
import { api } from '../../services/api';
import { useAuth } from '../../app/auth/AuthContext';
import { maxHistoryStorageKey, verifiedMaxResponse, prepareMaxRequest, readMaxSessions, redactMaxMessage, type MaxPendingRequest } from './max.transport';
import { downloadMissingPhotoPdf } from './max.photo-download';
import { MAX_PHOTO_PDF_TARGETS } from './max.transport';
import maxAssistantIcon from '../../assets/max-touch-icon.svg';

const MAX_CHAT_HISTORY_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_CHAT_HISTORY_LIMIT = 12;

type ChatbotAction = {
  label: string;
  target: string;
  scope: 'web' | 'mobile' | 'both';
};

type ChatbotResponse = {
  asistente?: 'Max';
  categoria: string;
  titulo: string;
  intent?: string;
  confianza?: 'alta' | 'media' | 'baja';
  respuesta: string;
  pasos?: string[];
  preguntas_seguimiento?: string[];
  acciones: ChatbotAction[];
  sugerencias: string[];
  requiere_escalamiento: boolean;
  puede_crear_ticket: boolean;
};

type Message = {
  id: string;
  author: 'user' | 'assistant';
  text: string;
  response?: ChatbotResponse;
};

type MaxChatSession = {
  id: string;
  title: string;
  savedAt: number;
  messages: Message[];
};

type FloatingPosition = {
  x: number;
  y: number;
};

type DragState = {
  pointerId: number;
  offsetX: number;
  offsetY: number;
  startX: number;
  startY: number;
  moved: boolean;
};

const POSITION_STORAGE_KEY = 'smart_rh_max_position';
const BUTTON_SIZE = 60;
const EDGE_GAP = 24;
const PANEL_GAP = 16;
const PANEL_WIDTH = 860;

function buildId() {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function buildWelcomeMessage(): Message {
  return {
    id: buildId(),
    author: 'assistant',
    text:
      'Hola, soy Max. Cuentame que necesitas resolver en SMART RH y lo revisamos paso a paso.',
  };
}

function buildChatTitle(messages: Message[]) {
  const firstQuestion = messages.find((item) => item.author === 'user')?.text;
  const title = String(firstQuestion || 'Nuevo chat').trim();

  return title.length > 54 ? `${title.slice(0, 51)}...` : title;
}

function buildChatSession(messages: Message[] = [buildWelcomeMessage()]): MaxChatSession {
  return {
    id: buildId(),
    title: buildChatTitle(messages),
    savedAt: Date.now(),
    messages,
  };
}

function isFreshSession(session: MaxChatSession) {
  return Date.now() - Number(session.savedAt || 0) <= MAX_CHAT_HISTORY_TTL_MS;
}

function persistChatSessions(activeSessionId: string, sessions: MaxChatSession[], storageKey: string) {
  if (typeof window === 'undefined') return;

  try { window.localStorage.setItem(
    storageKey,
    JSON.stringify({ activeSessionId, sessions: sessions.map(s => ({ ...s, messages: s.messages.slice(-60) })) })
  ); } catch { /* A full or disabled storage must not interrupt a conversation. */ }
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function getDefaultPosition(): FloatingPosition {
  if (typeof window === 'undefined') {
    return { x: 24, y: 24 };
  }

  return {
    x: window.innerWidth - BUTTON_SIZE - 24,
    y: window.innerHeight - BUTTON_SIZE - 24,
  };
}

function clampPosition(position: FloatingPosition): FloatingPosition {
  if (typeof window === 'undefined') return position;

  return {
    x: clamp(
      position.x,
      EDGE_GAP,
      Math.max(EDGE_GAP, window.innerWidth - BUTTON_SIZE - EDGE_GAP)
    ),
    y: clamp(
      position.y,
      EDGE_GAP,
      Math.max(EDGE_GAP, window.innerHeight - BUTTON_SIZE - EDGE_GAP)
    ),
  };
}

function snapPositionToSide(position: FloatingPosition): FloatingPosition {
  if (typeof window === 'undefined') return position;

  const leftX = EDGE_GAP;
  const rightX = Math.max(
    EDGE_GAP,
    window.innerWidth - BUTTON_SIZE - EDGE_GAP
  );
  const centerX = position.x + BUTTON_SIZE / 2;

  return clampPosition({
    ...position,
    x: centerX < window.innerWidth / 2 ? leftX : rightX,
  });
}

function getInitialPosition(): FloatingPosition {
  if (typeof window === 'undefined') {
    return getDefaultPosition();
  }

  try {
    const saved = window.localStorage.getItem(POSITION_STORAGE_KEY);
    const parsed = saved ? JSON.parse(saved) : null;

    if (
      parsed &&
      Number.isFinite(parsed.x) &&
      Number.isFinite(parsed.y)
    ) {
      return clampPosition(parsed);
    }
  } catch {
    return getDefaultPosition();
  }

  return getDefaultPosition();
}

function persistPosition(position: FloatingPosition) {
  if (typeof window === 'undefined') return;

  try { window.localStorage.setItem(POSITION_STORAGE_KEY, JSON.stringify(position)); }
  catch { /* Floating position is optional. */ }
}

function isWebAction(action: ChatbotAction) {
  return action.scope === 'web' || action.scope === 'both';
}

function isCreateTicketAction(action: ChatbotAction) {
  const label = action.label.toLowerCase();

  return label.includes('crear') && label.includes('ticket');
}

function isTicketConfirmation(text: string) {
  return /cree el ticket con folio|creé el ticket con folio|envie la consulta a soporte|envié la consulta a soporte/i.test(
    text
  );
}

function getWebTarget(target: string) {
  if (target.startsWith('/')) return target;

  const map: Record<string, string> = {
    Asistencia: '/portal/asistencia',
    CalendarioLaboral: '/portal/calendario',
    Vacaciones: '/portal/vacaciones',
    Incapacidades: '/portal/incapacidades',
    Documentos: '/portal/documentacion',
    Contratos: '/portal/contratos',
    Nomina: '/portal/nomina',
    Soporte: '/portal/soporte',
    AdminUsuarios: '/portal/usuarios',
    AdminAsistenciaPendientes: '/portal/asistencia',
    AdminIncapacidadesRevision: '/portal/incapacidades',
    VerificarCredencial: '/portal/documentacion',
    Notificaciones: '/portal',
  };

  return map[target] || '/portal';
}

export default function AsistenteSmartRh() {
  const { user } = useAuth();
  return user ? <MaxChatSessionWidget key={`${user.id}:${user.role}`} /> : null;
}

function MaxChatSessionWidget() {
  const { user } = useAuth();
  const storageKey = maxHistoryStorageKey(user!.id, user!.role);
  const requestLock = useRef(false);
  const pendingRequest = useRef<MaxPendingRequest | null>(null);
  const pdfRequest = useRef<AbortController | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState<{ id: string; text: string } | null>(null);
  useEffect(() => () => pdfRequest.current?.abort(), []);
  async function downloadPhotoReport(target: string, id: string) {
    if (pdfRequest.current) return;
    const controller = new AbortController();
    pdfRequest.current = controller; setPdfBusy(true); setPdfError(null);
    try { await downloadMissingPhotoPdf(target, controller.signal); }
    catch { if (!controller.signal.aborted) setPdfError({ id, text: 'No pude descargar el PDF. Revisa tu sesión y reintenta.' }); }
    finally { if (!controller.signal.aborted) setPdfBusy(false); pdfRequest.current = null; }
  }
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const messagesRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const floatingButtonRef = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const [viewport, setViewport] = useState(() => ({ width: window.innerWidth, height: window.innerHeight, top: 0, left: 0 }));
  const [buttonPosition, setButtonPosition] = useState<FloatingPosition>(
    () => getInitialPosition()
  );
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [messages, setMessages] = useState<Message[]>(() => [
    buildWelcomeMessage(),
  ]);
  const [activeSessionId, setActiveSessionId] = useState(() => buildId());
  const [chatSessions, setChatSessions] = useState<MaxChatSession[]>([]);
  const [maxHistoryReady, setMaxHistoryReady] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(null);

  useEffect(() => {
    if (maxHistoryReady || typeof window === 'undefined') return;

    try {
      const sessionsRaw = window.localStorage.getItem(storageKey);
      if (sessionsRaw) {
        const payload = JSON.parse(sessionsRaw) as {
          activeSessionId?: string;
          sessions?: MaxChatSession[];
        };
          const sessions: MaxChatSession[] = readMaxSessions(payload);

        if (sessions.length > 0) {
          const activeSession =
            sessions.find((item) => item.id === payload.activeSessionId) ||
            sessions[0];

          setChatSessions(sessions);
          setActiveSessionId(activeSession.id);
          setMessages(activeSession.messages);
          return;
        }
      }

    } catch {
      window.localStorage.removeItem(storageKey);
    } finally {
      setMaxHistoryReady(true);
    }
  }, [maxHistoryReady]);

  useEffect(() => {
    if (!maxHistoryReady || typeof window === 'undefined') return;

    try {
      const currentSession: MaxChatSession = {
        id: activeSessionId,
        title: buildChatTitle(messages),
        savedAt: Date.now(),
        messages,
      };
      const nextSessions = [
        currentSession,
        ...chatSessions.filter((item) => item.id !== activeSessionId),
      ]
        .filter(isFreshSession)
        .slice(0, MAX_CHAT_HISTORY_LIMIT);

      setChatSessions(nextSessions);
      persistChatSessions(activeSessionId, nextSessions, storageKey);
    } catch {
      // El historial local no debe bloquear el chat.
    }
  }, [activeSessionId, maxHistoryReady, messages]);

  const maxHistorySelectors = chatSessions.filter((session) =>
    session.messages.some((item) => item.author === 'user') ||
    session.id === activeSessionId
  );
  const selectedHistorySession = selectedHistoryId
    ? chatSessions.find((session) => session.id === selectedHistoryId) || null
    : null;
  const maxHistoryPreview = selectedHistorySession?.messages || [];

  const resetComposerState = () => {
    setMessage('');
    setLastQuestion('');
    setError('');
    setShowSuggestions(true);
    setSelectedHistoryId(null);
  };

  const startNewChat = () => {
    if (requestLock.current) return;
    const session = buildChatSession();

    setActiveSessionId(session.id);
    setMessages(session.messages);
    setChatSessions((current) => [session, ...current].slice(0, MAX_CHAT_HISTORY_LIMIT));
    resetComposerState();
    setHistoryOpen(false);
  };

  const openChatSession = (session: MaxChatSession) => {
    if (requestLock.current) return;
    setActiveSessionId(session.id);
    setMessages(session.messages);
    setSelectedHistoryId(session.id);
    setMessage('');
    setLastQuestion('');
    setError('');
    setShowSuggestions(false);
  };

  const deleteChatSession = async (sessionId: string) => {
    if (requestLock.current) return;
    requestLock.current = true;
    try { const confirmedMutation1 = await api.delete(`/chatbot/conversaciones/${encodeURIComponent(sessionId)}?canal=web`);
      assertSaved(confirmedMutation1.data, 'No se pudo confirmar la operación.'); }
    catch { setError('No pude eliminar la conversación del servidor. Intenta nuevamente.'); return; }
    finally { requestLock.current = false; }
    const remainingSessions = chatSessions.filter((session) => session.id !== sessionId);
    const fallbackSession = remainingSessions[0] || buildChatSession();
    const nextSessions = remainingSessions.length ? remainingSessions : [fallbackSession];

    setChatSessions(nextSessions);
    if (activeSessionId === sessionId) {
      setActiveSessionId(fallbackSession.id);
      setMessages(fallbackSession.messages);
      resetComposerState();
    }

    persistChatSessions(
      activeSessionId === sessionId ? fallbackSession.id : activeSessionId,
      nextSessions, storageKey
    );

    if (selectedHistoryId === sessionId) {
      setSelectedHistoryId(null);
    }
  };

  const clearAllChatSessions = async () => {
    if (requestLock.current) return;
    requestLock.current = true;
    try { const confirmedMutation2 = await api.delete('/chatbot/conversaciones?canal=web');
      assertSaved(confirmedMutation2.data, 'No se pudo confirmar la operación.'); }
    catch { setError('No pude eliminar el historial del servidor. Intenta nuevamente.'); return; }
    finally { requestLock.current = false; }
    const session = buildChatSession();

    if (typeof window !== 'undefined') {
          window.localStorage.removeItem(storageKey);
    }

    setChatSessions([session]);
    setActiveSessionId(session.id);
    setMessages(session.messages);
    persistChatSessions(session.id, [session], storageKey);
    resetComposerState();
  };
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(true);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [ticketLoading, setTicketLoading] = useState(false);
  const [lastQuestion, setLastQuestion] = useState('');
  const [error, setError] = useState('');

  const userName = useMemo(
    () => `${user?.nombre || ''} ${user?.apellido || ''}`.trim(),
    [user?.apellido, user?.nombre]
  );

  const historyPayload = useMemo(
    () =>
      messages.slice(-20).map((item) => ({
        author: item.author,
        text: item.text,
      })),
    [messages]
  );

  const hasCreatedTicket = useMemo(
    () =>
      messages.some(
        (item) => item.author === 'assistant' && isTicketConfirmation(item.text)
      ),
    [messages]
  );

  const canCreateContextTicket = useMemo(() => {
    const latestAssistant = [...messages]
      .reverse()
      .find((item) => item.author === 'assistant' && item.response);

    return Boolean(
      lastQuestion &&
        latestAssistant?.response?.puede_crear_ticket && latestAssistant?.response?.intent === 'ticket_borrador_listo'
    );
  }, [hasCreatedTicket, lastQuestion, messages]);

  useEffect(() => {
    const composer = composerRef.current;
    if (!composer) return;

    composer.style.setProperty('height', '0px', 'important');
    const nextHeight = Math.min(Math.max(composer.scrollHeight, 44), 140);
    composer.style.setProperty('height', `${nextHeight}px`, 'important');
    if (composer.scrollHeight > nextHeight) {
      composer.scrollTop = composer.scrollHeight;
    }
  }, [message, open]);

  async function loadSuggestions() {
    try {
      const { data } = await api.get('/chatbot/sugerencias');
      setSuggestions(Array.isArray(data?.sugerencias) ? data.sugerencias : []);
      setShowSuggestions(true);
    } catch {
      setSuggestions([
        'No puedo registrar asistencia',
        'Ver calendario laboral',
        'Confirmar creación del ticket',
      ]);
      setShowSuggestions(true);
    }
  }

  useEffect(() => {
    loadSuggestions();
  }, []);

  useEffect(() => {
    const handleResize = () => {
      const visual = window.visualViewport;
      setViewport({ width: visual?.width || window.innerWidth, height: visual?.height || window.innerHeight, top: visual?.offsetTop || 0, left: visual?.offsetLeft || 0 });
      setButtonPosition((current) => {
        const next = clampPosition(current);
        persistPosition(next);
        return next;
      });
    };

    window.addEventListener('resize', handleResize);
    window.visualViewport?.addEventListener('resize', handleResize);
    window.visualViewport?.addEventListener('scroll', handleResize);
    handleResize();

    return () => {
      window.removeEventListener('resize', handleResize);
      window.visualViewport?.removeEventListener('resize', handleResize);
      window.visualViewport?.removeEventListener('scroll', handleResize);
    };
  }, []);

  useEffect(() => {
    if (!open) return;

    const previousFocus = document.activeElement as HTMLElement | null;
    const frame = requestAnimationFrame(() => composerRef.current?.focus());

    const previousBodyOverflow = document.body.style.overflow;
    const previousBodyOverscroll = document.body.style.overscrollBehavior;
    const previousHtmlOverflow = document.documentElement.style.overflow;
    const previousHtmlOverscroll = document.documentElement.style.overscrollBehavior;

    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    document.documentElement.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'none';

    const handlePointerDown = (event: globalThis.PointerEvent) => {
      const target = event.target as Node;

      if (
        panelRef.current?.contains(target) ||
        floatingButtonRef.current?.contains(target)
      ) {
        return;
      }

      setOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
      if (event.key === 'Tab') {
        const nodes = Array.from(panelRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], textarea:not(:disabled), input:not(:disabled), [tabindex="0"]') || []).filter(el => el.getAttribute('aria-hidden') !== 'true');
        const first = nodes[0], last = nodes[nodes.length - 1];
        if (!nodes.length) { event.preventDefault(); return; }
        if (event.shiftKey && (document.activeElement === first || !panelRef.current?.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && (document.activeElement === last || !panelRef.current?.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.body.style.overscrollBehavior = previousBodyOverscroll;
      document.documentElement.style.overflow = previousHtmlOverflow;
      document.documentElement.style.overscrollBehavior = previousHtmlOverscroll;
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      cancelAnimationFrame(frame);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;

    messagesRef.current?.scrollTo({
      top: messagesRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [messages, loading, open]);

  async function sendMessage(nextMessage?: string, confirmTicket = false) {
    const cleanMessage = redactMaxMessage(String(nextMessage || message).trim());

    if (!cleanMessage || requestLock.current) return;
    requestLock.current = true;
    pendingRequest.current = prepareMaxRequest(pendingRequest.current, activeSessionId, cleanMessage, confirmTicket, buildId);

    const requestId = pendingRequest.current.id;
    const isQuickSuggestion = Boolean(nextMessage) && suggestions.some(
      (item) => item.trim().toLowerCase() === cleanMessage.toLowerCase()
    );

    setOpen(true);
    setError('');
    setMessage('');
    setShowSuggestions(isQuickSuggestion);
    setLastQuestion(cleanMessage);
    setMessages((current) => [...current.filter(m => m.id !== requestId),
      {
        id: requestId,
        author: 'user',
        text: cleanMessage,
      },
    ]);

    try {
      setLoading(true);

      const { data } = await api.post('/chatbot/mensaje', {
        mensaje: cleanMessage,
        historial: historyPayload,
        canal: 'web',
        conversacion_id: activeSessionId,
        solicitud_id: requestId,
        crear_ticket: pendingRequest.current.confirmTicket,
      }, { timeout: 30000 });

      const response = verifiedMaxResponse(data) as ChatbotResponse;
      pendingRequest.current = null;
      if (!mounted.current) return;

      setMessages((current) => [
        ...current,
        {
          id: buildId(),
          author: 'assistant',
          text: response.respuesta,
          response,
        },
      ]);

      if (isQuickSuggestion && Array.isArray(response?.sugerencias)) {
        setSuggestions(response.sugerencias);
      } else if (!isQuickSuggestion) {
        setSuggestions([]);
      }
    } catch (err: any) {
      if (!mounted.current) return;
      setMessage(cleanMessage);
      setError(
        err?.response?.data?.message || err?.message ||
          'No se pudo contactar a Max. Revisa conexion o intenta de nuevo.'
      );
    } finally {
      requestLock.current = false;
      if (mounted.current) setLoading(false);
    }
  }

  async function createTicket() {
    if (!canCreateContextTicket || requestLock.current) return;
    setTicketLoading(true);
    try { await sendMessage('Sí, crear el ticket', true); }
    finally { if (mounted.current) setTicketLoading(false); }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    sendMessage();
  }

  const buttonStyle = useMemo<CSSProperties>(
    () => ({
      left: `${buttonPosition.x}px`,
      top: `${buttonPosition.y}px`,
    }),
    [buttonPosition.x, buttonPosition.y]
  );

  const panelStyle = useMemo<CSSProperties>(() => {
    if (typeof window === 'undefined') return {};

    const panelEdgeGap = viewport.width <= 720 ? 12 : 24;
    const safeWidth = Math.max(0, viewport.width - panelEdgeGap * 2);
    const safeHeight = Math.max(180, viewport.height - panelEdgeGap * 2);
    const width = Math.min(PANEL_WIDTH, safeWidth);
    const height = Math.min(760, safeHeight);
    const opensLeft =
      buttonPosition.x + BUTTON_SIZE / 2 > viewport.width / 2;
    const rawLeft = opensLeft
      ? buttonPosition.x + BUTTON_SIZE + PANEL_GAP - width
      : buttonPosition.x - PANEL_GAP;
    const rawTop = buttonPosition.y + BUTTON_SIZE - height;
    const left = clamp(
      rawLeft,
      panelEdgeGap,
      Math.max(panelEdgeGap, viewport.width - width - panelEdgeGap)
    );
    const top = clamp(
      rawTop,
      panelEdgeGap,
      Math.max(panelEdgeGap, viewport.height - height - panelEdgeGap)
    );

    return {
      width: `${width}px`,
      height: `${height}px`,
      left: `${left + viewport.left}px`,
      top: `${top + viewport.top}px`,
    };
  }, [buttonPosition.x, buttonPosition.y, viewport]);

  function handleButtonPointerDown(
    event: PointerEvent<HTMLButtonElement>
  ) {
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragState({
      pointerId: event.pointerId,
      offsetX: event.clientX - buttonPosition.x,
      offsetY: event.clientY - buttonPosition.y,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    });
  }

  function handleButtonPointerMove(
    event: PointerEvent<HTMLButtonElement>
  ) {
    if (!dragState || dragState.pointerId !== event.pointerId) return;

    const distance = Math.hypot(
      event.clientX - dragState.startX,
      event.clientY - dragState.startY
    );

    const next = clampPosition({
      x: event.clientX - dragState.offsetX,
      y: event.clientY - dragState.offsetY,
    });

    setButtonPosition(next);
    setDragState({
      ...dragState,
      moved: dragState.moved || distance > 5,
    });
  }

  function handleButtonPointerUp(event: PointerEvent<HTMLButtonElement>) {
    if (!dragState || dragState.pointerId !== event.pointerId) return;

    event.currentTarget.releasePointerCapture(event.pointerId);
    const clampedPosition = clampPosition(buttonPosition);
    const next = dragState.moved
      ? snapPositionToSide(clampedPosition)
      : clampedPosition;
    setButtonPosition(next);
    persistPosition(next);

    if (!dragState.moved) {
      setOpen(true);
    }

    setDragState(null);
  }

  return createPortal(
    <div className="max-assistant max-v7">
      {open ? (
        <button
          className="max-assistant-backdrop"
          type="button"
          aria-label="Cerrar Max"
          onClick={() => setOpen(false)}
        />
      ) : null}

      {open ? (
        <section
          className="max-assistant-panel"
          ref={panelRef}
          style={panelStyle}
          aria-label="Chat con Max"
          role="dialog"
          aria-modal="true"
          onWheel={(event) => event.stopPropagation()}
          onTouchMove={(event) => event.stopPropagation()}
        >
          <header className="max-assistant-header">
            <div className="max-avatar" aria-hidden="true">
              <img src={maxAssistantIcon} alt="" />
            </div>
            <div>
              <span>Asistente interno</span>
              <h2>Max</h2>
              <p>{userName || 'Usuario SMART RH'} · {user?.role || 'empleado'}</p>
            </div>
            <button
              className="max-close-btn"
              type="button"
              aria-label="Cerrar Max"
              onClick={() => setOpen(false)}
            >
              ×
            </button>
          </header>

          <div className="max-messages" ref={messagesRef} role="log" aria-live="polite" aria-relevant="additions">
            {messages.map((item) => (
              <article
                key={item.id}
                className={`max-message ${item.author}`}
              >
                <p>{item.text}</p>
                {pdfError?.id === item.id ? <p className="max-pdf-error" role="alert">{pdfError.text}</p> : null}

                {item.response?.pasos?.length ? (
                  <ol className="max-steps">
                    {item.response.pasos.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                ) : null}

                {item.response?.acciones?.some((action) =>
                  isWebAction(action) &&
                  !(hasCreatedTicket && isCreateTicketAction(action))
                ) ? (
                  <div className="max-actions">
                    {item.response.acciones
                      .filter(
                        (action) =>
                          isWebAction(action) &&
                          !(hasCreatedTicket && isCreateTicketAction(action))
                      )
                      .map((action) => MAX_PHOTO_PDF_TARGETS.has(action.target) ? (
                        <button key={`${item.id}-${action.label}`} type="button" disabled={pdfBusy} aria-busy={pdfBusy}
                          onClick={() => downloadPhotoReport(action.target, item.id)}
                          title="Generar el listado completo con los datos actuales y el filtro indicado">
                          {pdfBusy ? 'Generando PDF…' : action.label}
                        </button>
                      ) : action.target === '/expo/index.html' ? (
                        <a key={`${item.id}-${action.label}`} href="/expo/index.html">{action.label}</a>
                      ) : (
                        <Link
                          key={`${item.id}-${action.label}`}
                          to={getWebTarget(action.target)}
                          onClick={() => setOpen(false)}
                        >
                          {action.label}
                        </Link>
                      ))}
                  </div>
                ) : null}
              </article>
            ))}

            {loading ? (
              <article className="max-message assistant">
                <p>Max esta revisando el contexto...</p>
              </article>
            ) : null}
          </div>

          {historyOpen ? (
            <div className="max-history-panel" role="dialog" aria-label="Historial de Max">
              <div className="max-history-panel-header">
                <button
                  type="button"
                  onClick={() => {
                    if (selectedHistoryId !== null) {
                      setSelectedHistoryId(null);
                      return;
                    }

                    setHistoryOpen(false);
                  }}
                >
                  {selectedHistoryId === null ? 'Cerrar' : 'Volver'}
                </button>
                <strong>{selectedHistoryId === null ? 'Historial' : 'Conversacion'}</strong>
                <span>7 dias</span>
              </div>
              {selectedHistoryId === null ? (
                <div className="max-history-selector-list">
                  {maxHistorySelectors.length ? (
                    maxHistorySelectors.map((session) => (
                      <article className="max-history-selector-row" key={session.id}>
                        <button
                          className="max-history-selector"
                          type="button"
                          onClick={() => openChatSession(session)}
                        >
                          <span>
                            {session.id === activeSessionId ? 'Chat actual' : 'Chat guardado'}
                          </span>
                          <p>{session.title}</p>
                          <strong>Ver conversacion</strong>
                        </button>
                        <button
                          className="max-history-delete-btn"
                          type="button"
                          aria-label={`Eliminar ${session.title}`}
                          title="Eliminar chat"
                          onClick={() => deleteChatSession(session.id)}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                            <path d="M9 3h6" />
                            <path d="M4 6h16" />
                            <path d="M18 6l-.8 14H6.8L6 6" />
                            <path d="M10 10v6" />
                            <path d="M14 10v6" />
                          </svg>
                        </button>
                      </article>
                    ))
                  ) : (
                    <p className="max-history-empty">Aun no hay consultas para mostrar.</p>
                  )}
                  {maxHistorySelectors.length ? (
                    <button
                      className="max-history-clear-btn"
                      type="button"
                      onClick={clearAllChatSessions}
                    >
                      Borrar historial
                    </button>
                  ) : null}
                </div>
              ) : (
                <div className="max-history-list">
                  {maxHistoryPreview.length ? (
                    maxHistoryPreview.map((item) => {
                      const entry = item as any;
                      const text = String(entry.content ?? entry.contenido ?? entry.text ?? entry.respuesta ?? '').trim();
                      const isUser = entry.author === 'user' || entry.role === 'user' || entry.autor === 'user';
                      if (!text) return null;

                      return (
                        <div
                          className={`max-history-item ${isUser ? 'user' : 'assistant'}`}
                          key={entry.id ?? text}
                        >
                          <span>{isUser ? 'Tu' : 'Max'}</span>
                          <p>{text}</p>
                        </div>
                      );
                    })
                  ) : (
                    <p className="max-history-empty">Sin mensajes recientes.</p>
                  )}
                </div>
              )}
            </div>
          ) : null}

          {showSuggestions && suggestions.length ? (
            <div className="max-suggestions" aria-label="Preguntas frecuentes">
              {suggestions.slice(0, 4).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => sendMessage(item)}
                >
                  {item}
                </button>
              ))}
            </div>
          ) : null}

          {error ? <p className="max-error">{error}</p> : null}

          <form className="max-input-row" onSubmit={submit}>
            <div className="max-composer-actions" aria-label="Acciones de Max">
              <button
                className="max-tool-btn"
                type="button"
                aria-label="Nuevo chat"
                title="Nuevo chat"
                onClick={startNewChat}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 5v14" />
                  <path d="M5 12h14" />
                </svg>
              </button>
              <button
                className={`max-tool-btn ${historyOpen ? 'is-active' : ''}`}
                type="button"
                aria-label="Abrir historial"
                title="Historial"
                onClick={() => {
                  setSelectedHistoryId(null);
                  setHistoryOpen((value) => !value);
                }}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 12a8 8 0 1 0 2.35-5.65" />
                  <path d="M4 5v5h5" />
                  <path d="M12 7v5l3 2" />
                </svg>
              </button>
            </div>
            <textarea
              ref={composerRef}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Mensaje…"
              aria-label="Mensaje para Max"
              maxLength={4000}
              rows={1}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <button
              className="max-send-btn max-send-round"
              type="submit"
              aria-label="Enviar mensaje a Max"
              title="Enviar mensaje"
              disabled={loading || ticketLoading || !maxHistoryReady || !message.trim()}
            >
              <svg className="max-send-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12h12" />
                <path d="M13 7l5 5-5 5" />
              </svg>
            </button>
          </form>

          {canCreateContextTicket ? (
            <button
              className="max-ticket-btn"
              type="button"
              onClick={createTicket}
              disabled={ticketLoading || loading}
            >
              {ticketLoading ? 'Creando solicitud...' : 'Confirmar creación del ticket'}
            </button>
          ) : null}
        </section>
      ) : null}

      <button
        ref={floatingButtonRef}
        className={`max-floating-btn ${open ? 'is-hidden' : ''} ${
          dragState?.moved ? 'is-dragging' : ''
        }`}
        type="button"
        aria-label="Abrir Max. Mantén presionado para moverlo."
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Max"
        style={buttonStyle}
        onPointerDown={handleButtonPointerDown}
        onPointerMove={handleButtonPointerMove}
        onPointerUp={handleButtonPointerUp}
        onPointerCancel={() => setDragState(null)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span className="max-floating-logo">
          <img src={maxAssistantIcon} alt="" />
        </span>
      </button>
    </div>
  , document.body);
}
