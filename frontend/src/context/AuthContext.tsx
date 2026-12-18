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
  type Density,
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

type DensityKey = "calendarDensity" | "tableDensity";
type DensitySave = {
  confirmed: Density;
  timer?: number;
  writes: Promise<void>;
};

type AuthContextType = {
  isAuthenticated: boolean;
  user: userType | null;
  login: (user: AuthUserPayload) => void;
  logout: () => void;
  saveDensity: (key: DensityKey, value: Density, notify?: boolean) => void;
  saveColumnOrders: (orders?: SpreadsheetColumnOrders) => void;
  resolveStaffName: (username?: string | null) => string;
};

const AuthContext = createContext<AuthContextType>({
  isAuthenticated: false,
  user: null,
  login: () => {},
  logout: () => {},
  saveDensity: () => {},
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
  const densities = useRef(new Map<DensityKey, DensitySave>());
  const clearDensitySaves = useCallback(() => {
    for (const save of densities.current.values()) window.clearTimeout(save.timer);
    densities.current.clear();
  }, []);
  useEffect(() => clearDensitySaves, [clearDensitySaves]);

  const saveDensity = (key: DensityKey, value: Density, notify = false) => {
    if (!user || user.settings[key] === value) return;
    const save: DensitySave = densities.current.get(key) ?? {
      confirmed: user.settings[key], writes: Promise.resolve(),
    };
    densities.current.set(key, save);
    const apply = (density: Density) => setUser(current => current && ({
      ...current, settings: { ...current.settings, [key]: density },
    }));
    apply(value);
    window.clearTimeout(save.timer);
    const latest = () => densities.current.get(key) === save && save.timer === timer;
    const timer = window.setTimeout(() => {
      save.writes = save.writes.then(async () => {
        if (!latest()) return;
        try {
          await axios.patch(API_URL + "/auth/me/settings", { [key]: value }, { withCredentials: true });
          save.confirmed = value;
          if (!latest()) return;
          apply(value);
          if (notify) toast.success("บันทึกการตั้งค่าแล้ว");
        } catch (error) {
          if (!latest()) return;
          apply(save.confirmed);
          const message = axios.isAxiosError(error) && error.response?.data?.message;
          toast.error(message || (notify ? "บันทึกการตั้งค่าไม่สำเร็จ" : "ไม่สามารถบันทึกขนาดปฏิทินได้"));
        }
        densities.current.delete(key);
      });
    }, 220);
    save.timer = timer;
  };

  const login = (userData: AuthUserPayload) => {
    if (userData.username !== user?.username || userData.userId !== user?.userId) clearDensitySaves();
    if (userData.userId !== user?.userId ||
        userData.settings?.spreadsheetColumnOrders !== layout.current?.orders)
      layout.current = null;
    setUser({
      ...userData,
      settings: normalizeUserSettings(userData.settings),
    });
  };

  const logout = () => {
    clearDensitySaves();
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
      value={{ isAuthenticated: !!user, user, login, logout, saveDensity, saveColumnOrders, resolveStaffName }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  return useContext(AuthContext);
};
