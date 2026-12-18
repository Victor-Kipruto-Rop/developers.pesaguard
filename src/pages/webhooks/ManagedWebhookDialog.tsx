import { useEffect, useRef, type ReactNode } from "react";

export function ManagedWebhookDialog({ titleId, drawer = false, locked = false, onClose, children }: {
  titleId: string; drawer?: boolean; locked?: boolean; onClose: () => void; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement;
    dialog?.showModal();
    return () => {
      if (dialog?.open) dialog.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  return <dialog ref={ref} aria-labelledby={titleId}
    className={`webhooks-dialog managed-webhook-dialog${drawer ? " managed-webhook-dialog--drawer" : ""}`}
    onCancel={event => { event.preventDefault(); if (!locked) onClose(); }}
    onClick={event => { if (event.target !== event.currentTarget || locked) return;
      const box = event.currentTarget.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onClose();
    }}>
    {children}
  </dialog>;
}
