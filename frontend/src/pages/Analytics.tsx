import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import useMediaQuery from "@mui/material/useMediaQuery";
import { PreferredDateInput } from "../components/PreferredDateInput";
import Modal from "../components/MotionModal";
import MotionSelect from "../components/MotionSelect";
import MonthInput from "../components/MonthInput";
import PageHeader from "../components/PageHeader";
import { ZoomiesLoader } from "../components/loading/LoadingPrimitives";
import { AnalyticsSkeleton } from "./AnalyticsSkeleton";
import usePageTitle from "../hooks/useTitle";
import FinancialBreakdown from "../features/finance/FinancialBreakdown";
import { useAuth } from "../context/AuthContext";
import { useAnalytics } from "../hooks/useAnalytics";
import { customStyles } from "../helpers/selectStyling";
import {
  analyticsFullDateLabel,
  analyticsMonthLabel,
  analyticsUnambiguousRangeLabel,
  canShiftAnalyticsForward,
  computePresetRange,
  currentAnalyticsMonth,
  fullMonthSpan,
  monthLastDayKey,
  shiftAnalyticsPeriod,
} from "../helpers/analyticsFormatting";
import type {
  AnalyticsCompareMode,
  AnalyticsPreset,
  AnalyticsQuery,
  AnalyticsTab,
} from "../types/analytics";
import AnalyticsOverviewTab from "./AnalyticsOverviewTab";
import AnalyticsRevenueTab from "./AnalyticsRevenueTab";
import AnalyticsOccupancyTab from "./AnalyticsOccupancyTab";
import AnalyticsChannelsTab from "./AnalyticsChannelsTab";
import "./Home.css";
import "./Analytics.css";

const PRESET_OPTIONS: {
  id: Exclude<AnalyticsPreset, "month">;
  label: string;
}[] = [
  { id: "this_month", label: "เดือนนี้" },
  { id: "last_month", label: "เดือนที่แล้ว" },
  { id: "last_3m", label: "3 เดือนล่าสุด (ปิดเดือนแล้ว)" },
  { id: "last_6m", label: "6 เดือนล่าสุด (ปิดเดือนแล้ว)" },
  { id: "last_12m", label: "12 เดือนล่าสุด (ปิดเดือนแล้ว)" },
  { id: "ytd", label: "ตั้งแต่ต้นปี (YTD)" },
  { id: "custom", label: "กำหนดช่วงวันที่เอง" },
];
const MONTH_RANGE_LABEL = { id: "month", label: "รายเดือน" };

const COMPARE_OPTIONS: { id: AnalyticsCompareMode; label: string }[] = [
  { id: "previous", label: "เทียบช่วงเวลาก่อนหน้า" },
  { id: "yoy", label: "เทียบช่วงเดียวกันปีที่แล้ว" },
  { id: "none", label: "ไม่เปรียบเทียบ" },
];

const TAB_OPTIONS: { id: AnalyticsTab; label: string; icon: string }[] = [
  { id: "overview", label: "ภาพรวม", icon: "bx-grid" },
  { id: "revenue", label: "รายได้", icon: "bx-wallet" },
  { id: "occupancy", label: "ห้องพัก", icon: "bx-bed" },
  { id: "channels", label: "ช่องทางและแขก", icon: "bx-group" },
];

const dateDiffDays = (startDate: string, endDate: string) => {
  const start = Date.parse(`${startDate}T00:00:00+07:00`);
  const end = Date.parse(`${endDate}T00:00:00+07:00`);
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.round((end - start) / 86400000) + 1;
};

const isReportDate = (value: string) => {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    value < "1901-01-01" ||
    value > "9997-12-31"
  ) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
};

type ToolbarOption = { id: string; label: string };
const sharedSelectStyles = customStyles<ToolbarOption>();
const periodSelectStyles: typeof sharedSelectStyles = {
  ...sharedSelectStyles,
  control: (provided, state) => ({
    ...sharedSelectStyles.control?.(provided, state),
    minHeight: "2.75rem",
    padding: "0.25rem 0.5rem",
    borderRadius: "0.5rem",
    border: 0,
    background: state.menuIsOpen ? "var(--light-background)" : "transparent",
    boxShadow: "none",
    cursor: "pointer",
    "&:hover": { background: "var(--light-background)" },
  }),
  valueContainer: (provided, state) => ({
    ...sharedSelectStyles.valueContainer?.(provided, state),
    gap: 0,
    padding: "0.2rem 0.1rem",
    overflow: "visible",
  }),
  singleValue: (provided, state) => ({
    ...sharedSelectStyles.singleValue?.(provided, state),
    whiteSpace: "normal",
    overflow: "visible",
    textOverflow: "clip",
    overflowWrap: "anywhere",
    lineHeight: 1.55,
  }),
  dropdownIndicator: (provided) => ({
    ...provided,
    color: "var(--analytics-muted)",
    padding: "0.2rem 0.1rem 0.2rem 0.25rem",
  }),
  menu: (provided, state) => ({
    ...sharedSelectStyles.menu?.(provided, state),
    left: 0,
    width: "max-content",
    minWidth: "13rem",
    maxWidth: "calc(100vw - 2rem)",
  }),
};

const comparisonSelectStyles: typeof sharedSelectStyles = {
  ...periodSelectStyles,
  menu: (provided, state) => ({
    ...periodSelectStyles.menu?.(provided, state),
    left: "auto",
    right: 0,
  }),
};

const Analytics = () => {
  usePageTitle("HostelFlow · Analytics");
  const { user } = useAuth();
  const compactMonth = useMediaQuery("(max-width: 520px)");
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab =
    TAB_OPTIONS.find(({ id }) => id === searchParams.get("section"))?.id ??
    "overview";
  const linkedStart = searchParams.get("startDate") ?? "";
  const linkedEnd = searchParams.get("endDate") ?? "";
  const hasLinkedRange =
    isReportDate(linkedStart) &&
    isReportDate(linkedEnd) &&
    linkedStart <= linkedEnd &&
    dateDiffDays(linkedStart, linkedEnd) <= 366;
  const linkedPreset = searchParams.get("preset");
  const preset =
    linkedPreset === "month"
      ? "month"
      : (PRESET_OPTIONS.find(({ id }) => id === linkedPreset)?.id ??
        (hasLinkedRange ? "custom" : "this_month"));
  const presetOption = PRESET_OPTIONS.find(({ id }) => id === preset) ?? null;
  const { startDate, endDate } = hasLinkedRange
    ? { startDate: linkedStart, endDate: linkedEnd }
    : computePresetRange(preset === "custom" ? "this_month" : preset);
  const selectedMonth =
    fullMonthSpan(startDate, endDate) === 1 ? startDate.slice(0, 7) : "";
  const compareOptions = useMemo(
    () =>
      COMPARE_OPTIONS.map((option) =>
        option.id === "previous" && selectedMonth
          ? { ...option, label: "เทียบเดือนก่อนหน้า" }
          : option,
      ),
    [selectedMonth],
  );
  const compareOption =
    compareOptions.find(({ id }) => id === searchParams.get("compare")) ??
    compareOptions[0];
  const compare = compareOption.id;
  const rangeKey = `${preset}:${startDate}:${endDate}`;
  const [draft, setDraft] = useState<{
    key: string;
    start: string;
    end: string;
    error: string;
  }>();
  const {
    start: customStart,
    end: customEnd,
    error: rangeError,
  } = draft?.key === rangeKey
    ? draft
    : { start: startDate, end: endDate, error: "" };
  const [revenueDetail, setRevenueDetail] = useState<{
    groupKey?: string;
    scope: "actual" | "month";
  } | null>(null);

  const query = useMemo<AnalyticsQuery>(
    () => ({ preset, startDate, endDate, compare }),
    [preset, startDate, endDate, compare],
  );

  const {
    data,
    loading,
    isInitialLoading,
    isRefreshing,
    isStalePeriod,
    error,
    refresh,
    prefetch,
  } = useAnalytics(query, Boolean(user?.admin));

  const selectedLabel = analyticsUnambiguousRangeLabel(startDate, endDate);
  const displayedPeriodLabel = data?.period
    ? analyticsUnambiguousRangeLabel(
        data.period.requestedStartDate,
        data.period.requestedEndDate,
      )
    : selectedLabel;
  const latestMonth = currentAnalyticsMonth();
  const previousPeriod = useMemo(
    () => shiftAnalyticsPeriod(startDate, endDate, preset, -1),
    [startDate, endDate, preset],
  );
  const nextPeriod = useMemo(
    () => shiftAnalyticsPeriod(startDate, endDate, preset, 1),
    [startDate, endDate, preset],
  );
  const canGoPrevious = isReportDate(previousPeriod.startDate);
  const canGoNext = canShiftAnalyticsForward(endDate);

  // Quietly prefetch the previous period once the active period settles so stepping back feels instant.
  useEffect(() => {
    if (!user?.admin || loading || !data || !canGoPrevious) return;
    const timer = window.setTimeout(() => {
      prefetch({ ...previousPeriod, compare });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [
    user?.admin,
    loading,
    data,
    canGoPrevious,
    previousPeriod,
    compare,
    prefetch,
  ]);

  const reportSearch = (
    update: Partial<AnalyticsQuery> & { section?: AnalyticsTab },
  ) => {
    const nextParams = new URLSearchParams(searchParams);
    const report = { section: activeTab, ...query, ...update };
    for (const [key, value] of Object.entries(report))
      nextParams.set(key, value);
    return nextParams.toString();
  };

  const updateReport = (update: Partial<AnalyticsQuery>, replace = false) => {
    setRevenueDetail(null);
    setDraft(undefined);
    setSearchParams(reportSearch(update), {
      preventScrollReset: true,
      replace,
    });
  };

  const handlePresetChange = (nextPreset: AnalyticsPreset) => {
    const nextRange =
      nextPreset === "custom"
        ? { startDate, endDate }
        : computePresetRange(nextPreset);
    updateReport({ ...nextRange, preset: nextPreset });
  };

  const handleNavigate = (direction: -1 | 1) => {
    if (direction === -1 && canGoPrevious) updateReport(previousPeriod);
    if (direction === 1 && canGoNext)
      updateReport(shiftAnalyticsPeriod(startDate, endDate, preset, 1));
  };

  const handleMonthChange = (month: string) => {
    updateReport({
      preset: month === latestMonth ? "this_month" : "month",
      startDate: `${month}-01`,
      endDate: monthLastDayKey(month),
    });
  };

  const applyCustomRange = (nextStart: string, nextEnd: string) => {
    let validationError = "";
    if (!isReportDate(nextStart) || !isReportDate(nextEnd)) {
      validationError = "กรุณาเลือกวันเริ่มต้นและวันสิ้นสุดที่ถูกต้อง";
    } else if (nextStart > nextEnd) {
      validationError = "วันเริ่มต้นต้องไม่มากกว่าวันสิ้นสุด";
    } else if (dateDiffDays(nextStart, nextEnd) > 366) {
      validationError = "ช่วงวันที่ต้องไม่เกิน 366 วัน";
    }
    if (validationError) {
      setDraft({
        key: rangeKey,
        start: nextStart,
        end: nextEnd,
        error: validationError,
      });
      return;
    }
    updateReport({ startDate: nextStart, endDate: nextEnd }, true);
  };

  const openRevenueBreakdown = (
    groupKey?: string,
    scope: "actual" | "month" = "actual",
  ) => {
    setRevenueDetail({ groupKey, scope });
  };
  const closeRevenueBreakdown = () => setRevenueDetail(null);

  const isMonthDrilldown = revenueDetail?.scope === "month";
  const useActualDates = !isMonthDrilldown && data?.period.hasCompletedDays;
  const drilldownStart = useActualDates
    ? data.period.startDate
    : (data?.period.requestedStartDate ?? startDate);
  const drilldownEnd = useActualDates
    ? data.period.endDate
    : (data?.period.requestedEndDate ?? endDate);
  const drilldownBasis = isMonthDrilldown
    ? "ทั้งเดือน · ผลจริงและยอดจองล่วงหน้า"
    : "ผลจริง";

  const isEmptyPeriod =
    data &&
    data.period.hasCompletedDays &&
    (data.monthOutlook?.totalRevenue ?? data.totalRevenue) === 0 &&
    !data.monthOutlook?.occupancy &&
    data.channels.every((channel) => channel.bookings === 0) &&
    data.dailyTrend.every((day) => day.occupancy === 0);

  const showChangeBadges =
    startDate !== `${latestMonth}-01` ||
    endDate !== monthLastDayKey(latestMonth);
  const monthOutlook =
    activeTab === "overview" || activeTab === "revenue"
      ? data?.monthOutlook
      : null;
  const periodControls = (
    <div className="analytics__periodGroup">
      <button
        type="button"
        className="analytics__navArrow"
        onClick={() => handleNavigate(-1)}
        onMouseEnter={() => {
          if (canGoPrevious) prefetch({ ...previousPeriod, compare });
        }}
        onFocus={() => {
          if (canGoPrevious) prefetch({ ...previousPeriod, compare });
        }}
        disabled={!canGoPrevious}
        aria-label="ช่วงเวลาก่อนหน้า"
        title="ช่วงเวลาก่อนหน้า"
      >
        <i
          className="bx bx-caret-left"
          aria-hidden="true"
          style={{ color: "var(--primary)" }}
        />
      </button>

      <MonthInput
        className="analytics__monthPicker"
        aria-label={`เลือกเดือน · ${selectedLabel}`}
        title={selectedLabel}
        value={selectedMonth}
        displayFormat={compactMonth ? "MMM YYYY" : "MMMM YYYY"}
        placeholder={selectedLabel}
        min="1901-01"
        max={latestMonth}
        allowClear={false}
        onChange={handleMonthChange}
      />

      <button
        type="button"
        className="analytics__navArrow"
        onClick={() => handleNavigate(1)}
        onMouseEnter={() => {
          if (canGoNext) prefetch({ ...nextPeriod, compare });
        }}
        onFocus={() => {
          if (canGoNext) prefetch({ ...nextPeriod, compare });
        }}
        disabled={!canGoNext}
        aria-label="ช่วงเวลาถัดไป"
        title={
          canGoNext ? "ช่วงเวลาถัดไป" : "ไม่สามารถเลื่อนไปช่วงเวลาในอนาคตได้"
        }
      >
        <i className="bx bx-caret-right" aria-hidden="true" />
      </button>
    </div>
  );

  return (
    <main className="home analytics">
      {revenueDetail && (
        <Modal
          open
          className="home__modalCenter"
          onClose={closeRevenueBreakdown}
          aria-label={`รายละเอียดรายได้ ${selectedLabel}`}
        >
          <FinancialBreakdown
            key={`${drilldownStart}-${drilldownEnd}-${revenueDetail.groupKey || "all"}`}
            mode="monthly"
            startDate={drilldownStart}
            inclusiveEndDate={drilldownEnd}
            initialGroupKey={revenueDetail.groupKey}
            monthOutlook={isMonthDrilldown}
            contextNote={`${drilldownBasis} · ${analyticsUnambiguousRangeLabel(drilldownStart, drilldownEnd)}`}
            onClose={closeRevenueBreakdown}
          />
        </Modal>
      )}

      <PageHeader
        className="analytics__pageHeader"
        title="Analytics"
        lastUpdated={data ? new Date(data.generatedAt) : null}
        onRefresh={user?.admin ? refresh : undefined}
      />

      {!user?.admin && (
        <p className="analytics__state" role="status">
          เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถดู Analytics ได้
        </p>
      )}

      {user?.admin && (
        <div className="analytics__reportControls">
          <nav className="analytics__tabs" aria-label="หมวดหมู่ Analytics">
            {TAB_OPTIONS.map((tab) => (
              <Link
                key={tab.id}
                id={`analytics-tab-${tab.id}`}
                to={{ search: reportSearch({ section: tab.id }) }}
                aria-current={activeTab === tab.id ? "page" : undefined}
                className="analytics__tabBtn"
                preventScrollReset
              >
                <i className={`bx ${tab.icon}`} aria-hidden="true" />
                <span>{tab.label}</span>
              </Link>
            ))}
          </nav>

          <div className="analytics__periodArea">
            <div className="analytics__periodToolbar">
              <MotionSelect<ToolbarOption>
                className="analytics__rangeSelect"
                aria-label="ช่วงเวลา"
                options={PRESET_OPTIONS}
                value={presetOption ?? MONTH_RANGE_LABEL}
                getOptionValue={({ id }) => id}
                onChange={(option) => {
                  const nextPreset = PRESET_OPTIONS.find(
                    ({ id }) => id === option?.id,
                  );
                  if (nextPreset) handlePresetChange(nextPreset.id);
                }}
                styles={periodSelectStyles}
                isSearchable={false}
                tabSelectsValue={false}
              />
              <div className="analytics__periodOptions">
                {showChangeBadges && (
                  <MotionSelect<ToolbarOption>
                    className="analytics__comparisonSelect"
                    aria-label="เลือกรูปแบบการเปรียบเทียบ"
                    options={compareOptions}
                    value={compareOption}
                    getOptionValue={({ id }) => id}
                    onChange={(option) => {
                      const nextCompare = compareOptions.find(
                        ({ id }) => id === option?.id,
                      );
                      if (nextCompare)
                        updateReport({ compare: nextCompare.id });
                    }}
                    styles={comparisonSelectStyles}
                    isSearchable={false}
                    tabSelectsValue={false}
                  />
                )}
                {periodControls}
              </div>
            </div>
            {preset === "custom" && (
              <div className="analytics__customRange">
                <div className="analytics__dateField">
                  <label htmlFor="analytics-custom-start">ตั้งแต่</label>
                  <PreferredDateInput
                    id="analytics-custom-start"
                    value={customStart}
                    max={customEnd || undefined}
                    allowClear={false}
                    aria-describedby={
                      rangeError ? "analytics-range-error" : undefined
                    }
                    onChange={(value) => applyCustomRange(value, customEnd)}
                  />
                </div>
                <div className="analytics__dateField">
                  <label htmlFor="analytics-custom-end">ถึง</label>
                  <PreferredDateInput
                    id="analytics-custom-end"
                    value={customEnd}
                    min={customStart || undefined}
                    allowClear={false}
                    aria-describedby={
                      rangeError ? "analytics-range-error" : undefined
                    }
                    onChange={(value) => applyCustomRange(customStart, value)}
                  />
                </div>
                {rangeError && (
                  <p
                    id="analytics-range-error"
                    className="analytics__rangeError"
                    role="alert"
                  >
                    {rangeError}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {user?.admin && error && (
        <div className="analytics__state analytics__state--error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => void refresh().catch(() => {})}>
            ลองใหม่
          </button>
        </div>
      )}

      {isInitialLoading && <AnalyticsSkeleton />}

      {data && (
        <div
          className={`analytics__content hf-fadeIn ${isStalePeriod ? "analytics__content--stale" : ""}`.trim()}
          role="region"
          aria-labelledby={`analytics-tab-${activeTab}`}
          aria-busy={isRefreshing}
        >
          {(isRefreshing ||
            isStalePeriod ||
            monthOutlook ||
            !data.period.hasCompletedDays ||
            data.period.isCappedAtCompletedDay) && (
            <div className="analytics__periodStatusBar">
              {(monthOutlook ||
                !data.period.hasCompletedDays ||
                data.period.isCappedAtCompletedDay) && (
                <p className="analytics__periodStatus" role="status">
                  {monthOutlook ? (
                    <>
                      <strong>ทั้งเดือน</strong> ·{" "}
                      {data.period.hasCompletedDays
                        ? `ผลจริงถึง ${analyticsFullDateLabel(data.period.endDate)} + ยอดจองล่วงหน้า`
                        : "ยอดจองล่วงหน้า"}
                      {monthOutlook.previous &&
                        ` · เทียบ ${analyticsMonthLabel(monthOutlook.previous.month)}`}
                    </>
                  ) : data.period.hasCompletedDays ? (
                    `ผลจริงถึง ${analyticsFullDateLabel(data.period.endDate)}`
                  ) : (
                    "ยังไม่มีผลจริงในช่วงนี้"
                  )}
                </p>
              )}

              {isRefreshing ? (
                <ZoomiesLoader
                  active={isRefreshing}
                  width="md"
                  delayMs={isStalePeriod ? 120 : 160}
                  label={
                    isStalePeriod
                      ? `กำลังโหลด ${selectedLabel} · แสดงข้อมูล ${displayedPeriodLabel} ชั่วคราว`
                      : "กำลังอัปเดตข้อมูล..."
                  }
                  className="analytics__refreshIndicator"
                />
              ) : isStalePeriod ? (
                <span className="analytics__staleBadge" role="status">
                  แสดงข้อมูลเดิม: {displayedPeriodLabel}
                </span>
              ) : null}
            </div>
          )}

          {isEmptyPeriod && !isStalePeriod && (
            <p className="analytics__state" role="status">
              ยังไม่มีข้อมูลรายได้หรือการเข้าพักในช่วงเวลานี้
            </p>
          )}

          {activeTab === "overview" && (
            <AnalyticsOverviewTab
              data={data}
              showChangeBadges={
                data.period.requestedStartDate !== `${latestMonth}-01` ||
                data.period.requestedEndDate !== monthLastDayKey(latestMonth)
              }
              periodLabel={displayedPeriodLabel}
              onOpenRevenueBreakdown={openRevenueBreakdown}
            />
          )}
          {activeTab === "revenue" && (
            <AnalyticsRevenueTab
              data={data}
              showChangeBadges={
                data.period.requestedStartDate !== `${latestMonth}-01` ||
                data.period.requestedEndDate !== monthLastDayKey(latestMonth)
              }
              periodLabel={displayedPeriodLabel}
              onOpenRevenueBreakdown={openRevenueBreakdown}
            />
          )}
          {activeTab === "occupancy" && (
            <AnalyticsOccupancyTab
              data={data}
              periodLabel={displayedPeriodLabel}
              showChangeBadges={
                data.period.requestedStartDate !== `${latestMonth}-01` ||
                data.period.requestedEndDate !== monthLastDayKey(latestMonth)
              }
            />
          )}
          {activeTab === "channels" && (
            <AnalyticsChannelsTab
              data={data}
              showChangeBadges={
                data.period.requestedStartDate !== `${latestMonth}-01` ||
                data.period.requestedEndDate !== monthLastDayKey(latestMonth)
              }
            />
          )}
        </div>
      )}
    </main>
  );
};

export default Analytics;
