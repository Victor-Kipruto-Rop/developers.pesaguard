import { useEffect, useRef } from "react";
import { useNetworkStatus } from "../../context/NetworkStatusContext";
import { useToast } from "./ToastProvider";

/** Report connectivity transitions through the same popup as other feedback. */
export function NetworkStatusBanner() {
  const { online } = useNetworkStatus();
  const { showToast } = useToast();
  const previous = useRef<boolean | undefined>(undefined);

  useEffect(() => {
    const wasOnline = previous.current;
    previous.current = online;
    if (!online && wasOnline !== false) {
      showToast({ kind: "warning", title: "You’re offline", message: "Some features may be unavailable until your connection returns." });
    } else if (online && wasOnline === false) {
      showToast({ kind: "success", title: "Connection restored" });
    }
  }, [online, showToast]);

  return null;
}
