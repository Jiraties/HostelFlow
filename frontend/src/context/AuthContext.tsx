import axios from "axios";
import toast from "react-hot-toast";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useRef,
} from "react";

import { API_URL } from "../config/api";
import {
  normalizeUserSettings,
  type UserSettings,
  type SpreadsheetColumnOrders,
} from "../types/userSettings";
import { clearRecentBookings } from "../helpers/recentBookings";
import { invalidateQueryCache } from "../helpers/queryCache";

interface userType {
  userId?: string;
  username: string;
  admin: boolean;
  active?: boolean;
  name: string;
  profilePictureUrl?: string;
  settings: UserSettings;
}

type AuthUserPayload = Omit<userType, "settings"> & {
  settings?: Partial<UserSettings>;
};

type SettingKey = keyof UserSettings;
type SettingSave = {
  confirmed: UserSettings[SettingKey];
  revision: number;
  timer?: number;
  writes: Promise<void>;
};

type AuthContextType = {
  isAuthenticated: boolean;
  user: userType | null;
  login: (user: AuthUserPayload) => void;
  logout: () => void;
  updateAvatar: (userId: string, url: string) => void;
  saveSetting: <K extends SettingKey>(key: K, value: UserSettings[K], notify?: boolean) => void;
  saveColumnOrders: (orders?: SpreadsheetColumnOrders) => void;
  resolveStaffName: (username?: string | null) => string;
};

const AuthContext = createContext<AuthContextType>({
  isAuthenticated: false,
  user: null,
  login: () => {},
  logout: () => {},
  updateAvatar: () => {},
  saveSetting: () => {},
  saveColumnOrders: () => {},
  resolveStaffName: () => "ไม่ทราบชื่อพนักงาน",
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<userType | null>(null);
  const [staffNames, setStaffNames] = useState<Record<string, string>>({});
  const loggedInUsername = user?.username;

  useEffect(() => {
    if (!loggedInUsername) return;

    const controller = new AbortController();
    axios
      .get<{ staff: Array<{ username: string; name?: string }> }>(
        `${API_URL}/auth/staff-directory`,
        { withCredentials: true, signal: controller.signal },
      )
      .then((response) => {
        setStaffNames(
          Object.fromEntries(
            response.data.staff
              .filter((member) => member.username && member.name?.trim())
              .map((member) => [member.username, member.name!.trim()]),
          ),
        );
      })
      .catch((error: unknown) => {
        if (!axios.isCancel(error)) setStaffNames({});
      });

    return () => controller.abort();
  }, [loggedInUsername]);

  // The grid unmounts during navigation. Keep the latest unconfirmed layout
  // with the session, and serialize writes so an older save cannot finish last.
  const layout = useRef<{
    orders: SpreadsheetColumnOrders;
    failed: boolean;
  } | null>(null);
  const writes = useRef(Promise.resolve());
  const saveColumnOrders = useCallback((orders?: SpreadsheetColumnOrders) => {
    if (!user) return;
    const pending = layout.current;
    if (!orders && (!pending?.failed || pending.orders !== user.settings.spreadsheetColumnOrders)) return;
    const next = { orders: orders ?? user.settings.spreadsheetColumnOrders, failed: false };
    layout.current = next;
    if (orders) {
      setUser(current => current && ({
        ...current,
        settings: { ...current.settings, spreadsheetColumnOrders: orders },
      }));
    }
    writes.current = writes.current.then(async () => {
      if (layout.current !== next) return;
      try {
        await axios.patch(API_URL + "/auth/me/settings",
          { spreadsheetColumnOrders: next.orders }, { withCredentials: true });
        if (layout.current === next) layout.current = null;
      } catch {
        if (layout.current !== next) return;
        next.failed = true;
        toast.error("บันทึกลำดับคอลัมน์ไม่สำเร็จ จะลองอีกครั้งเมื่อเปิดตาราง");
      }
    });
  }, [user]);

  // Both pages edit the same session preferences. Debounce per field and
  // serialize writes so a slow previous request cannot win after navigation.
  const pendingSettings = useRef(new Map<SettingKey, SettingSave>());
  const clearSettingSaves = useCallback(() => {
    for (const save of pendingSettings.current.values()) window.clearTimeout(save.timer);
    pendingSettings.current.clear();
  }, []);
  useEffect(() => clearSettingSaves, [clearSettingSaves]);

  const saveSetting = <K extends SettingKey,>(key: K, value: UserSettings[K], notify = false) => {
    if (!user || user.settings[key] === value) return;
    const slider = key === "calendarDensity" || key === "tableDensity";
    const save: SettingSave = pendingSettings.current.get(key) ?? {
      confirmed: user.settings[key], revision: 0, writes: Promise.resolve(),
    };
    pendingSettings.current.set(key, save);
    const revision = ++save.revision;
    const latest = () => pendingSettings.current.get(key) === save && save.revision === revision;
    const apply = (field: UserSettings[SettingKey]) => setUser(current => current && ({
      ...current, settings: { ...current.settings, [key]: field },
    }));
    apply(value);
    window.clearTimeout(save.timer);

    const enqueue = () => {
      save.writes = save.writes.then(async () => {
        if (!latest()) return;
        try {
          // A full response may predate saves to other fields. Keep the local
          // optimistic value and only advance this field's rollback point.
          await axios.patch(API_URL + "/auth/me/settings", { [key]: value }, { withCredentials: true });
          save.confirmed = value;
          if (!latest()) return;
          if (notify) toast.success("บันทึกการตั้งค่าแล้ว");
        } catch (error) {
          if (!latest()) return;
          apply(save.confirmed);
          const response = axios.isAxiosError(error) ? error.response : undefined;
          const fallback = notify ? "บันทึกการตั้งค่าไม่สำเร็จ"
            : slider ? "ไม่สามารถบันทึกขนาดปฏิทินได้" : "ไม่สามารถบันทึกการตั้งค่าปฏิทินได้";
          toast.error(notify && !slider && response?.status === 404
            ? "ไม่พบ API สำหรับบันทึกการตั้งค่า กรุณารีสตาร์ท backend"
            : response?.data?.message || fallback);
        }
        pendingSettings.current.delete(key);
      });
    };
    if (slider) save.timer = window.setTimeout(enqueue, 220);
    else enqueue();
  };

  const login = (userData: AuthUserPayload) => {
    if (userData.username !== user?.username || userData.userId !== user?.userId) clearSettingSaves();
    if (userData.userId !== user?.userId ||
        userData.settings?.spreadsheetColumnOrders !== layout.current?.orders)
      layout.current = null;
    setUser({
      ...userData,
      settings: normalizeUserSettings(userData.settings),
    });
  };

  const updateAvatar = (userId: string, url: string) => {
    setUser(current => current && current.userId === userId
      ? { ...current, profilePictureUrl: url }
      : current);
  };

  const logout = () => {
    clearSettingSaves();
    clearRecentBookings(user?.userId);
    invalidateQueryCache();
    layout.current = null;
    setUser(null);
    setStaffNames({});
  };
  const resolveStaffName = useCallback(
    (username?: string | null) => {
      if (!username) return "ไม่ทราบชื่อพนักงาน";
      if (staffNames[username]) return staffNames[username];
      if (username === user?.username && user.name?.trim()) {
        return user.name.trim();
      }
      return "ไม่ทราบชื่อพนักงาน";
    },
    [staffNames, user?.name, user?.username],
  );

  return (
    <AuthContext.Provider
      value={{ isAuthenticated: !!user, user, login, logout, updateAvatar, saveSetting, saveColumnOrders, resolveStaffName }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  return useContext(AuthContext);
};
