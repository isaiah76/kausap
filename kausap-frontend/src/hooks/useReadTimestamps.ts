import { useEffect, useMemo, useState } from "react";
import { getReadTimestamps } from "../components/dashboard/inbox/inboxUtils";

/** Per-session "last read" times from localStorage; re-reads when the inbox marks something read. */
export function useReadTimestamps() {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    window.addEventListener("kausap_unread_updated", bump);
    return () => window.removeEventListener("kausap_unread_updated", bump);
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => getReadTimestamps(), [tick]);
}
