import AsyncStorage from "@react-native-async-storage/async-storage";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  type: "admin_broadcast" | "like" | "comment" | "system" | "message" | "follow" | "marketplace" | "live";
  read: boolean;
  createdAt: string;
  refId?: string;
}

const NOTIF_KEY = "mbgramme_notifications";

interface NotificationsContextType {
  notifications: AppNotification[];
  unreadCount: number;
  markAllRead: () => Promise<void>;
  markRead: (id: string) => Promise<void>;
  addNotification: (n: Omit<AppNotification, "id" | "read" | "createdAt">) => Promise<void>;
  broadcastNotification: (title: string, body: string) => Promise<void>;
  refreshNotifications: () => Promise<void>;
}

const NotificationsContext = createContext<NotificationsContextType | null>(null);

export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const load = useCallback(async () => {
    try {
      const stored = await AsyncStorage.getItem(NOTIF_KEY);
      if (stored) setNotifications(JSON.parse(stored));
    } catch {
      //
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (items: AppNotification[]) => {
    setNotifications(items);
    await AsyncStorage.setItem(NOTIF_KEY, JSON.stringify(items));
  };

  const addNotification = useCallback(
    async (n: Omit<AppNotification, "id" | "read" | "createdAt">) => {
      const newN: AppNotification = {
        ...n,
        id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
        read: false,
        createdAt: new Date().toISOString(),
      };
      const stored = await AsyncStorage.getItem(NOTIF_KEY);
      const current: AppNotification[] = stored ? JSON.parse(stored) : [];
      await save([newN, ...current]);
    },
    []
  );

  const broadcastNotification = useCallback(
    async (title: string, body: string) => {
      await addNotification({ title, body, type: "admin_broadcast" });
    },
    [addNotification]
  );

  const markRead = useCallback(
    async (id: string) => {
      const updated = notifications.map((n) =>
        n.id === id ? { ...n, read: true } : n
      );
      await save(updated);
    },
    [notifications]
  );

  const markAllRead = useCallback(async () => {
    const updated = notifications.map((n) => ({ ...n, read: true }));
    await save(updated);
  }, [notifications]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <NotificationsContext.Provider
      value={{
        notifications,
        unreadCount,
        markAllRead,
        markRead,
        addNotification,
        broadcastNotification,
        refreshNotifications: load,
      }}
    >
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications(): NotificationsContextType {
  const ctx = useContext(NotificationsContext);
  if (!ctx) throw new Error("useNotifications must be used within NotificationsProvider");
  return ctx;
}
