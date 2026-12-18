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

type AuthContextType = {
  isAuthenticated: boolean;
  user: userType | null;
  login: (user: AuthUserPayload) => void;
  logout: () => void;
  saveColumnOrders: (orders?: SpreadsheetColumnOrders) => void;
  resolveStaffName: (username?: string | null) => string;
  resolveStaffAvatar: (username?: string | null) => string | undefined;
};

const AuthContext = createContext<AuthContextType>({
  isAuthenticated: false,
  user: null,
  login: () => {},
  logout: () => {},
  saveColumnOrders: () => {},
  resolveStaffName: () => "ไม่ทราบชื่อพนักงาน",
  resolveStaffAvatar: () => undefined,
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<userType | null>(null);
  const [staffNames, setStaffNames] = useState<Record<string, string>>({});
  const [staffAvatars, setStaffAvatars] = useState<Record<string, string>>({});
  const loggedInUsername = user?.username;

  useEffect(() => {
    if (!loggedInUsername) return;

    const controller = new AbortController();
    axios
      .get<{
        staff: Array<{
          username: string;
          name?: string;
          profilePictureUrl?: string;
        }>;
      }>(`${API_URL}/auth/staff-directory`, {
        withCredentials: true,
        signal: controller.signal,
      })
      .then((response) => {
        setStaffNames(
          Object.fromEntries(
            response.data.staff
              .filter((member) => member.username && member.name?.trim())
              .map((member) => [member.username, member.name!.trim()]),
          ),
        );
        setStaffAvatars(
          Object.fromEntries(
            response.data.staff
              .filter((member) => member.username && member.profilePictureUrl)
              .map((member) => [member.username, member.profilePictureUrl!]),
          ),
        );
      })
      .catch((error: unknown) => {
        if (!axios.isCancel(error)) {
          setStaffNames({});
          setStaffAvatars({});
        }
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

  const login = (userData: AuthUserPayload) => {
    if (userData.userId !== user?.userId ||
        userData.settings?.spreadsheetColumnOrders !== layout.current?.orders)
      layout.current = null;
    setUser({
      ...userData,
      settings: normalizeUserSettings(userData.settings),
    });
  };

  const logout = () => {
    clearRecentBookings(user?.userId);
    invalidateQueryCache();
    layout.current = null;
    setUser(null);
    setStaffNames({});
    setStaffAvatars({});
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
  const resolveStaffAvatar = useCallback(
    (username?: string | null) => {
      if (!username) return undefined;
      if (staffAvatars[username]) return staffAvatars[username];
      if (username === user?.username && user.profilePictureUrl) {
        return user.profilePictureUrl;
      }
      return undefined;
    },
    [staffAvatars, user?.profilePictureUrl, user?.username],
  );

  return (
    <AuthContext.Provider
      value={{
        isAuthenticated: !!user,
        user,
        login,
        logout,
        saveColumnOrders,
        resolveStaffName,
        resolveStaffAvatar,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  return useContext(AuthContext);
};
