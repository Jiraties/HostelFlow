import { useMemo, useState } from "react";
import { PreferredDateInput } from "../components/PreferredDateInput";
import Modal from "../components/MotionModal";
import PageHeader from "../components/PageHeader";
import usePageTitle from "../hooks/useTitle";
import FinancialBreakdown from "../features/finance/FinancialBreakdown";
import { useAuth } from "../context/AuthContext";
import { useAnalytics } from "../hooks/useAnalytics";
import {
  analyticsFullDateLabel,
  analyticsUnambiguousRangeLabel,
  canShiftAnalyticsForward,
  computePresetRange,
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

const PRESET_OPTIONS: { id: AnalyticsPreset; label: string }[] = [
  { id: "this_month", label: "เดือนนี้" },
  { id: "last_month", label: "เดือนที่แล้ว" },
  { id: "last_3m", label: "3 เดือนล่าสุด (ปิดเดือนแล้ว)" },
  { id: "last_6m", label: "6 เดือนล่าสุด (ปิดเดือนแล้ว)" },
  { id: "last_12m", label: "12 เดือนล่าสุด (ปิดเดือนแล้ว)" },
  { id: "ytd", label: "ตั้งแต่ต้นปี (YTD)" },
  { id: "custom", label: "กำหนดช่วงวันที่เอง" },
];

const COMPARE_OPTIONS: { id: AnalyticsCompareMode; label: string }[] = [
  { id: "previous", label: "เทียบช่วงเวลาก่อนหน้า" },
  { id: "yoy", label: "เทียบช่วงเดียวกันปีที่แล้ว" },
  { id: "none", label: "ไม่เปรียบเทียบ" },
];

const TAB_OPTIONS: { id: AnalyticsTab; label: string; icon: string }[] = [
  { id: "overview", label: "ภาพรวม", icon: "bx-grid-alt" },
  { id: "revenue", label: "รายได้และการเงิน", icon: "bx-wallet" },
  { id: "occupancy", label: "Occupancy และห้องพัก", icon: "bx-bed" },
  { id: "channels", label: "ช่องทางและแขก", icon: "bx-group" },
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

  // Default to latest completed calendar month in Asia/Bangkok
  const initialRange = useMemo(() => computePresetRange("last_month"), []);

  const [activeTab, setActiveTab] = useState<AnalyticsTab>("overview");
  const [preset, setPreset] = useState<AnalyticsPreset>("last_month");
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

  const selectedLabel = analyticsUnambiguousRangeLabel(startDate, endDate);
  const canGoNext = canShiftAnalyticsForward(endDate);

  const handlePresetChange = (nextPreset: AnalyticsPreset) => {
    setRevenueDetail(null);
    setRangeError("");
    setPreset(nextPreset);
    if (nextPreset === "custom") {
      setCustomStart(startDate);
      setCustomEnd(endDate);
      return;
    }
    const nextRange = computePresetRange(nextPreset);
    setStartDate(nextRange.startDate);
    setEndDate(nextRange.endDate);
  };

  const handleNavigate = (direction: -1 | 1) => {
    if (direction === 1 && !canGoNext) return;
    setRevenueDetail(null);
    setRangeError("");
    const shifted = shiftAnalyticsPeriod(startDate, endDate, preset, direction);
    setStartDate(shifted.startDate);
    setEndDate(shifted.endDate);
    setCustomStart(shifted.startDate);
    setCustomEnd(shifted.endDate);
    setPreset(shifted.preset);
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
    if (dateDiffDays(nextStart, nextEnd) > 366) {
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

  const drilldownStart = data?.period.hasCompletedDays ? data.period.startDate : startDate;
  const drilldownEnd = data?.period.hasCompletedDays ? data.period.endDate : endDate;

  const isEmptyPeriod =
    data &&
    data.period.hasCompletedDays &&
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
          aria-label={`รายละเอียดรายได้ ${selectedLabel}`}
        >
          <FinancialBreakdown
            key={`${drilldownStart}-${drilldownEnd}-${revenueDetail.groupKey || "all"}`}
            mode="monthly"
            startDate={drilldownStart}
            inclusiveEndDate={drilldownEnd}
            initialGroupKey={revenueDetail.groupKey}
            contextNote={`ข้อมูลจริง · ${analyticsUnambiguousRangeLabel(drilldownStart, drilldownEnd)} · Total Revenue`}
            onClose={closeRevenueBreakdown}
          />
        </Modal>
      )}

      <PageHeader
        title="Analytics"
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
        <section className="analytics__toolbar" aria-label="ตัวเลือกช่วงเวลาและการเปรียบเทียบ">
          <div className="analytics__toolbarRow">
            <div className="analytics__periodGroup">
              <button
                type="button"
                className="analytics__navArrow"
                onClick={() => handleNavigate(-1)}
                aria-label="ช่วงเวลาก่อนหน้า"
                title="ช่วงเวลาก่อนหน้า"
              >
                <i className="bx bx-chevron-left" aria-hidden="true" />
              </button>

              <label className="analytics__selectWrap">
                <span className="analytics__srOnly">ช่วงเวลา</span>
                <select
                  className="analytics__select"
                  value={preset}
                  onChange={(e) => handlePresetChange(e.target.value as AnalyticsPreset)}
                  aria-label="เลือกช่วงเวลา"
                >
                  {PRESET_OPTIONS.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                className="analytics__navArrow"
                onClick={() => handleNavigate(1)}
                disabled={!canGoNext}
                aria-label="ช่วงเวลาถัดไป"
                title={canGoNext ? "ช่วงเวลาถัดไป" : "ไม่สามารถเลื่อนไปช่วงเวลาในอนาคตได้"}
              >
                <i className="bx bx-chevron-right" aria-hidden="true" />
              </button>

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
            </div>

            <label className="analytics__compareWrap">
              <span className="analytics__compareLabel">เปรียบเทียบ</span>
              <select
                className="analytics__select"
                value={compare}
                onChange={(e) => setCompare(e.target.value as AnalyticsCompareMode)}
                aria-label="เลือกรูปแบบการเปรียบเทียบ"
              >
                {COMPARE_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="analytics__periodCaption">
            <span>
              <strong>{selectedLabel}</strong>
              {data?.period.isCappedAtCompletedDay && data.period.hasCompletedDays && (
                <>
                  {" "}
                  (ข้อมูลย้อนหลังถึง{" "}
                  <strong>{analyticsFullDateLabel(data.period.endDate)}</strong>)
                </>
              )}
            </span>
            {data?.comparison.enabled && data.comparison.startDate && data.comparison.endDate && (
              <span className="analytics__captionDivider">
                · เทียบกับ{" "}
                <strong>
                  {analyticsUnambiguousRangeLabel(
                    data.comparison.startDate,
                    data.comparison.endDate,
                  )}
                </strong>
                {!data.comparison.hasData && " (ไม่มีข้อมูลย้อนหลัง)"}
              </span>
            )}
            {compare === "none" && (
              <span className="analytics__captionDivider">· ปิดการเปรียบเทียบ</span>
            )}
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
          {!data.period.hasCompletedDays && (
            <div className="analytics__cutoffBanner" role="status">
              <i className="bx bx-info-circle" aria-hidden="true" />
              <span>
                <strong>{selectedLabel}</strong> ยังไม่มีวันที่เสร็จสิ้นแล้ว (วันนี้คือ{" "}
                {analyticsFullDateLabel(data.period.today)}) ตัวชี้วัดย้อนหลังจึงแสดงเป็น 0 และแยกยอดการจองที่มีอยู่แล้วไว้ในส่วน{" "}
                <strong>On-the-books</strong> ด้านล่าง
              </span>
            </div>
          )}

          {data.period.hasCompletedDays && data.period.isCappedAtCompletedDay && (
            <div className="analytics__cutoffBanner" role="status">
              <i className="bx bx-info-circle" aria-hidden="true" />
              <span>
                ตัวชี้วัดย้อนหลังนับเฉพาะวันที่เสร็จสิ้นแล้วจนถึง{" "}
                <strong>{analyticsFullDateLabel(data.period.endDate)}</strong> ({data.period.days}{" "}
                วัน) และเปรียบเทียบกับจำนวนวันที่เท่ากัน เพื่อไม่ให้นำการจองอนาคตมารวมกับผลประกอบการจริง
              </span>
            </div>
          )}

          {isEmptyPeriod && (
            <p className="analytics__state" role="status">
              ยังไม่มีข้อมูลรายได้หรือการเข้าพักในช่วงเวลานี้
            </p>
          )}

          {activeTab === "overview" && (
            <AnalyticsOverviewTab
              data={data}
              periodLabel={selectedLabel}
              onOpenRevenueBreakdown={openRevenueBreakdown}
              onSwitchTab={setActiveTab}
            />
          )}
          {activeTab === "revenue" && (
            <AnalyticsRevenueTab
              data={data}
              periodLabel={selectedLabel}
              onOpenRevenueBreakdown={openRevenueBreakdown}
            />
          )}
          {activeTab === "occupancy" && (
            <AnalyticsOccupancyTab data={data} periodLabel={selectedLabel} />
          )}
          {activeTab === "channels" && <AnalyticsChannelsTab data={data} />}
        </div>
      )}
    </main>
  );
};

export default Analytics;
