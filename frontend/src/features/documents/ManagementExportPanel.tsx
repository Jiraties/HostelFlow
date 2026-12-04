import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import Modal from "../../components/MotionModal";
import ActionButton from "../../components/ActionButton";
import { BouncyLoader } from "../../components/loading/LoadingPrimitives";
import MonthInput from "../../components/MonthInput";
import { PreferredDateInput } from "../../components/PreferredDateInput";
import ExportFilterGroup from "./ExportFilterGroup";
import { paymentMethodOptions, platformOptions } from "../../helpers/options";
import {
  bookingExportIsEmpty,
  bookingExportQuery,
  bookingExportRangeQuery,
  defaultBookingExportFilters,
  exportCategoryOptions,
  exportStatusOptions,
  type BookingExportFilters,
} from "../../helpers/exportFilters";
import { currentReportingDate } from "./documentReports";
import { useDocumentExport } from "./useDocumentExport";

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_KEY_PATTERN = /^\d{4}-\d{2}$/;

const monthDateBounds = (monthKey: string) => {
  const [year, month] = monthKey.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    start: `${monthKey}-01`,
    end: `${monthKey}-${String(lastDay).padStart(2, "0")}`,
  };
};

const fullSingleMonthKey = (startDate: string, endDate: string) => {
  if (!DATE_KEY_PATTERN.test(startDate) || !DATE_KEY_PATTERN.test(endDate)) {
    return null;
  }
  const monthKey = startDate.slice(0, 7);
  if (monthKey !== endDate.slice(0, 7)) return null;
  const bounds = monthDateBounds(monthKey);
  return startDate === bounds.start && endDate === bounds.end ? monthKey : null;
};

const parseInitialExportParams = (searchParams: URLSearchParams) => {
  const defaultMonth = currentReportingDate().slice(0, 7);
  const defaultBounds = monthDateBounds(defaultMonth);
  const isDeepLink = searchParams.get("export") === "bookings";

  if (!isDeepLink) {
    return {
      open: false,
      month: defaultMonth,
      startDate: defaultBounds.start,
      endDate: defaultBounds.end,
    };
  }

  const paramStart = searchParams.get("startDate");
  const paramEnd = searchParams.get("endDate");
  const paramMonth = searchParams.get("month");

  if (
    paramStart &&
    paramEnd &&
    DATE_KEY_PATTERN.test(paramStart) &&
    DATE_KEY_PATTERN.test(paramEnd) &&
    paramStart <= paramEnd
  ) {
    return {
      open: true,
      month: fullSingleMonthKey(paramStart, paramEnd) || "",
      startDate: paramStart,
      endDate: paramEnd,
    };
  }

  if (paramMonth && MONTH_KEY_PATTERN.test(paramMonth)) {
    const bounds = monthDateBounds(paramMonth);
    return {
      open: true,
      month: paramMonth,
      startDate: bounds.start,
      endDate: bounds.end,
    };
  }

  return {
    open: true,
    month: defaultMonth,
    startDate: defaultBounds.start,
    endDate: defaultBounds.end,
  };
};

const ManagementExportPanel = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [initialState] = useState(() => parseInitialExportParams(searchParams));
  const [month, setMonth] = useState(initialState.month);
  const [startDate, setStartDate] = useState(initialState.startDate);
  const [endDate, setEndDate] = useState(initialState.endDate);
  const [filters, setFilters] = useState(defaultBookingExportFilters);
  const [open, setOpen] = useState(initialState.open);
  const [customizing, setCustomizing] = useState(false);
  const [activeGroup, setActiveGroup] = useState<
    keyof BookingExportFilters | null
  >(null);
  const { busy, errors, download, clearError } = useDocumentExport();
  const exporting = Boolean(busy.bookings);
  const empty = bookingExportIsEmpty(filters);
  const invalidRange = !startDate || !endDate || startDate > endDate;

  useEffect(() => {
    if (searchParams.get("export") !== "bookings") return;
    const next = new URLSearchParams(searchParams);
    next.delete("export");
    next.delete("month");
    next.delete("startDate");
    next.delete("endDate");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);
  const groups = [
    {
      key: "bookingChannels",
      id: "export-channels",
      label: "ช่องทางการจอง",
      icon: "bx-globe",
      allLabel: "ทุกช่องทาง",
      options: platformOptions,
    },
    {
      key: "bookingStatuses",
      id: "export-statuses",
      label: "สถานะการจอง",
      icon: "bx-check-circle",
      allLabel: "ทุกสถานะ",
      options: exportStatusOptions,
    },
    {
      key: "paymentMethods",
      id: "export-payment-methods",
      label: "ประเภทการชำระเงิน",
      icon: "bx-wallet",
      allLabel: "ทุกการชำระเงิน",
      options: paymentMethodOptions,
    },
    {
      key: "categories",
      id: "export-categories",
      label: "ประเภทข้อมูล",
      icon: "bx-bed",
      allLabel: "ทุกประเภท",
      options: exportCategoryOptions,
    },
  ] as const;
  const summary = groups
    .map((group) => {
      const count = filters[group.key].length;
      if (count === 0) return `${group.label}: ยังไม่ได้เลือก`;
      if (count === group.options.length) return group.allLabel;
      if (group.key === "bookingStatuses") return `${count} สถานะ`;
      return `${group.label} ${count}/${group.options.length}`;
    })
    .join(" · ");
  const close = () => {
    if (!exporting) setOpen(false);
  };
  const update = (key: keyof BookingExportFilters, value: string[]) => {
    setFilters((previous) => ({ ...previous, [key]: value }));
    clearError("bookings");
  };
  const exportBooking = () => {
    if (empty || invalidRange) return;
    const singleMonth = fullSingleMonthKey(startDate, endDate);
    if (singleMonth) {
      void download({
        key: "bookings",
        endpoint: "getBookingsReport",
        params: bookingExportQuery(singleMonth, filters),
        filename: `bookings-${singleMonth}.xlsx`,
        successMessage: "เริ่มดาวน์โหลดรายงานการจองแล้ว",
        failureMessage: "ไม่สามารถส่งออกรายงานการจองได้ กรุณาลองใหม่",
      });
      return;
    }

    void download({
      key: "bookings",
      endpoint: "getBookingsReport",
      params: bookingExportRangeQuery(startDate, endDate, filters),
      filename: `bookings-${startDate}_to_${endDate}.xlsx`,
      successMessage: "เริ่มดาวน์โหลดรายงานการจองแล้ว",
      failureMessage: "ไม่สามารถส่งออกรายงานการจองได้ กรุณาลองใหม่",
    });
  };

  return (
    <>
      <section
        className="documents__bookingEntry"
        aria-labelledby="documents-management-title"
      >
        <i className="bx bx-file documents__entryIcon" aria-hidden="true" />
        <div className="documents__entryCopy">
          <p className="documents__eyebrow">Booking Data Export</p>
          <h2 id="documents-management-title">ข้อมูลการจอง</h2>
          <p>
            ข้อมูลการเข้าพัก การชำระเงิน และบริการเสริม
            เลือกส่งออกตามเดือนและตัวกรอง
          </p>
        </div>
        <ActionButton
          text="ส่งออก Excel"
          icon="bx-arrow-to-bottom"
          highlight
          onClick={() => {
            setCustomizing(false);
            setActiveGroup(null);
            setOpen(true);
          }}
        />
      </section>
      <Modal
        open={open}
        onClose={close}
        className="home__modalCenter documentExportModal"
        aria-labelledby="documents-export-title"
      >
        <div className="documentExport">
          <header className="documentExport__header">
            <h1 id="documents-export-title" className="checkIn__title">
              ส่งออกข้อมูลการจอง
            </h1>
          </header>
          <div className="documentExport__body" aria-busy={exporting}>
            <div className="documentExport__period">
              <div className="documentExport__monthField">
                <label htmlFor="export-month">เลือกทั้งเดือน</label>
                <MonthInput
                  id="export-month"
                  value={month}
                  placeholder="กำหนดช่วงวันที่เอง"
                  onChange={(value) => {
                    setMonth(value);
                    if (MONTH_KEY_PATTERN.test(value)) {
                      const bounds = monthDateBounds(value);
                      setStartDate(bounds.start);
                      setEndDate(bounds.end);
                    }
                    clearError("bookings");
                  }}
                  disabled={exporting}
                  className="boxInput"
                />
              </div>
              <div className="documentExport__dateRange">
                <div className="documentExport__dateLabels">
                  <label htmlFor="export-start-date">จากวันที่</label>
                  <label htmlFor="export-end-date">ถึงวันที่</label>
                </div>
                <div className="documentExport__dateInputs">
                  <PreferredDateInput
                    id="export-start-date"
                    value={startDate}
                    max={endDate || undefined}
                    allowClear={false}
                    disabled={exporting}
                    className="boxInput documentExport__dateInput"
                    onChange={(value) => {
                      setStartDate(value);
                      setMonth(fullSingleMonthKey(value, endDate) || "");
                      clearError("bookings");
                    }}
                  />
                  <PreferredDateInput
                    id="export-end-date"
                    value={endDate}
                    min={startDate || undefined}
                    allowClear={false}
                    disabled={exporting}
                    className="boxInput documentExport__dateInput"
                    onChange={(value) => {
                      setEndDate(value);
                      setMonth(fullSingleMonthKey(startDate, value) || "");
                      clearError("bookings");
                    }}
                  />
                </div>
              </div>
            </div>
            <div
              className={`documentExport__filterCard${customizing ? " documentExport__filterCard--open" : ""}`}
            >
              <button
                type="button"
                className="documentExport__filterToggle"
                aria-expanded={customizing}
                aria-controls="export-filters"
                disabled={exporting}
                onClick={() => {
                  setCustomizing(!customizing);
                  setActiveGroup(null);
                }}
              >
                <span className="documentExport__filterToggleLead">
                  <span className="documentExport__filterIcon" aria-hidden="true">
                    <i className="bx bx-slider-alt" />
                  </span>
                  <span>
                    <span className="documentExport__filterLabel">ตัวกรอง</span>
                    <span
                      className="documentExport__filterSummary"
                      aria-live="polite"
                    >
                      {summary}
                    </span>
                  </span>
                </span>
                <i
                  className={`bx bx-chevron-${customizing ? "up" : "down"} documentExport__filterAction`}
                  aria-hidden="true"
                />
              </button>
              {customizing && (
                <section
                  id="export-filters"
                  className="documentFilters"
                  aria-label="ปรับตัวกรอง"
                >
                  {groups.map((group) => (
                    <ExportFilterGroup
                      key={group.key}
                      id={group.id}
                      label={group.label}
                      icon={group.icon}
                      allLabel={group.allLabel}
                      options={group.options}
                      value={filters[group.key]}
                      onChange={(value) => update(group.key, value)}
                      disabled={exporting}
                      expanded={activeGroup === group.key}
                      onToggle={() =>
                        setActiveGroup(
                          activeGroup === group.key ? null : group.key,
                        )
                      }
                    />
                  ))}
                </section>
              )}
            </div>
          </div>
          <footer className="documentExport__footer">
            <div className="documentExport__feedback" aria-live="polite">
              {exporting && (
                <BouncyLoader
                  size="sm"
                  tone="brand"
                  message="กำลังสร้างรายงาน Excel..."
                />
              )}
              {!exporting && invalidRange && (
                <p className="formField__error">
                  วันเริ่มต้นต้องไม่มากกว่าวันสิ้นสุด
                </p>
              )}
              {!exporting && !invalidRange && empty && (
                <p className="formField__error">
                  เลือกอย่างน้อย 1 รายการในแต่ละตัวกรอง
                </p>
              )}
              {!exporting && errors.bookings && (
                <p className="formField__error" role="alert">
                  {errors.bookings}
                </p>
              )}
            </div>
            <div className="documentExport__buttons">
              <ActionButton
                text="ยกเลิก"
                icon="bx-x"
                onClick={close}
                disabled={exporting}
              />
              <ActionButton
                text="ส่งออก Excel"
                icon="bx-arrow-to-bottom"
                highlight
                onClick={exportBooking}
                disabled={exporting || empty || invalidRange}
              />
            </div>
          </footer>
        </div>
      </Modal>
    </>
  );
};

export default ManagementExportPanel;
