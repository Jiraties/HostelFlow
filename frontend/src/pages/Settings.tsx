import "./Settings.css";
import Select from "../components/MotionSelect";
import { customStyles, type OptionType } from "../helpers/selectStyling";
import axios from "axios";
import { useAuth } from "../context/AuthContext";
import { useNavigate } from "react-router";
import { API_URL } from "../config/api";
import { profilePictureUrl } from "../helpers/profilePictureUrl";
import { useEffect, useRef, useState } from "react";
import { SquircleLoader } from "../components/loading/LoadingPrimitives";
import RecentActivities from "../features/activities/RecentActivities";
import PageHeader from "../components/PageHeader";
import usePageTitle from "../hooks/useTitle";
import SettingsItem from "../features/settings/SettingsItem";
import CalendarAppearanceControls from "../features/calendar/CalendarAppearanceControls";
import toast from "react-hot-toast";
import { paymentMethodOptions, platformOptions } from "../helpers/options";
import { navigationItems } from "../components/navigationItems";
import {
  CALENDAR_DENSITY_LEVELS,
  defaultUserSettings,
  type CalendarDensity,
  type Density,
  type UserSettings,
} from "../types/userSettings";
import { calendarDensityLabels } from "../features/calendar/CalendarAppearanceControls";

const baseSelectStyles = customStyles<OptionType>();
const settingsSelectStyles: ReturnType<typeof customStyles<OptionType>> = {
  ...baseSelectStyles,
  control: (provided, state) => ({
    ...baseSelectStyles.control?.(provided, state),
    minHeight: "2.55rem",
    padding: "0.2rem 0.35rem",
    boxShadow: state.isFocused
      ? "var(--light-shadow), 0 0 0 2px var(--primary-color)"
      : "var(--light-shadow)",
  }),
  dropdownIndicator: (provided) => ({ ...provided, color: "#777" }),
};

const dateFormatOptions: { value: UserSettings["dateFormat"]; label: string }[] = [
  { value: "dd/MM/yyyy", label: "dd/mm/yyyy" },
  { value: "d MMM yyyy", label: "d mmm yyyy" },
];

const generalSelectFields: {
  key: "defaultPlatformId" | "defaultPaymentMethod";
  label: string;
  options: { value: string; label: string }[];
}[] = [
  {
    key: "defaultPlatformId",
    label: "ช่องทางการจองเริ่มต้น",
    options: [
      { value: "", label: "ไม่ตั้งค่าเริ่มต้น" },
      ...platformOptions.map((option) => ({
        value: option.value,
        label: option.label,
      })),
    ],
  },
  {
    key: "defaultPaymentMethod",
    label: "ช่องทางการชำระเงินเริ่มต้น",
    options: [
      { value: "", label: "ไม่ตั้งค่าเริ่มต้น" },
      ...paymentMethodOptions.map((option) => ({
        value: option.value,
        label: option.label,
      })),
    ],
  },
];

const Settings = () => {
  usePageTitle("HostelFlow · ตั้งค่า");
  const { logout, user, login } = useAuth();
  const navigate = useNavigate();
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const densitySaveTimerRef = useRef<number | undefined>(undefined);
  const densityRollbackUserRef = useRef<typeof user>(null);
  const tableDensitySaveTimerRef = useRef<number | undefined>(undefined);
  const tableDensityRollbackUserRef = useRef<typeof user>(null);

  useEffect(() => {
    return () => {
      window.clearTimeout(densitySaveTimerRef.current);
      window.clearTimeout(tableDensitySaveTimerRef.current);
    };
  }, []);

  const initialPageOptions = navigationItems
    .filter((item) => item.link !== "/settings" && (!item.adminOnly || Boolean(user?.admin)))
    .map((item) => ({
      value: item.link,
      label: item.label,
    }));

  const visibleSettingsFields = [
    {
      key: "initialPage" as const,
      label: "หน้าเริ่มต้นเมื่อเปิดแอป",
      options: initialPageOptions,
    },
    ...generalSelectFields,
  ];

  const logoutHandler = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await axios.post(
        `${API_URL}/auth/logout`,
        {},
        {
          withCredentials: true,
        },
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

  const setProfilePicture = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const image = event.target.files?.[0];
    event.target.value = "";

    if (!image || uploadingAvatar) return;

    setUploadingAvatar(true);
    try {
      const formData = new FormData();
      formData.append("profilePicture", image);

      await axios.patch(`${API_URL}/auth/me/profile-picture`, formData, {
        withCredentials: true,
        headers: { "Content-Type": "multipart/form-data" },
      });

      const response = await axios.get(`${API_URL}/auth/me`, {
        withCredentials: true,
      });

      if (response.data.user) {
        login(response.data.user);
      }
      toast.success("อัปเดตรูปโปรไฟล์แล้ว");
    } catch (err) {
      toast.error(
        axios.isAxiosError(err)
          ? err.response?.data?.message || "ไม่สามารถอัปโหลดรูปโปรไฟล์ได้"
          : "ไม่สามารถอัปโหลดรูปโปรไฟล์ได้",
      );
    } finally {
      setUploadingAvatar(false);
    }
  };

  const updateSetting = async <K extends keyof UserSettings>(
    key: K,
    value: UserSettings[K],
  ) => {
    if (!user) return;

    const previousUser = user;
    const optimisticUser = {
      ...user,
      settings: {
        ...user.settings,
        [key]: value,
      },
    };

    login(optimisticUser);

    try {
      const response = await axios.patch(
        `${API_URL}/auth/me/settings`,
        { [key]: value },
        { withCredentials: true },
      );

      login({
        ...response.data.user,
        settings: {
          ...(response.data.user?.settings || {}),
          [key]: value,
        },
      });
      toast.success("บันทึกการตั้งค่าแล้ว");
    } catch (err) {
      login(previousUser);
      const errorMessage = axios.isAxiosError(err)
        ? err.response?.status === 404
          ? "ไม่พบ API สำหรับบันทึกการตั้งค่า กรุณารีสตาร์ท backend"
          : err.response?.data?.message || "บันทึกการตั้งค่าไม่สำเร็จ"
        : "บันทึกการตั้งค่าไม่สำเร็จ";

      toast.error(errorMessage);
    }
  };

  const updateCalendarDensity = (nextDensity: CalendarDensity) => {
    if (!user) return;
    if (!densityRollbackUserRef.current) {
      densityRollbackUserRef.current = user;
    }

    login({
      ...user,
      settings: {
        ...user.settings,
        calendarDensity: nextDensity,
      },
    });

    window.clearTimeout(densitySaveTimerRef.current);
    densitySaveTimerRef.current = window.setTimeout(async () => {
      const rollbackUser = densityRollbackUserRef.current;
      densityRollbackUserRef.current = null;
      try {
        const response = await axios.patch(
          `${API_URL}/auth/me/settings`,
          { calendarDensity: nextDensity },
          { withCredentials: true },
        );
        login({
          ...response.data.user,
          settings: {
            ...(response.data.user?.settings || {}),
            calendarDensity: nextDensity,
          },
        });
        toast.success("บันทึกการตั้งค่าแล้ว");
      } catch (err) {
        if (rollbackUser) login(rollbackUser);
        const errorMessage = axios.isAxiosError(err)
          ? err.response?.data?.message || "บันทึกการตั้งค่าไม่สำเร็จ"
          : "บันทึกการตั้งค่าไม่สำเร็จ";
        toast.error(errorMessage);
      }
    }, 220);
  };

  const updateTableDensity = (nextDensity: Density) => {
    if (!user) return;
    if (!tableDensityRollbackUserRef.current) {
      tableDensityRollbackUserRef.current = user;
    }

    login({
      ...user,
      settings: {
        ...user.settings,
        tableDensity: nextDensity,
      },
    });

    window.clearTimeout(tableDensitySaveTimerRef.current);
    tableDensitySaveTimerRef.current = window.setTimeout(async () => {
      const rollbackUser = tableDensityRollbackUserRef.current;
      tableDensityRollbackUserRef.current = null;
      try {
        const response = await axios.patch(
          `${API_URL}/auth/me/settings`,
          { tableDensity: nextDensity },
          { withCredentials: true },
        );
        login({
          ...response.data.user,
          settings: {
            ...(response.data.user?.settings || {}),
            tableDensity: nextDensity,
          },
        });
        toast.success("บันทึกการตั้งค่าแล้ว");
      } catch (err) {
        if (rollbackUser) login(rollbackUser);
        const errorMessage = axios.isAxiosError(err)
          ? err.response?.data?.message || "บันทึกการตั้งค่าไม่สำเร็จ"
          : "บันทึกการตั้งค่าไม่สำเร็จ";
        toast.error(errorMessage);
      }
    }, 220);
  };

  const currentTableDensity: Density =
    user?.settings.tableDensity || defaultUserSettings.tableDensity;
  const tableDensityIndex = Math.max(
    0,
    CALENDAR_DENSITY_LEVELS.indexOf(currentTableDensity),
  );
  const tableDensityFill = `${
    (tableDensityIndex / (CALENDAR_DENSITY_LEVELS.length - 1)) * 100
  }%`;

  return (
    <main className="settings">
      <PageHeader title="ตั้งค่า และ ประวัติ" />
      <div className="settings__grid">
        <div className="settings__list">
          <div className="settings__profile">
            <label
              className="settings__profilePicture--wrapper"
              aria-busy={uploadingAvatar || undefined}
            >
              <input
                type="file"
                accept="image/*"
                className="settings__profilePicture--upload"
                disabled={uploadingAvatar}
                onChange={setProfilePicture}
              />
              <img
                className="settings__profilePicture"
                src={profilePictureUrl(user?.profilePictureUrl)}
                alt=""
              />
              <span
                className="settings__profilePictureOverlay"
                style={uploadingAvatar ? { opacity: 1 } : undefined}
              >
                {uploadingAvatar ? (
                  <SquircleLoader size="md" tone="inverse" label="กำลังอัปโหลดรูปโปรไฟล์" />
                ) : (
                  <i className="bx bx-camera" aria-hidden="true" />
                )}
              </span>
            </label>
            <div>
              <h3>
                {user?.name}{" "}
                {user?.admin && (
                  <span className="settings__adminTag">Admin</span>
                )}
              </h3>
              <p>@{user?.username}</p>
            </div>
          </div>

          <SettingsItem
            label="ออกจากระบบ"
            buttonLabel="ออกจากระบบ"
            action={logoutHandler}
            icon="bx-arrow-out-right-square-half"
            buttonClassName="settings__logout"
            loading={loggingOut}
          />

          <hr className="settings__separator" />

          <section className="settings__section" aria-labelledby="general-settings-heading">
            <div className="settings__sectionHeader">
              <h2 id="general-settings-heading">
                <i className="bx bx-slider-alt" aria-hidden="true" />
                การตั้งค่าทั่วไป
              </h2>
            </div>
            <div className="settings__fields">
              {visibleSettingsFields.map((field) => (
                <label className="settings__field" key={field.key} htmlFor={`setting-${field.key}`}>
                  <span className="settings__fieldCopy">
                    <span className="settings__fieldLabel">{field.label}</span>
                  </span>
                  <span className="settings__selectWrap">
                    <Select<OptionType>
                      inputId={`setting-${field.key}`}
                      instanceId={`setting-${field.key}`}
                      className="settings__select"
                      classNamePrefix="settingsSelect"
                      styles={settingsSelectStyles}
                      options={field.options}
                      value={field.options.find((option) => option.value === String(user?.settings[field.key] ?? "")) || null}
                      isSearchable={false}
                      menuPortalTarget={document.body}
                      onChange={(option) => {
                        if (option) updateSetting(field.key, option.value as UserSettings[typeof field.key]);
                      }}
                    />
                  </span>
                </label>
              ))}
              <div className="settings__field">
                <span className="settings__fieldCopy">
                  <span className="settings__fieldLabel">รูปแบบวันที่</span>
                </span>
                <div
                  className="settings__segment"
                  role="group"
                  aria-label="รูปแบบวันที่"
                >
                  {dateFormatOptions.map((opt) => {
                    const active =
                      (user?.settings.dateFormat ||
                        defaultUserSettings.dateFormat) === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={active}
                        className={`settings__segmentBtn${active ? " is-active" : ""}`}
                        onClick={() => {
                          if (!active) updateSetting("dateFormat", opt.value);
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          <hr className="settings__separator" />

          <section className="settings__section" aria-labelledby="calendar-appearance-heading">
            <div className="settings__sectionHeader">
              <h2 id="calendar-appearance-heading">
                <i className="bx bx-calendar" aria-hidden="true" />
                การแสดงผลปฏิทิน
              </h2>
            </div>
            <CalendarAppearanceControls
              variant="settings"
              bookingPeek={
                user?.settings.calendarBookingPeek ??
                defaultUserSettings.calendarBookingPeek
              }
              showNoteIndicator={
                user?.settings.calendarShowNoteIndicator ??
                defaultUserSettings.calendarShowNoteIndicator
              }
              highlightMoved={
                user?.settings.calendarHighlightMoved ??
                defaultUserSettings.calendarHighlightMoved
              }
              colorMode={
                user?.settings.calendarColorMode ||
                defaultUserSettings.calendarColorMode
              }
              density={
                user?.settings.calendarDensity ||
                defaultUserSettings.calendarDensity
              }
              onBookingPeekChange={(enabled) =>
                updateSetting("calendarBookingPeek", enabled)
              }
              onShowNoteIndicatorChange={(enabled) =>
                updateSetting("calendarShowNoteIndicator", enabled)
              }
              onHighlightMovedChange={(enabled) =>
                updateSetting("calendarHighlightMoved", enabled)
              }
              onColorModeChange={(mode) =>
                updateSetting("calendarColorMode", mode)
              }
              onDensityChange={updateCalendarDensity}
            />
          </section>

          <hr className="settings__separator" />

          <section className="settings__section" aria-labelledby="table-settings-heading">
            <div className="settings__sectionHeader">
              <h2 id="table-settings-heading">
                <i className="bx bx-table" aria-hidden="true" />
                ตารางข้อมูล
              </h2>
            </div>
            <div className="settings__fields">
              <div className="calendarAppearance--settings">
                <div className="calendarAppearance__row calendarAppearance__row--slider">
                  <div className="calendarAppearance__sliderHead">
                    <label
                      className="calendarAppearance__label"
                      htmlFor="table-density-slider"
                    >
                      ความหนาแน่นตาราง
                    </label>
                    <span className="calendarAppearance__sizeValue">
                      {calendarDensityLabels[currentTableDensity]}
                    </span>
                  </div>
                  <div className="calendarAppearance__sliderWrap">
                    <span className="calendarAppearance__sliderEnd" aria-hidden="true">
                      กระชับ
                    </span>
                    <div
                      className="calendarAppearance__sliderTrackBox"
                      style={{ "--slider-fill": tableDensityFill } as React.CSSProperties}
                    >
                      <div className="calendarAppearance__sliderTicks" aria-hidden="true">
                        {CALENDAR_DENSITY_LEVELS.map((level, idx) => (
                          <span
                            key={level}
                            className={`calendarAppearance__sliderTick${
                              idx <= tableDensityIndex ? " is-filled" : ""
                            }`}
                          />
                        ))}
                      </div>
                      <input
                        id="table-density-slider"
                        className="calendarAppearance__slider"
                        type="range"
                        min={0}
                        max={CALENDAR_DENSITY_LEVELS.length - 1}
                        step={1}
                        value={tableDensityIndex}
                        aria-label="ความหนาแน่นตาราง"
                        aria-valuetext={`${calendarDensityLabels[currentTableDensity]} (${tableDensityIndex + 1} จาก ${CALENDAR_DENSITY_LEVELS.length})`}
                        onChange={(event) => {
                          const nextLevel =
                            CALENDAR_DENSITY_LEVELS[Number(event.target.value)];
                          if (nextLevel && nextLevel !== currentTableDensity) {
                            updateTableDensity(nextLevel);
                          }
                        }}
                      />
                    </div>
                    <span className="calendarAppearance__sliderEnd" aria-hidden="true">
                      กว้าง
                    </span>
                  </div>
                </div>
              </div>
              <SettingsItem
                label="รูปแบบคอลัมน์ตาราง"
                buttonLabel="คืนค่าเริ่มต้น"
                action={() => updateSetting("spreadsheetColumnOrders", {})}
                icon="bx-reset"
                buttonClassName="settings__resetLayout"
              />
            </div>
          </section>
        </div>
        <RecentActivities />
      </div>
    </main>
  );
};

export default Settings;
