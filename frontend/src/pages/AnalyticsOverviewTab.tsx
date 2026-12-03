import { useState } from "react";
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { AnalyticsResponse, AnalyticsTrendMetric, AnalyticsTrendPoint } from "../types/analytics";
import {
  analyticsCompactMoney,
  analyticsDateLabel,
  analyticsMoney,
  analyticsTrendAxisLabel,
  analyticsUnambiguousRangeLabel,
  analyticsWholeMoney,
} from "../helpers/analyticsFormatting";
import AnalyticsKpiCard, { AnalyticsInfo } from "./AnalyticsKpiCard";
import AnalyticsForwardOutlook from "./AnalyticsForwardOutlook";

const METRIC_CONFIG: Record<
  AnalyticsTrendMetric,
  {
    label: string;
    currentKey: "revenue" | "occupancy" | "adr" | "revpab";
    previousKey: "previousRevenue" | "previousOccupancy" | "previousAdr" | "previousRevpab";
    isPercent: boolean;
    formatValue: (v: number) => string;
    formatAxis: (v: number) => string;
  }
> = {
  revenue: {
    label: "Total Revenue",
    currentKey: "revenue",
    previousKey: "previousRevenue",
    isPercent: false,
    formatValue: (v) => analyticsMoney(v),
    formatAxis: (v) => analyticsCompactMoney(v),
  },
  occupancy: {
    label: "Occupancy",
    currentKey: "occupancy",
    previousKey: "previousOccupancy",
    isPercent: true,
    formatValue: (v) => `${v.toFixed(1)}%`,
    formatAxis: (v) => `${v}%`,
  },
  adr: {
    label: "ADR",
    currentKey: "adr",
    previousKey: "previousAdr",
    isPercent: false,
    formatValue: (v) => analyticsMoney(v),
    formatAxis: (v) => analyticsCompactMoney(v),
  },
  revpab: {
    label: "RevPAB",
    currentKey: "revpab",
    previousKey: "previousRevpab",
    isPercent: false,
    formatValue: (v) => analyticsMoney(v),
    formatAxis: (v) => analyticsCompactMoney(v),
  },
};

const AnalyticsOverviewTab = ({
  data,
  showChangeBadges,
  periodLabel,
  onOpenRevenueBreakdown,
}: {
  data: AnalyticsResponse;
  showChangeBadges: boolean;
  periodLabel: string;
  onOpenRevenueBreakdown: (groupKey?: string) => void;
}) => {
  const [metric, setMetric] = useState<AnalyticsTrendMetric>("revenue");
  const activeMetric = METRIC_CONFIG[metric];

  const isCurrentMonth = Boolean(data.period.isCurrentMonth);
  const showComparison = data.comparison.enabled;
  const comparisonHasData = data.comparison.hasData;
  const kpis = data.stats;
  const prev = data.stats.previous;
  const canOpenBreakdown = data.period.hasCompletedDays;

  const MAX_PIE_CATEGORIES = 9;
  const positiveAll = data.revenueGroups
    .filter((group) => group.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  const negativeRevenue = data.revenueGroups.filter((group) => group.amount < 0);
  const positiveRevenue =
    positiveAll.length > MAX_PIE_CATEGORIES
      ? [
          ...positiveAll.slice(0, MAX_PIE_CATEGORIES - 1),
          {
            label: "อื่นๆ",
            amount: Number(
              positiveAll
                .slice(MAX_PIE_CATEGORIES - 1)
                .reduce((sum, g) => sum + g.amount, 0)
                .toFixed(2),
            ),
            color: "#cbd5e1",
            groupKey: "__others__" as string | null,
          },
        ]
      : positiveAll;
  const displayedRevenueGroups = [...positiveRevenue, ...negativeRevenue];
  const grossRevenue = positiveAll.reduce((sum, group) => sum + group.amount, 0);

  const granularityLabel =
    data.trendSeries.granularity === "month"
      ? "รายเดือน"
      : data.trendSeries.granularity === "week"
        ? "รายสัปดาห์"
        : "รายวัน";

  const chartData = data.trendSeries.points.map((pt) => ({
    ...pt,
    historicalValue: pt.isFuture ? null : pt[activeMetric.currentKey],
    futureValue: pt.isFuture ? pt[activeMetric.currentKey] : null,
    comparisonValue: pt.isFuture ? null : pt[activeMetric.previousKey],
  }));

  const hasComparisonSeries =
    showComparison &&
    comparisonHasData &&
    chartData.some((pt) => pt.comparisonValue !== null);

  const hasFutureSeries = chartData.some((pt) => pt.isFuture);
  const dailyTrend = data.trendSeries.granularity === "day";

  return (
    <>
      {data.onTheBooks && (
        <section className="analytics__onTheBooksStrip" aria-label="การจองล่วงหน้า On-the-books">
          <div className="analytics__onTheBooksLead">
            <span className="analytics__onTheBooksBadge">On-the-books</span>
            <div>
              <strong>
                การจองที่มีอยู่แล้วสำหรับช่วง{" "}
                {analyticsUnambiguousRangeLabel(data.onTheBooks.startDate, data.onTheBooks.endDate)}
              </strong>
              <p>แสดงแยกจากผลจริง</p>
            </div>
          </div>
          <div className="analytics__onTheBooksMetrics">
            <div>
              <span>รายได้ตามการจอง</span>
              <strong>{analyticsWholeMoney(data.onTheBooks.stayRevenue)}</strong>
            </div>
            <div>
              <span>Occupancy ตามการจอง</span>
              <strong>{data.onTheBooks.occupancy.toFixed(1)}%</strong>
            </div>
            <div>
              <span>จองแล้ว</span>
              <strong>{data.onTheBooks.reservedBedNights.toLocaleString("en-US")} bednights</strong>
            </div>
          </div>
        </section>
      )}

      <section className="analytics__stats" aria-label="ตัวชี้วัดหลัก Analytics">
        <div className="analytics__statsGrid analytics__statsGrid--six">
          <AnalyticsKpiCard
            label="Total Revenue"
            value={analyticsWholeMoney(data.stats.totalRevenue ?? data.stats.stayRevenue)}
            helper="รายได้รวม: ค่าห้องนับตามวันเข้าพัก · ขยายคืนนับตามวันเริ่มขยาย · บริการ ขายหน้าร้าน ค่าบัตร ปัดเศษนับตามวันที่ทำรายการ · ค่าธรรมเนียม No-Show และยกเลิกนับเฉพาะยอดที่มีสิทธิ์เก็บจริง (ไม่รวมเงินมัดจำ)"
            guideId="total_revenue"
            monthOutlook={isCurrentMonth}
            change={data.stats.changes.stayRevenue}
            previousValue={prev ? analyticsWholeMoney(prev.stayRevenue) : null}
            showComparison={showComparison}
            showChangeBadges={showChangeBadges}
            comparisonHasData={comparisonHasData}
            onClick={canOpenBreakdown ? () => onOpenRevenueBreakdown() : undefined}
            clickAriaLabel={`ดูรายละเอียดรายได้รวม ${periodLabel}`}
          />
          <AnalyticsKpiCard
            label="ยอดรับชำระแล้ว"
            value={analyticsWholeMoney(kpis.collectedRevenue)}
            subtext={`เก็บได้ ${kpis.collectionRate.toFixed(1)}%`}
            change={data.stats.changes.collectedRevenue}
            previousValue={prev ? analyticsWholeMoney(prev.collectedRevenue) : null}
            showComparison={showComparison}
            showChangeBadges={showChangeBadges}
            comparisonHasData={comparisonHasData}
          />
          <AnalyticsKpiCard
            label="ยอดค้างชำระ"
            value={analyticsWholeMoney(kpis.outstandingBalance)}
            change={data.stats.changes.outstandingBalance}
            lowerIsBetter
            previousValue={prev ? analyticsWholeMoney(prev.outstandingBalance) : null}
            showComparison={showComparison}
            showChangeBadges={showChangeBadges}
            comparisonHasData={comparisonHasData}
          />
          <AnalyticsKpiCard
            label="Occupancy"
            value={`${kpis.occupancy.toFixed(1)}%`}
            helper="สัดส่วนความจุเตียงที่ขายได้ต่อคืนในช่วงวันที่เสร็จสิ้นแล้ว"
            guideId="occupancy"
            monthOutlook={isCurrentMonth}
            change={data.stats.changes.occupancy}
            unit="pts"
            previousValue={prev ? `${prev.occupancy.toFixed(1)}%` : null}
            showComparison={showComparison}
            showChangeBadges={showChangeBadges}
            comparisonHasData={comparisonHasData}
          />
          <AnalyticsKpiCard
            label="RevPAB"
            value={analyticsWholeMoney(kpis.revpab)}
            helper="รายได้ค่าห้องสุทธิ (ไม่รวมบริการ ค่าธรรมเนียม No-Show/ยกเลิก และค่าบัตร) ÷ (จำนวนเตียงพร้อมขาย × จำนวนวัน)"
            guideId="revpab"
            monthOutlook={isCurrentMonth}
            change={data.stats.changes.revpab}
            previousValue={prev ? analyticsWholeMoney(prev.revpab) : null}
            showComparison={showComparison}
            showChangeBadges={showChangeBadges}
            comparisonHasData={comparisonHasData}
          />
          <AnalyticsKpiCard
            label="ADR"
            value={analyticsWholeMoney(kpis.adr)}
            helper="Average Daily Rate = รายได้ค่าห้องสุทธิ (ไม่รวมบริการ ค่าธรรมเนียม No-Show/ยกเลิก และค่าบัตร) ÷ จำนวน bed-nights ที่ขายได้"
            guideId="adr"
            monthOutlook={isCurrentMonth}
            change={data.stats.changes.adr}
            previousValue={prev ? analyticsWholeMoney(prev.adr) : null}
            showComparison={showComparison}
            showChangeBadges={showChangeBadges}
            comparisonHasData={comparisonHasData}
          />
        </div>
      </section>

      <section className="analytics__trendPanel" aria-label="แนวโน้มผลประกอบการ">
        <div className="analytics__chartHeader">
          <div>
            <h2 className="analytics__title">
              แนวโน้มผลประกอบการ
              <span className="analytics__granularityTag">{granularityLabel}</span>
            </h2>
          </div>

          <div className="analytics__chartControls">
            <div className="analytics__segmented" role="group" aria-label="เลือกตัวชี้วัดบนกราฟ">
              {(["revenue", "occupancy", "adr", "revpab"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`analytics__segmentBtn${metric === m ? " analytics__segmentBtn--active" : ""}`}
                  aria-pressed={metric === m}
                  onClick={() => setMetric(m)}
                >
                  {METRIC_CONFIG[m].label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="analytics__trendLegend">
          <span>
            <i className="analytics__trendLegendBar" />
            {activeMetric.label} (ย้อนหลัง)
          </span>
          {hasFutureSeries && (
            <span>
              <i className="analytics__trendLegendFuture" />
              On-the-books (อนาคต)
            </span>
          )}
          {hasComparisonSeries && (
            <span>
              <i className="analytics__trendLegendDashed" />
              {data.period.compare === "yoy" ? "ช่วงเดียวกันปีก่อน" : "ช่วงก่อนหน้า"}
            </span>
          )}
        </div>

        <div
          className="analytics__chartWrapper"
          role="img"
          aria-label={`แนวโน้ม ${activeMetric.label} ${periodLabel}`}
        >
          <ResponsiveContainer width="100%" height={280}>
            <ComposedChart
              data={chartData}
              barCategoryGap={dailyTrend ? "40%" : "26%"}
              margin={{ top: 16, right: 16, bottom: 0, left: 0 }}
            >
              <CartesianGrid
                stroke="#e7e7e7"
                strokeOpacity={0.65}
                strokeDasharray="4 4"
                vertical={false}
              />
              <XAxis
                dataKey="key"
                tickFormatter={(value) =>
                  analyticsTrendAxisLabel(String(value), data.trendSeries.granularity)
                }
                minTickGap={28}
                axisLine={false}
                tickLine={false}
                tick={{ fill: "#777777", fontSize: 12 }}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                width={58}
                domain={activeMetric.isPercent ? [0, 100] : [0, "auto"]}
                tick={{ fill: "#777777", fontSize: 12 }}
                tickFormatter={(value: number) => activeMetric.formatAxis(value)}
              />
              <Tooltip
                cursor={{ fill: "rgba(15, 23, 42, 0.04)", radius: 10 }}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const pt = payload[0].payload as AnalyticsTrendPoint & {
                    historicalValue: number | null;
                    futureValue: number | null;
                    comparisonValue: number | null;
                  };
                  const currentRange =
                    pt.startDate === pt.endDate
                      ? analyticsDateLabel(pt.startDate)
                      : `${analyticsDateLabel(pt.startDate)} – ${analyticsDateLabel(pt.endDate)}`;
                  const compRange =
                    pt.previousStartDate && pt.previousEndDate
                      ? pt.previousStartDate === pt.previousEndDate
                        ? analyticsDateLabel(pt.previousStartDate)
                        : `${analyticsDateLabel(pt.previousStartDate)} – ${analyticsDateLabel(pt.previousEndDate)}`
                      : null;

                  return (
                    <div className="analytics__customTooltip">
                      <p className="analytics__customTooltipDate">
                        {currentRange}
                        {pt.isPartial && <span className="analytics__tooltipTag">ไม่เต็มช่วง</span>}
                        {pt.isFuture && <span className="analytics__tooltipTag">On-the-books</span>}
                      </p>
                      <div className="analytics__customTooltipRow">
                        <span>{pt.isFuture ? `${activeMetric.label} (ตามการจอง)` : activeMetric.label}</span>
                        <strong>{activeMetric.formatValue(pt[activeMetric.currentKey])}</strong>
                      </div>
                      {!pt.isFuture && pt.comparisonValue !== null && (
                        <div className="analytics__customTooltipRow analytics__customTooltipRow--muted">
                          <span>{compRange ? `ช่วงก่อนหน้า (${compRange})` : "ช่วงเปรียบเทียบ"}</span>
                          <strong>{activeMetric.formatValue(pt.comparisonValue)}</strong>
                        </div>
                      )}
                    </div>
                  );
                }}
              />
              {data.trendSeries.todayBoundaryKey && (
                <ReferenceLine
                  x={data.trendSeries.todayBoundaryKey}
                  stroke="#727982"
                  strokeDasharray="4 4"
                  label={{
                    value: "วันนี้",
                    position: "top",
                    fill: "#727982",
                    fontSize: 11,
                  }}
                />
              )}
              {metric === "revenue" ? (
                <>
                  <Bar
                    dataKey="historicalValue"
                    stackId="revenue"
                    name={activeMetric.label}
                    fill="var(--primary-color)"
                    radius={[8, 8, 0, 0]}
                    maxBarSize={dailyTrend ? 10 : 26}
                  />
                  {hasFutureSeries && (
                    <Bar
                      dataKey="futureValue"
                      stackId="revenue"
                      name="On-the-books"
                      fill="color-mix(in srgb, var(--primary-color) 20%, #ffffff)"
                      stroke="var(--primary-color)"
                      strokeDasharray="4 3"
                      strokeWidth={1.5}
                      radius={[8, 8, 0, 0]}
                      maxBarSize={dailyTrend ? 10 : 26}
                    />
                  )}
                </>
              ) : (
                <>
                  <Line
                    type="monotone"
                    dataKey="historicalValue"
                    name={activeMetric.label}
                    stroke="var(--analytics-occupancy-color)"
                    strokeWidth={3}
                    strokeLinecap="round"
                    dot={data.trendSeries.granularity === "month" ? { r: 4, fill: "var(--analytics-occupancy-color)" } : false}
                    activeDot={{ r: 5, fill: "var(--analytics-occupancy-color)" }}
                    connectNulls={false}
                  />
                  {hasFutureSeries && (
                    <Line
                      type="monotone"
                      dataKey="futureValue"
                      name="On-the-books"
                      stroke="var(--primary-color)"
                      strokeOpacity={0.55}
                      strokeWidth={2.5}
                      strokeDasharray="5 4"
                      dot={false}
                      connectNulls={false}
                    />
                  )}
                </>
              )}
              {hasComparisonSeries && (
                <Line
                  type="monotone"
                  dataKey="comparisonValue"
                  name="Comparison"
                  stroke="#94a0ad"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={false}
                  activeDot={{ r: 4, fill: "#727982" }}
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="analytics__detailPanel" aria-labelledby="analytics-overview-breakdown">
        <div className="analytics__detailHeader">
          <h2 className="analytics__title" id="analytics-overview-breakdown">
            สัดส่วนรายได้
            <AnalyticsInfo
              guideId="revenue_breakdown"
              description={`สัดส่วนรายได้ตามประเภทบริการ · วงแหวนแสดงรายการยอดบวก ยอดติดลบแสดงแยกในรายการด้านข้าง · ยอดรวมหลังปรับปรุง ${analyticsMoney(data.totalRevenue)}`}
            />
          </h2>
        </div>
        <div className="analytics__breakdownBody">
          <div
            className="analytics__donut"
            role="group"
            aria-label={`สัดส่วนรายการรายได้ยอดบวก ${analyticsMoney(grossRevenue)}`}
          >
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={positiveRevenue}
                  dataKey="amount"
                  nameKey="label"
                  innerRadius="73%"
                  outerRadius="98%"
                  startAngle={90}
                  endAngle={-270}
                  paddingAngle={2}
                  cornerRadius={3}
                  stroke="none"
                  isAnimationActive={false}
                >
                  {positiveRevenue.map((group) => (
                    <Cell key={group.label} fill={group.color} />
                  ))}
                </Pie>
                <Tooltip
                  wrapperStyle={{ zIndex: 10 }}
                  contentStyle={{
                    border: "none",
                    borderRadius: "1rem",
                    boxShadow: "var(--main-shadow)",
                    fontSize: "0.95rem",
                  }}
                  formatter={(value, name) => [analyticsMoney(Number(value)), name]}
                />
              </PieChart>
            </ResponsiveContainer>
            {canOpenBreakdown ? (
              <button
                className="analytics__donutLabel"
                type="button"
                onClick={() => onOpenRevenueBreakdown()}
                aria-label={`ดูรายละเอียดรายได้ ${periodLabel}`}
              >
                <strong>{analyticsWholeMoney(data.totalRevenue)}</strong>
                <span>Total Revenue</span>
              </button>
            ) : (
              <div className="analytics__donutLabel">
                <strong>{analyticsWholeMoney(data.totalRevenue)}</strong>
                <span>Total Revenue</span>
              </div>
            )}
          </div>
          <dl className="analytics__revenueList">
            {displayedRevenueGroups.map((group) => {
              const share =
                data.totalRevenue > 0 ? (group.amount / data.totalRevenue) * 100 : 0;
              const isOthers = group.groupKey === "__others__";
              const isClickable = Boolean(group.groupKey) && canOpenBreakdown;
              return (
                <div key={group.label}>
                  <dt>
                    {isClickable ? (
                      <button
                        className="analytics__categoryButton"
                        type="button"
                        onClick={() =>
                          onOpenRevenueBreakdown(isOthers ? undefined : group.groupKey ?? undefined)
                        }
                        aria-label={`ดูรายละเอียดรายได้ ${group.label}`}
                      >
                        <span
                          className="analytics__colorDot"
                          style={{ backgroundColor: group.color }}
                        />
                        {group.label}
                        <i className="bx bx-chevron-right" aria-hidden="true" />
                      </button>
                    ) : (
                      <>
                        <span
                          className="analytics__colorDot"
                          style={{ backgroundColor: group.color }}
                        />
                        {group.label}
                      </>
                    )}
                  </dt>
                  <dd>
                    <span
                      className={
                        group.amount < 0 ? "analytics__negativeAmount" : "analytics__revenueAmount"
                      }
                    >
                      {analyticsMoney(group.amount)}
                    </span>
                    <span className="analytics__revenueShare">{share.toFixed(1)}%</span>
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>
        {canOpenBreakdown && (
          <div className="analytics__breakdownFooter">
            <span className="analytics__breakdownPeriod">{periodLabel}</span>
            <button
              type="button"
              className="analytics__linkAction"
              onClick={() => onOpenRevenueBreakdown()}
            >
              ดูรายละเอียด <i className="bx bx-chevron-right" aria-hidden="true" />
            </button>
          </div>
        )}
      </section>

      <AnalyticsForwardOutlook
        upcomingMonths={data.upcomingMonths}
        today={data.period.today}
        headingId="analytics-overview-upcoming"
      />
    </>
  );
};

export default AnalyticsOverviewTab;
