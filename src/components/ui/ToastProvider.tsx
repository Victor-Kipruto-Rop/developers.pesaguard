import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type KeyboardEvent, type PointerEvent, type ReactNode,
} from "react";
import { CheckCircle2, GripVertical, Info, TriangleAlert, X } from "lucide-react";
import "./toast.css";

export type ToastKind = "success" | "error" | "warning" | "info";
type ToastInput = { title: string; message?: string; kind?: ToastKind; duration?: number };
type ToastRecord = ToastInput & { id: number; kind: ToastKind };
type Position = { x: number; y: number };

const ToastContext = createContext<{ showToast: (toast: ToastInput) => void } | null>(null);
const icons = { success: CheckCircle2, error: TriangleAlert, warning: TriangleAlert, info: Info };

function Toast({ toast, dismiss }: { toast: ToastRecord; dismiss: () => void }) {
  const card = useRef<HTMLElement>(null);
  const [position, setPosition] = useState<Position | null>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const lifetime = toast.duration ?? (toast.kind === "error" || toast.kind === "warning" ? 0 : 6000);
  const remaining = useRef(lifetime);
  const Icon = icons[toast.kind];

  useEffect(() => {
    if (!lifetime || hovered || focused || dragging) return;
    const start = performance.now();
    const timer = window.setTimeout(dismiss, Math.max(0, remaining.current));
    return () => {
      window.clearTimeout(timer);
      remaining.current -= performance.now() - start;
    };
  }, [dismiss, dragging, focused, hovered, lifetime]);

  const clampPosition = useCallback((x: number, y: number): Position => {
    const bounds = card.current?.getBoundingClientRect();
    if (!bounds) return { x, y };
    return {
      x: Math.min(Math.max(8, x), Math.max(8, window.innerWidth - bounds.width - 8)),
      y: Math.min(Math.max(8, y), Math.max(8, window.innerHeight - bounds.height - 8)),
    };
  }, []);

  useEffect(() => {
    const resize = () => setPosition((current) => current ? clampPosition(current.x, current.y) : null);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [clampPosition]);

  function startDrag(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || !event.isPrimary) return;
    const bounds = card.current?.getBoundingClientRect();
    if (!bounds) return;
    drag.current = { id: event.pointerId, x: event.clientX - bounds.left, y: event.clientY - bounds.top };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  }

  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    if (drag.current?.id !== event.pointerId) return;
    setPosition(clampPosition(event.clientX - drag.current.x, event.clientY - drag.current.y));
  }

  function moveWithKeyboard(event: KeyboardEvent<HTMLButtonElement>) {
    const steps: Record<string, [number, number]> = {
      ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20],
    };
    if (event.key === "Home") {
      event.preventDefault();
      setPosition(null);
    } else if (steps[event.key]) {
      event.preventDefault();
      const bounds = card.current?.getBoundingClientRect();
      if (bounds) setPosition(clampPosition(bounds.left + steps[event.key][0], bounds.top + steps[event.key][1]));
    }
  }

  return (
    <section
      ref={card}
      className={`global-toast global-toast--${toast.kind}${position ? " global-toast--moved" : ""}`}
      aria-label="Notification"
      style={position ? { left: position.x, right: "auto", top: position.y } : undefined}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          dismiss();
        }
      }}
    >
      <span className="global-toast__icon"><Icon size={19} aria-hidden="true" /></span>
      <div className="global-toast__copy">
        <strong>{toast.title}</strong>
        {toast.message && <span>{toast.message}</span>}
      </div>
      <div className="global-toast__tools">
        <button type="button" className="global-toast__handle" aria-label="Move notification (arrow keys; Home to reset)"
          title="Move notification" onPointerDown={startDrag} onPointerMove={moveDrag}
          onLostPointerCapture={() => { drag.current = null; setDragging(false); }} onKeyDown={moveWithKeyboard}>
          <GripVertical size={17} aria-hidden="true" />
        </button>
        <button type="button" aria-label="Dismiss notification" onClick={dismiss}><X size={17} aria-hidden="true" /></button>
      </div>
    </section>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastRecord | null>(null);
  const nextToastId = useRef(0);
  const showToast = useCallback((input: ToastInput) => {
    const incoming = { ...input, id: ++nextToastId.current, kind: input.kind ?? "info" };
    setToast((previous) => previous?.kind === incoming.kind && previous.title === incoming.title
      && previous.message === incoming.message ? previous : incoming);
  }, []);
  const value = useMemo(() => ({ showToast }), [showToast]);
  const currentId = toast?.id;
  const dismiss = useCallback(() => {
    setToast((current) => current?.id === currentId ? null : current);
  }, [currentId]);

  const announcement = toast ? [toast.title, toast.message].filter(Boolean).join(". ") : "";
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="visually-hidden" role="status" aria-atomic="true">{toast?.kind !== "error" ? announcement : ""}</div>
      <div className="visually-hidden" role="alert" aria-atomic="true">{toast?.kind === "error" ? announcement : ""}</div>
      <div className="global-toast-region">{toast && <Toast key={toast.id} toast={toast} dismiss={dismiss} />}</div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used within a ToastProvider.");
  return context;
}

export const invalidFormToast = { kind: "warning", title: "Correct the highlighted issues" } as const;

/** Bridge an existing action's safe human-facing result to the root popup. */
export function ActionFeedback({ message, kind = "success", title }: {
  message?: string | null;
  kind?: ToastKind;
  title?: string;
}) {
  const { showToast } = useToast();
  const last = useRef("");
  useEffect(() => {
    const signature = message ? JSON.stringify([message, kind, title]) : "";
    if (last.current === signature) return;
    last.current = signature;
    if (message) showToast({
      kind,
      title: title ?? (kind === "error" ? "Action failed" : kind === "warning" ? "Please check your request" : message),
      message: kind === "error" || kind === "warning" || title ? message : undefined,
    });
  }, [kind, message, showToast, title]);
  return null;
}
