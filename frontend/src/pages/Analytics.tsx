import { useMemo, useState } from "react";
import MonthInput from "../components/MonthInput";
import { PreferredDateInput } from "../components/PreferredDateInput";
import Modal from "../components/MotionModal";
import PageHeader from "../components/PageHeader";
import usePageTitle from "../hooks/useTitle";
import FinancialBreakdown from "../features/finance/FinancialBreakdown";
import { useAuth } from "../context/AuthContext";
import { useAnalytics } from "../hooks/useAnalytics";
import {
  analyticsPeriodLabel,
  computeAnalyticsPresetRange,
  currentAnalyticsMonth,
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

const PRESET_OPTIONS: { id: AnalyticsPreset; label: string }[] = [
  { id: "month", label: "รายเดือน" },
  { id: "3m", label: "3 เดือน" },
  { id: "6m", label: "6 เดือน" },
  { id: "12m", label: "12 เดือน" },
  { id: "ytd", label: "YTD" },
  { id: "custom", label: "กำหนดเอง" },
];

const TAB_OPTIONS: { id: AnalyticsTab; label: string; icon: string }[] = [
  { id: "overview", label: "Overview", icon: "bx-grid-alt" },
  { id: "revenue", label: "Revenue & Finance", icon: "bx-wallet" },
  { id: "occupancy", label: "Occupancy & Inventory", icon: "bx-bed" },
  { id: "channels", label: "Channels & Guests", icon: "bx-group" },
];

const dateDiffDays = (startDate: string, endDate: string) => {
  const start = Date.parse(`${startDate}T00:00:00+07:00`);
  const end = Date.parse(`${endDate}T00:00:00+07:00`);
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.round((end - start) / 86400000) + 1;
};

const Analytics = () => {
  usePageTitle("HostelFlow · Analytics");
  const { user } = useAuth();

  const initialMonth = useMemo(() => currentAnalyticsMonth(), []);
  const initialRange = useMemo(
    () => computeAnalyticsPresetRange("month", initialMonth),
    [initialMonth],
  );

  const [activeTab, setActiveTab] = useState<AnalyticsTab>("overview");
  const [preset, setPreset] = useState<AnalyticsPreset>("month");
  const [anchorMonth, setAnchorMonth] = useState(initialMonth);
  const [compare, setCompare] = useState<AnalyticsCompareMode>("previous");
  const [startDate, setStartDate] = useState(initialRange.startDate);
  const [endDate, setEndDate] = useState(initialRange.endDate);
  const [customStart, setCustomStart] = useState(initialRange.startDate);
  const [customEnd, setCustomEnd] = useState(initialRange.endDate);
  const [rangeError, setRangeError] = useState("");
  const [revenueDetail, setRevenueDetail] = useState<{ groupKey?: string } | null>(null);

  const query = useMemo<AnalyticsQuery>(
    () => ({ preset, startDate, endDate, compare }),
    [preset, startDate, endDate, compare],
  );

  const { data, loading, error, refresh } = useAnalytics(query, Boolean(user?.admin));
  const periodLabel = analyticsPeriodLabel(startDate, endDate, preset);

  const selectPreset = (nextPreset: AnalyticsPreset) => {
    setRevenueDetail(null);
    setRangeError("");
    setPreset(nextPreset);
    if (nextPreset === "custom") {
      setCustomStart(startDate);
      setCustomEnd(endDate);
      return;
    }
    const nextRange = computeAnalyticsPresetRange(nextPreset, anchorMonth);
    setStartDate(nextRange.startDate);
    setEndDate(nextRange.endDate);
  };

  const selectMonth = (nextMonth: string) => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(nextMonth) || nextMonth < "1901-01" || nextMonth > "9997-12") {
      return;
    }
    setRevenueDetail(null);
    setRangeError("");
    setAnchorMonth(nextMonth);
    const activePreset = preset === "custom" || preset === "ytd" ? "month" : preset;
    if (preset === "custom" || preset === "ytd") setPreset("month");
    const nextRange = computeAnalyticsPresetRange(activePreset, nextMonth);
    setStartDate(nextRange.startDate);
    setEndDate(nextRange.endDate);
  };

  const applyCustomRange = (nextStart: string, nextEnd: string) => {
    setCustomStart(nextStart);
    setCustomEnd(nextEnd);
    if (!nextStart || !nextEnd) {
      setRangeError("กรุณาเลือกทั้งวันเริ่มต้นและวันสิ้นสุด");
      return;
    }
    if (nextStart > nextEnd) {
      setRangeError("วันเริ่มต้นต้องไม่มากกว่าวันสิ้นสุด");
      return;
    }
    const days = dateDiffDays(nextStart, nextEnd);
    if (days > 366) {
      setRangeError("ช่วงวันที่ต้องไม่เกิน 366 วัน");
      return;
    }
    setRangeError("");
    setRevenueDetail(null);
    setStartDate(nextStart);
    setEndDate(nextEnd);
  };

  const openRevenueBreakdown = (groupKey?: string) => setRevenueDetail({ groupKey });
  const closeRevenueBreakdown = () => setRevenueDetail(null);

  const isEmptyPeriod =
    data &&
    data.totalRevenue === 0 &&
    data.channels.every((channel) => channel.bookings === 0) &&
    data.dailyTrend.every((day) => day.occupancy === 0);

  return (
    <main className="home analytics">
      {revenueDetail && (
        <Modal
          open
          className="home__modalCenter"
          onClose={closeRevenueBreakdown}
          aria-label={`รายละเอียดรายได้ ${periodLabel}`}
        >
          <FinancialBreakdown
            key={`${startDate}-${endDate}-${revenueDetail.groupKey || "all"}`}
            mode="monthly"
            startDate={startDate}
            endDate={endDate}
            initialGroupKey={revenueDetail.groupKey}
            contextNote={`ข้อมูลจริง · ${periodLabel} · Expected Stay Revenue`}
            onClose={closeRevenueBreakdown}
          />
        </Modal>
      )}

      <PageHeader
        title={`Analytics | ${periodLabel}`}
        meta={
          <div className="analytics__pageMeta">
            <span>
              อัปเดตล่าสุด{" "}
              {data
                ? new Date(data.generatedAt).toLocaleTimeString("th-TH", {
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone: "Asia/Bangkok",
                  })
                : "--:--"}
            </span>
          </div>
        }
        lastUpdated={data ? new Date(data.generatedAt) : null}
        onRefresh={user?.admin ? refresh : undefined}
      />

      {!user?.admin && (
        <p className="analytics__state" role="status">
          เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถดู Analytics ได้
        </p>
      )}

      {user?.admin && (
        <section className="analytics__toolbar" aria-label="ตัวกรองช่วงเวลาและการเปรียบเทียบ">
          <div className="analytics__toolbarRow">
            <div className="analytics__segmented" role="group" aria-label="ช่วงเวลาที่ต้องการดู">
              {PRESET_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={`analytics__segmentBtn${preset === option.id ? " analytics__segmentBtn--active" : ""}`}
                  aria-pressed={preset === option.id}
                  onClick={() => selectPreset(option.id)}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <div className="analytics__toolbarControls">
              {preset !== "custom" && preset !== "ytd" && (
                <label className="analytics__monthControl">
                  <span>{preset === "month" ? "เดือน" : "สิ้นสุดเดือน"}</span>
                  <MonthInput
                    aria-label="เลือกเดือน Analytics"
                    value={anchorMonth}
                    min="1901-01"
                    max="9997-12"
                    allowClear={false}
                    onChange={selectMonth}
                  />
                </label>
              )}

              {preset === "custom" && (
                <div className="analytics__customRange">
                  <label className="analytics__dateField">
                    <span>ตั้งแต่</span>
                    <PreferredDateInput
                      aria-label="วันเริ่มต้น Analytics"
                      value={customStart}
                      max={customEnd || undefined}
                      allowClear={false}
                      onChange={(value) => applyCustomRange(value, customEnd)}
                    />
                  </label>
                  <label className="analytics__dateField">
                    <span>ถึง</span>
                    <PreferredDateInput
                      aria-label="วันสิ้นสุด Analytics"
                      value={customEnd}
                      min={customStart || undefined}
                      allowClear={false}
                      onChange={(value) => applyCustomRange(customStart, value)}
                    />
                  </label>
                </div>
              )}

              <div className="analytics__segmented" role="group" aria-label="รูปแบบการเปรียบเทียบ">
                <button
                  type="button"
                  className={`analytics__segmentBtn${compare === "previous" ? " analytics__segmentBtn--active" : ""}`}
                  aria-pressed={compare === "previous"}
                  onClick={() => setCompare("previous")}
                >
                  ช่วงก่อนหน้า
                </button>
                <button
                  type="button"
                  className={`analytics__segmentBtn${compare === "yoy" ? " analytics__segmentBtn--active" : ""}`}
                  aria-pressed={compare === "yoy"}
                  onClick={() => setCompare("yoy")}
                >
                  เทียบปีก่อน (YoY)
                </button>
              </div>
            </div>
          </div>

          {rangeError && (
            <p className="analytics__rangeError" role="alert">
              {rangeError}
            </p>
          )}

          <nav className="analytics__tabs" role="tablist" aria-label="หมวดหมู่ Analytics">
            {TAB_OPTIONS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`analytics-tab-${tab.id}`}
                aria-selected={activeTab === tab.id}
                aria-controls={`analytics-panel-${tab.id}`}
                className={`analytics__tabBtn${activeTab === tab.id ? " analytics__tabBtn--active" : ""}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <i className={`bx ${tab.icon}`} aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            ))}
          </nav>
        </section>
      )}

      {user?.admin && error && (
        <div className="analytics__state" role="alert">
          {error}{" "}
          <button type="button" onClick={() => void refresh().catch(() => {})}>
            ลองใหม่
          </button>
        </div>
      )}

      {loading && (
        <p className="analytics__state" role="status">
          กำลังโหลดข้อมูล Analytics…
        </p>
      )}

      {data && (
        <div
          className="analytics__content"
          role="tabpanel"
          id={`analytics-panel-${activeTab}`}
          aria-labelledby={`analytics-tab-${activeTab}`}
          aria-busy={loading}
        >
          {isEmptyPeriod && (
            <p className="analytics__state" role="status">
              ยังไม่มีข้อมูลรายได้หรือการเข้าพักในช่วงเวลานี้
            </p>
          )}
          <p className="analytics__basisNote">
            {periodLabel} ({data.period.days} วัน) · Expected Stay Revenue: ค่าห้องลงวันที่เริ่มเข้าพัก / เริ่มต่อคืน บริการลงวันที่ทำรายการ รวมยอดค้างชำระและหักรายการคืนเงินที่เกี่ยวข้อง · Occupancy คิดตามความจุ {data.capacity} เตียง
          </p>

          {activeTab === "overview" && (
            <AnalyticsOverviewTab
              data={data}
              periodLabel={periodLabel}
              onOpenRevenueBreakdown={openRevenueBreakdown}
              onSwitchTab={setActiveTab}
            />
          )}
          {activeTab === "revenue" && (
            <AnalyticsRevenueTab
              data={data}
              periodLabel={periodLabel}
              onOpenRevenueBreakdown={openRevenueBreakdown}
            />
          )}
          {activeTab === "occupancy" && (
            <AnalyticsOccupancyTab data={data} periodLabel={periodLabel} />
          )}
          {activeTab === "channels" && <AnalyticsChannelsTab data={data} />}
        </div>
      )}
    </main>
  );
};

export default Analytics;
