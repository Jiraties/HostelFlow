import { useState } from "react";
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import AppTooltip from "../components/Tooltip";
import type { AnalyticsResponse } from "../types/analytics";
import {
  analyticsCompactMoney,
  analyticsComparisonLabel,
  analyticsDateLabel,
  analyticsMoney,
  analyticsMonthLabel,
  analyticsTrendAxisLabel,
} from "../helpers/analyticsFormatting";
import AnalyticsChangeBadge from "./AnalyticsChangeBadge";

export const AnalyticsInfo = ({ description }: { description: string }) => (
  <AppTooltip
    className="analytics__info"
    content={<span className="analytics__tooltipText">{description}</span>}
    ariaLabel={description}
    stopClickPropagation
  >
    <i className="bx bx-info-circle" aria-hidden="true" />
  </AppTooltip>
);

const AnalyticsOverviewTab = ({
  data,
  periodLabel,
  onOpenRevenueBreakdown,
  onSwitchTab,
}: {
  data: AnalyticsResponse;
  periodLabel: string;
  onOpenRevenueBreakdown: (groupKey?: string) => void;
  onSwitchTab: (tab: "revenue" | "occupancy" | "channels") => void;
}) => {
  const [showComparisonOverlay, setShowComparisonOverlay] = useState(true);
  const comparisonLabel = analyticsComparisonLabel(data.period);
  const positiveRevenue = data.revenueGroups.filter((group) => group.amount > 0);
  const grossRevenue = positiveRevenue.reduce((sum, group) => sum + group.amount, 0);
  const granularityLabel =
    data.trendSeries.granularity === "month"
      ? "รายเดือน"
      : data.trendSeries.granularity === "week"
        ? "รายสัปดาห์"
        : "รายวัน";

  const stats = [
    {
      label: "Stay Revenue",
      value: analyticsMoney(data.stats.stayRevenue),
      change: data.stats.changes.stayRevenue,
      helper: "Expected Stay Revenue รวมค่าห้องและบริการ หลังปรับปรุง",
      interactive: true,
    },
    {
      label: "Collected Revenue",
      value: analyticsMoney(data.stats.collectedRevenue),
      change: data.stats.changes.collectedRevenue,
      subtext: `เก็บได้ ${data.stats.collectionRate.toFixed(1)}%`,
      helper: "ยอดที่รับชำระแล้วของรายการรายได้ในช่วงที่เลือก",
    },
    {
      label: "Outstanding Balance",
      value: analyticsMoney(data.stats.outstandingBalance),
      change: data.stats.changes.outstandingBalance,
      lowerIsBetter: true,
      helper: "ยอดที่ยังค้างชำระของรายการรายได้ในช่วงที่เลือก",
    },
    {
      label: "Occupancy",
      value: `${data.stats.occupancy.toFixed(1)}%`,
      change: data.stats.changes.occupancy,
      unit: "pts" as const,
      helper: "สัดส่วนความจุที่จองไว้ต่อคืน",
    },
    {
      label: "RevPAB",
      value: analyticsMoney(data.stats.revpab),
      change: data.stats.changes.revpab,
      subtext: `ADR ${analyticsMoney(data.stats.adr)}`,
      helper: "รายได้ค่าห้องสุทธิ ÷ (จำนวนเตียงพร้อมขาย × จำนวนวัน) พร้อมค่าเฉลี่ยต่อคืนที่ขายได้ (ADR)",
    },
    {
      label: "Forward Occupancy",
      value: `${data.stats.forwardOccupancy.toFixed(1)}%`,
      change: null,
      comparison: analyticsMonthLabel(data.nextMonth),
      helper: "อัตราเข้าพักเดือนถัดไป จากข้อมูลที่มีอยู่ขณะนี้",
    },
  ];

  const hasComparisonData = data.trendSeries.points.some(
    (point) => point.previousRevenue !== null,
  );

  return (
    <>
      <section className="analytics__stats" aria-label="ตัวชี้วัดหลัก Analytics">
        <div className="analytics__statsGrid analytics__statsGrid--six">
          {stats.map((stat) => (
            <div
              className={`analytics__statCard${stat.interactive ? " analytics__statCard--interactive" : ""}`}
              key={stat.label}
            >
              {stat.interactive && (
                <button
                  className="analytics__cardTrigger"
                  type="button"
                  onClick={() => onOpenRevenueBreakdown()}
                  aria-label={`ดูรายละเอียดรายได้จริง ${periodLabel}`}
                >
                  <i className="bx bx-chevron-right" aria-hidden="true" />
                </button>
              )}
              <p className="analytics__statLabel" title={stat.helper}>
                {stat.label}
              </p>
              <strong className="analytics__statValue">{stat.value}</strong>
              {stat.subtext && <span className="analytics__statSubtext">{stat.subtext}</span>}
              <div className="analytics__comparison">
                {stat.label !== "Forward Occupancy" && (
                  <AnalyticsChangeBadge
                    value={stat.change}
                    unit={stat.unit}
                    lowerIsBetter={stat.lowerIsBetter}
                  />
                )}
                <span className="analytics__change--versus">
                  {stat.comparison || comparisonLabel}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="analytics__trendPanel" aria-label="กราฟแนวโน้มรายได้และอัตราเข้าพัก">
        <div className="analytics__chartHeader">
          <div>
            <h2 className="analytics__title">
              Stay Revenue &amp; Occupancy
              <span className="analytics__granularityTag">{granularityLabel}</span>
            </h2>
          </div>
          <div className="analytics__chartControls">
            <div className="analytics__trendLegend">
              <span>
                <i className="analytics__trendLegendBar" />
                Stay Revenue
              </span>
              <span>
                <i className="analytics__trendLegendLine" />
                Occupancy
              </span>
              {showComparisonOverlay && hasComparisonData && (
                <span>
                  <i className="analytics__trendLegendDashed" />
                  {data.period.compare === "yoy" ? "Revenue (ปีก่อน)" : "Revenue (ช่วงก่อน)"}
                </span>
              )}
            </div>
            {hasComparisonData && (
              <button
                type="button"
                className={`analytics__overlayToggle${showComparisonOverlay ? " analytics__overlayToggle--active" : ""}`}
                aria-pressed={showComparisonOverlay}
                onClick={() => setShowComparisonOverlay((prev) => !prev)}
              >
                <i className="bx bx-git-compare" aria-hidden="true" />
                {data.period.compare === "yoy" ? "เทียบปีก่อน" : "เทียบช่วงก่อน"}
              </button>
            )}
          </div>
        </div>
        <div
          className="analytics__chartWrapper"
          role="img"
          aria-label={`รายได้และอัตราเข้าพัก ${periodLabel}`}
        >
          <ResponsiveContainer width="100%" height={280}>
            <ComposedChart
              data={data.trendSeries.points}
              barCategoryGap="28%"
              margin={{ top: 12, right: 12, bottom: 0, left: 0 }}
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
                yAxisId="revenue"
                axisLine={false}
                tickLine={false}
                width={58}
                tick={{ fill: "#777777", fontSize: 12 }}
                tickFormatter={(value: number) => analyticsCompactMoney(value)}
              />
              <YAxis
                yAxisId="occupancy"
                orientation="right"
                axisLine={false}
                tickLine={false}
                width={44}
                domain={[0, 100]}
                tick={{ fill: "#777777", fontSize: 12 }}
                tickFormatter={(value: number) => `${value}%`}
              />
              <Tooltip
                contentStyle={{
                  border: "none",
                  borderRadius: "1rem",
                  boxShadow: "var(--main-shadow)",
                  fontSize: "0.95rem",
                }}
                labelFormatter={(key) => {
                  const pt = data.trendSeries.points.find((p) => p.key === String(key));
                  if (!pt) return String(key);
                  if (data.trendSeries.granularity === "week" && pt.startDate !== pt.endDate) {
                    return `${analyticsDateLabel(pt.startDate)} – ${analyticsDateLabel(pt.endDate)}`;
                  }
                  return analyticsTrendAxisLabel(pt.key, data.trendSeries.granularity);
                }}
                formatter={(value, name) => {
                  if (name === "Occupancy") return [`${Number(value).toFixed(1)}%`, "อัตราเข้าพัก"];
                  if (name === "Previous Revenue") {
                    return [
                      analyticsMoney(Number(value)),
                      data.period.compare === "yoy" ? "รายได้ปีก่อน" : "รายได้ช่วงก่อน",
                    ];
                  }
                  return [analyticsMoney(Number(value)), "Stay Revenue"];
                }}
              />
              <Bar
                yAxisId="revenue"
                dataKey="revenue"
                name="Stay Revenue"
                fill="var(--analytics-revenue-color)"
                fillOpacity={0.78}
                stroke="none"
                radius={[8, 8, 0, 0]}
                maxBarSize={22}
              />
              {showComparisonOverlay && hasComparisonData && (
                <Line
                  yAxisId="revenue"
                  type="monotone"
                  dataKey="previousRevenue"
                  name="Previous Revenue"
                  stroke="#9aa3ad"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={false}
                  activeDot={{ r: 4, fill: "#727982" }}
                />
              )}
              <Line
                yAxisId="occupancy"
                type="monotone"
                dataKey="occupancy"
                name="Occupancy"
                stroke="var(--analytics-occupancy-color)"
                strokeWidth={3}
                strokeLinecap="round"
                dot={false}
                activeDot={{ r: 5, fill: "var(--analytics-occupancy-color)" }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      <div className="analytics__bottomGrid">
        <section className="analytics__detailPanel" aria-labelledby="analytics-overview-breakdown">
          <div className="analytics__detailHeader">
            <h2 className="analytics__title" id="analytics-overview-breakdown">
              Revenue Breakdown
              <AnalyticsInfo
                description={`สัดส่วนรายได้ตามประเภทบริการ · วงแหวนแสดงรายการยอดบวก ยอดติดลบแสดงแยกในรายการด้านข้าง · ยอดรวมหลังปรับปรุง ${analyticsMoney(data.totalRevenue)}`}
              />
            </h2>
            <div className="analytics__headerActions">
              <button
                className="analytics__detailButton"
                type="button"
                onClick={() => onOpenRevenueBreakdown()}
              >
                ดูรายละเอียดจริง <i className="bx bx-chevron-right" aria-hidden="true" />
              </button>
            </div>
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
              <button
                className="analytics__donutLabel"
                type="button"
                onClick={() => onOpenRevenueBreakdown()}
                aria-label={`ดูรายละเอียดรายได้จริง ${periodLabel}`}
              >
                <strong>{analyticsMoney(data.totalRevenue)}</strong>
                <span>Total Revenue</span>
              </button>
            </div>
            <dl className="analytics__revenueList">
              {data.revenueGroups.map((group) => (
                <div key={group.label}>
                  <dt>
                    {group.groupKey ? (
                      <button
                        className="analytics__categoryButton"
                        type="button"
                        onClick={() => onOpenRevenueBreakdown(group.groupKey ?? undefined)}
                        aria-label={`ดูรายละเอียดรายได้จริง ${group.label}`}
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
                  <dd className={group.amount < 0 ? "analytics__negativeAmount" : undefined}>
                    {analyticsMoney(group.amount)}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="analytics__panelFooterLink">
            <button type="button" className="analytics__linkAction" onClick={() => onSwitchTab("revenue")}>
              ดูช่องทางชำระเงินและบริการเสริม <i className="bx bx-right-arrow-alt" aria-hidden="true" />
            </button>
          </div>
        </section>

        <section className="analytics__detailPanel" aria-labelledby="analytics-overview-outlook">
          <div className="analytics__detailHeader">
            <h2 className="analytics__title" id="analytics-overview-outlook">
              Forward Outlook
              <AnalyticsInfo description="คำนวณจากการจองที่มีอยู่ขณะนี้ เริ่มหลังวันสิ้นสุดของช่วงเวลาที่เลือก · แท่งย่อยแบ่งช่วงเวลาเป็น 7 ส่วน" />
            </h2>
            <button
              type="button"
              className="analytics__linkAction"
              onClick={() => onSwitchTab("occupancy")}
            >
              เจาะลึกรายห้อง <i className="bx bx-right-arrow-alt" aria-hidden="true" />
            </button>
          </div>
          <p className="analytics__basisNote">จากข้อมูลการจองที่มีอยู่ขณะนี้</p>
          <div className="analytics__outlookGrid">
            {data.outlook.map((item) => (
              <article className="analytics__outlookCard" key={item.title}>
                <h3>{item.title}</h3>
                <p>
                  {item.title === "Next Month"
                    ? analyticsMonthLabel(data.nextMonth)
                    : `${analyticsDateLabel(item.startDate)} – ${analyticsDateLabel(item.endDate)} ${item.endDate.slice(0, 4)}`}
                </p>
                <div className="analytics__outlookValue">
                  <strong>{item.occupancy.toFixed(1)}%</strong>
                </div>
                <div className="analytics__miniBars" aria-hidden="true">
                  {item.bars.map((height, index) => (
                    <span key={index} style={{ height: `${height}%` }} title={`${height.toFixed(1)}%`} />
                  ))}
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>
    </>
  );
};

export default AnalyticsOverviewTab;
