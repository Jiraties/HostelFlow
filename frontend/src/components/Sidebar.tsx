import { Link, useLocation, useNavigate } from "react-router";
import { useEffect, useState } from "react";
import axios from "axios";
import toast from "react-hot-toast";
import Logo from "./Logo";
import { AppModal, ModalHeader, ModalRoot } from "./modal/AppModal";
import ConfirmationModal from "./ConfirmationModal";
import "./Sidebar.css";
import { useAuth } from "../context/AuthContext";
import { useCommandPalette } from "../context/commandPalette";
import { navigationItems } from "./navigationItems";
import { API_URL } from "../config/api";
import { observeDashboardReads, openingDashboardCount, REVIEW_QUEUE_UPDATED_EVENT } from "../helpers/reviewQueue";

const usesAppleKeyboard = () => {
  if (typeof navigator === "undefined") return false;

  return /Mac|iPhone|iPad|iPod/i.test(
    `${navigator.platform || ""} ${navigator.userAgent || ""}`,
  );
};

const Sidebar = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { openPalette } = useCommandPalette();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [reviewQueueCount, setReviewQueueCount] = useState(0);
  const [bookingReviewCount, setBookingReviewCount] = useState(0);
  const [isAppleKeyboard] = useState(usesAppleKeyboard);
  const sidebarItems = navigationItems.filter(
    (item) => !item.adminOnly || user?.admin,
  );
  const settingsItem = sidebarItems.find((item) => item.link === "/settings");
  const desktopGroups = [
    {
      id: "overview",
      label: "ภาพรวม",
      items: sidebarItems.filter((item) =>
        ["/", "/analytics"].includes(item.link),
      ),
    },
    {
      id: "stays",
      label: "Operations",
      items: sidebarItems.filter((item) =>
        ["/arrivals", "/departures", "/calendar", "/master"].includes(
          item.link,
        ),
      ),
    },
    {
      id: "tools",
      label: "Workspace",
      items: sidebarItems.filter((item) =>
        ["/documents", "/manage"].includes(item.link),
      ),
    },
  ].filter((group) => group.items.length > 0);
  const sidebarItemByLink = new Map(
    sidebarItems.map((item) => [item.link, item]),
  );
  const mobileItems = [
    sidebarItemByLink.get("/"),
    sidebarItemByLink.get("/master"),
    sidebarItemByLink.get(user?.admin ? "/manage" : "/documents"),
    sidebarItemByLink.get("/calendar"),
  ].filter((item) => item !== undefined);
  const mobileItemLinks = new Set(mobileItems.map((item) => item.link));
  const moreItems = sidebarItems.filter(
    (item) => !mobileItemLinks.has(item.link),
  );
  const moreIsActive = moreItems.some(
    (item) => item.link === location.pathname,
  );
  const searchShortcutLabel = isAppleKeyboard ? "⌘ K" : "Ctrl K";

  useEffect(() => {
    let controller: AbortController | undefined;
    let focusTimer: number | undefined;
    let generation = 0;
    let trailing = false;
    let started = false;

    const bookingCount = async (signal: AbortSignal, shared?: Promise<number | null>) => {
      const request = ++generation;
      let count: number | null = null;
      if (shared) {
        // A stalled Dashboard must not prevent the count-only fallback.
        let timer: number | undefined;
        try {
          count = await Promise.race([
            shared,
            new Promise<null>(resolve => {
              timer = window.setTimeout(() => resolve(null), 5000);
            }),
          ]);
        } finally {
          window.clearTimeout(timer);
        }
      }
      if (signal.aborted || request !== generation) return;
      if (count === null) {
        const { data } = await axios.get(API_URL + "/bookings/getNeedsReviewBookings/count", {
          signal, withCredentials: true, timeout: 8000,
        });
        count = data.count;
      }
      if (!signal.aborted && request === generation && count !== null && Number.isFinite(count))
        setBookingReviewCount(Math.max(0, count));
    };

    const financeCount = async (signal: AbortSignal) => {
      const { data } = await axios.get(API_URL + "/finance/sidebar-counts?booking=omit", {
        signal, withCredentials: true, timeout: 8000,
      });
      if (!signal.aborted && Number.isFinite(data.finance))
        setReviewQueueCount(Math.max(0, data.finance));
    };

    const refresh = (initial = false) => {
      if (document.hidden) return;
      if (controller) {
        trailing = true;
        return;
      }
      started = true;
      const next = new AbortController();
      controller = next;
      const shared = initial && user?.userId ? openingDashboardCount(user.userId) : undefined;
      // Publish independently. A failed read leaves only its own previous badge intact.
      void Promise.allSettled([
        bookingCount(next.signal, shared),
        user?.admin && financeCount(next.signal),
      ]).then(() => {
        if (controller !== next) return;
        controller = undefined;
        if (trailing) {
          trailing = false;
          refresh();
        }
      });
    };

    const lifetime = new AbortController();
    const unsubscribe = observeDashboardReads(({ userId, count }) => {
      if (started && !document.hidden && userId === user?.userId)
        void bookingCount(lifetime.signal, count).catch(() => {});
    });

    const invalidate = () => {
      trailing = false;
      generation++;
      window.clearTimeout(initial);
      window.clearTimeout(focusTimer);
      controller?.abort();
      controller = undefined;
      refresh();
    };
    const onFocus = () => {
      window.clearTimeout(focusTimer);
      if (document.hidden) {
        generation++;
        trailing = false;
        controller?.abort();
        controller = undefined;
      } else {
        focusTimer = window.setTimeout(refresh, 50);
      }
    };

    // Let the Dashboard start its list request in this render first.
    const initial = window.setTimeout(() => refresh(true), 0);
    // A stalled request must not suppress polling indefinitely.
    const interval = window.setInterval(invalidate, 60_000);
    window.addEventListener("focus", onFocus);
    window.addEventListener(REVIEW_QUEUE_UPDATED_EVENT, invalidate);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      unsubscribe();
      lifetime.abort();
      controller?.abort();
      window.clearTimeout(focusTimer);
      window.clearTimeout(initial);
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener(REVIEW_QUEUE_UPDATED_EVENT, invalidate);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [user?.admin, user?.userId]);

  useEffect(() => {
    if (!isMoreOpen) return;

    const mobileQuery = window.matchMedia("(max-width: 760px)");
    const closeOnDesktop = (event: MediaQueryListEvent) => {
      if (!event.matches) setIsMoreOpen(false);
    };

    mobileQuery.addEventListener("change", closeOnDesktop);
    return () => mobileQuery.removeEventListener("change", closeOnDesktop);
  }, [isMoreOpen]);

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    setIsLogoutConfirmOpen(false);
    setIsMoreOpen(false);
    try {
      await axios.post(
        `${API_URL}/auth/logout`,
        {},
        { withCredentials: true },
      );
      logout();
      navigate("/");
    } catch (err) {
      toast.error(
        axios.isAxiosError(err)
          ? err.response?.data?.message || "ไม่สามารถออกจากระบบได้"
          : "ไม่สามารถออกจากระบบได้",
      );
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div className={isCollapsed ? "sidebar sidebar--collapsed" : "sidebar"}>
      <div className="sidebar__top">
        {!isCollapsed && <Logo isAbsolute={false} />}
        <button
          className="sidebar__toggle"
          type="button"
          aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          onClick={() => setIsCollapsed((prev) => !prev)}
        >
          <i
            className={
              isCollapsed ? "bx bx-chevrons-right" : "bx bx-chevrons-left"
            }
          />
        </button>
      </div>

      <button
        className="sidebar__searchAction"
        type="button"
        aria-label="เปิดค้นหาทั่วทั้งระบบ"
        aria-keyshortcuts="Control+K Meta+K"
        title={`ค้นหา (${searchShortcutLabel})`}
        onClick={() => openPalette()}
      >
        <i className="bx bx-search" aria-hidden="true" />
        <span className="sidebar__navLabel">ค้นหา</span>
        <kbd aria-hidden="true">{searchShortcutLabel}</kbd>
      </button>

      <nav
        className="sidebar__navList sidebar__navList--desktop"
        aria-label="เมนูหลัก"
      >
        {desktopGroups.map((group) => (
          <section className="sidebar__navGroup" key={group.id}>
            <h2 className="sidebar__groupLabel">{group.label}</h2>
            <ul>
              {group.items.map((item) => (
                <li key={item.id}>
                  <Link
                    to={item.link}
                    title={item.label}
                    aria-current={
                      location.pathname === item.link ? "page" : undefined
                    }
                    className={
                      location.pathname === item.link
                        ? "sidebar__navItem sidebar__navItem--active"
                        : "sidebar__navItem"
                    }
                  >
                    <i className={`bx ${item.icon}`} aria-hidden="true" />
                    <span className="sidebar__navLabel">{item.label}</span>
                    {item.link === "/manage" && reviewQueueCount > 0 && (
                      <span
                        className="sidebar__notificationBadge"
                        aria-label={`${reviewQueueCount} รายการรออนุมัติ`}
                        title={`${reviewQueueCount} รายการรออนุมัติ`}
                      >
                        <span className="sidebar__notificationBadgeValue">
                          {reviewQueueCount > 99 ? "99+" : reviewQueueCount}
                        </span>
                      </span>
                    )}
                    {item.link === "/" && bookingReviewCount > 0 && (
                      <span
                        className="sidebar__notificationBadge"
                        aria-label={`${bookingReviewCount} รายการจองที่ต้องตรวจสอบ`}
                        title={`${bookingReviewCount} รายการจองที่ต้องตรวจสอบ`}
                      >
                        <span className="sidebar__notificationBadgeValue">
                          {bookingReviewCount > 99 ? "99+" : bookingReviewCount}
                        </span>
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </nav>

      {settingsItem && (
        <>
          <p className="sidebar__version">HostelFlow v1.2</p>
          <Link
            to={settingsItem.link}
            title={settingsItem.label}
            aria-current={
              location.pathname === settingsItem.link ? "page" : undefined
            }
            className={
              location.pathname === settingsItem.link
                ? "sidebar__settingsAction sidebar__settingsAction--active"
                : "sidebar__settingsAction"
            }
          >
            <span className="sidebar__settingsIcon" aria-hidden="true">
              <i className={`bx ${settingsItem.icon}`} />
            </span>
            <span className="sidebar__settingsCopy sidebar__navLabel">
              <strong>ตั้งค่า</strong>
            </span>
            <i
              className="bx bx-chevron-right sidebar__settingsChevron"
              aria-hidden="true"
            />
          </Link>
          <button
            type="button"
            className="sidebar__logoutAction"
            title="ออกจากระบบ"
            aria-label="ออกจากระบบ"
            disabled={loggingOut}
            onClick={() => setIsLogoutConfirmOpen(true)}
          >
            <span className="sidebar__settingsIcon" aria-hidden="true">
              <i className="bx bx-arrow-out-right-square-half" />
            </span>
            <span className="sidebar__settingsCopy sidebar__navLabel">
              <strong>{loggingOut ? "กำลังออกจากระบบ..." : "ออกจากระบบ"}</strong>
            </span>
          </button>
        </>
      )}

      <nav className="mobileNav" aria-label="เมนูหลัก">
        {mobileItems.map((item) => (
          <Link
            key={item.id}
            to={item.link}
            aria-current={location.pathname === item.link ? "page" : undefined}
            className={
              location.pathname === item.link
                ? "mobileNav__item mobileNav__item--active"
                : "mobileNav__item"
            }
            onClick={() => setIsMoreOpen(false)}
          >
            <i className={`bx ${item.icon}`} aria-hidden="true" />
            <span>{item.mobileLabel || item.label}</span>
            {item.link === "/manage" && reviewQueueCount > 0 && (
              <span
                className="sidebar__notificationBadge sidebar__notificationBadge--mobileNav"
                aria-label={`${reviewQueueCount} รายการที่ต้องตรวจสอบ`}
                title={`${reviewQueueCount} รายการที่ต้องตรวจสอบ`}
              >
                <span className="sidebar__notificationBadgeValue">
                  {reviewQueueCount > 99 ? "99+" : reviewQueueCount}
                </span>
              </span>
            )}
            {item.link === "/" && bookingReviewCount > 0 && (
              <span
                className="sidebar__notificationBadge sidebar__notificationBadge--mobileNav"
                aria-label={`${bookingReviewCount} รายการจองที่ต้องตรวจสอบ`}
                title={`${bookingReviewCount} รายการจองที่ต้องตรวจสอบ`}
              >
                <span className="sidebar__notificationBadgeValue">
                  {bookingReviewCount > 99 ? "99+" : bookingReviewCount}
                </span>
              </span>
            )}
          </Link>
        ))}
        <button
          className={
            moreIsActive || isMoreOpen
              ? "mobileNav__item mobileNav__item--active"
              : "mobileNav__item"
          }
          type="button"
          aria-haspopup="dialog"
          aria-expanded={isMoreOpen}
          onClick={() => setIsMoreOpen(true)}
        >
          <i className="bx bx-dots-horizontal-rounded" aria-hidden="true" />
          <span>เพิ่มเติม</span>
        </button>
      </nav>

      <AppModal
        open={isMoreOpen}
        onClose={() => setIsMoreOpen(false)}
        className="mobileMore"
        spacing="tight"
      >
        <ModalHeader title="เพิ่มเติม" />
        <div className="mobileMore__grid">
          <button
            className="mobileMore__item mobileMore__item--search"
            type="button"
            onClick={() => {
              setIsMoreOpen(false);
              window.requestAnimationFrame(() => openPalette());
            }}
          >
            <i className="bx bx-search" aria-hidden="true" />
            <span>ค้นหา</span>
          </button>
          {moreItems.map((item) => (
            <Link
              key={item.id}
              to={item.link}
              aria-current={
                location.pathname === item.link ? "page" : undefined
              }
              className={
                location.pathname === item.link
                  ? "mobileMore__item mobileMore__item--active"
                  : "mobileMore__item"
              }
              onClick={() => setIsMoreOpen(false)}
            >
              <i className={`bx ${item.icon}`} aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          ))}
          <button
            className="mobileMore__item mobileMore__item--logout"
            type="button"
            disabled={loggingOut}
            onClick={() => {
              setIsMoreOpen(false);
              setIsLogoutConfirmOpen(true);
            }}
          >
            <i className="bx bx-arrow-out-right-square-half" aria-hidden="true" />
            <span>{loggingOut ? "กำลังออก..." : "ออกจากระบบ"}</span>
          </button>
        </div>
      </AppModal>

      <ModalRoot
        open={isLogoutConfirmOpen}
        onClose={() => {
          if (!loggingOut) setIsLogoutConfirmOpen(false);
        }}
      >
        <ConfirmationModal
          variant="custom"
          destructive
          title="ออกจากระบบใช่ไหม?"
          description="คุณจะต้องเข้าสู่ระบบใหม่อีกครั้งเพื่อใช้งาน HostelFlow"
          confirmText="ออกจากระบบ"
          confirmIcon="bx-arrow-out-right-square-half"
          onClose={() => setIsLogoutConfirmOpen(false)}
          onConfirm={() => void handleLogout()}
        />
      </ModalRoot>
    </div>
  );
};

export default Sidebar;
