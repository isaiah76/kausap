import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { io, type Socket } from "socket.io-client";
import { useAuth } from "./AuthContext";

const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  undefined;

const SocketContext = createContext<Socket | null>(null);

/**
 * One socket.io connection shared across the whole dashboard. Previously
 * InboxTab and DashboardSidebar each opened their own connection, which
 * meant two authenticated sockets per session for no reason. Anything that
 * needs live updates should use useSocketEvent() below instead of creating
 * its own `io(...)` client.
 */
export function SocketProvider({ children }: { children: ReactNode }) {
  const { currentUser } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    if (!currentUser) {
      socketRef.current?.disconnect();
      socketRef.current = null;
      setSocket(null);
      return;
    }

    // The session cookie authenticates the socket; a legacy stored token still works.
    const legacyToken = localStorage.getItem("kausap_token");
    const s = io(SOCKET_URL, {
      withCredentials: true,
      auth: legacyToken ? { token: legacyToken } : undefined,
    });
    socketRef.current = s;
    setSocket(s);

    return () => {
      s.disconnect();
      socketRef.current = null;
    };
    // Reconnect only when the logged-in user actually changes, not on every
    // render of whatever happens to consume this context.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id]);

  return (
    <SocketContext.Provider value={socket}>{children}</SocketContext.Provider>
  );
}

export function useSocket() {
  return useContext(SocketContext);
}

/**
 * Subscribe to a socket event for as long as the calling component is
 * mounted. Safe to call before the socket has connected — it (re)attaches
 * automatically once the shared connection becomes available, and always
 * calls the latest version of `handler` (no stale-closure surprises).
 *
 *   useSocketEvent("message_received", (payload) => { ... });
 */
export function useSocketEvent<T = any>(event: string, handler: (payload: T) => void) {
  const socket = useSocket();
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!socket) return;
    const wrapped = (payload: T) => handlerRef.current(payload);
    socket.on(event, wrapped);
    return () => {
      socket.off(event, wrapped);
    };
  }, [socket, event]);
}
