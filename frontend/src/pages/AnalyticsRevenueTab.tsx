import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  Rectangle,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { AnalyticsPaidMethodItem, AnalyticsResponse } from "../types/analytics";
import {
  analyticsCompactMoney,
  analyticsDateLabel,
  analyticsMoney,
  analyticsShortMonthYear,
  analyticsTrendAxisLabel,
  analyticsWholeMoney,
} from "../helpers/analyticsFormatting";
import AnalyticsChangeBadge from "./AnalyticsChangeBadge";
import AnalyticsKpiCard, { AnalyticsInfo } from "./AnalyticsKpiCard";

const PAID_METHOD_META: Record<
  AnalyticsPaidMethodItem["method"],
  { label: string; color: string; icon: string }
> = {
  OTA: { label: "OTA", color: "var(--payment-method-ota)", icon: "bx-bank" },
  Cash: { label: "Cash", color: "var(--payment-method-cash)", icon: "bx-currency-notes" },
  Card: { label: "Card", color: "var(--payment-method-card)", icon: "bx-credit-card-alt" },
  Transfer: { label: "Transfer", color: "var(--payment-method-transfer)", icon: "bx-arrow-right-left" },
};

const SERVICE_CATEGORY_META: Record<string, { label: string; color: string }> = {
  tours: { label: "ทัวร์ / เดินทาง", color: "#2dd4bf" },
  rentals: { label: "เช่ายานพาหนะ", color: "#fb923c" },
  extras: { label: "บริการเสริม", color: "#60a5fa" },
};

type RevenueChartDatum = {
  xKey: string;
  revenue: number;
  collectedRevenue: number;
  unpaidRevenue: number;
  previousRevenue: number | null;
  isPartial: boolean;
};

const CollectedBarShape = (props: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  fill?: string;
  payload?: RevenueChartDatum;
}) => {
  const hasUnpaid = (props.payload?.unpaidRevenue ?? 0) > 0;
  return (
    <Rectangle
      x={props.x}
      y={props.y}
      width={props.width}
      height={props.height}
      fill={props.fill}
      radius={hasUnpaid ? [0, 0, 0, 0] : [8, 8, 0, 0]}
    />
  );
};

const AnalyticsRevenueTab = ({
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
  const showComparison = data.comparison.enabled;
  const comparisonHasData = data.comparison.hasData;
  const showComparisonChanges = showChangeBadges && showComparison && comparisonHasData;
  const outlook = data.monthOutlook;
  const kpis = outlook ?? data.stats;
  const prev = outlook ? outlook.previous : data.stats.previous;
  const showKpiComparison = outlook ? outlook.previous !== null : showComparison;
  const kpiComparisonHasData = outlook ? outlook.previous !== null : comparisonHasData;
  const unpaidShare = outlook
    ? (outlook.totalRevenue > 0 ? (outlook.outstandingBalance / outlook.totalRevenue) * 100 : 0)
    : data.unpaidSummary.shareOfStayRevenue;
  const showMonthlyChart = data.monthlyTrend.length > 1;

  const chartData: RevenueChartDatum[] = showMonthlyChart
    ? data.monthlyTrend.map((m) => ({
        xKey: m.month,
        revenue: m.revenue,
        collectedRevenue: Math.max(0, m.collectedRevenue),
        unpaidRevenue: Math.max(0, m.unpaidRevenue),
        previousRevenue: showComparison && comparisonHasData ? m.previousRevenue : null,
        isPartial: m.isPartial,
      }))
    : data.trendSeries.points
        .filter((p) => !p.isFuture)
        .map((p) => ({
          xKey: p.key,
          revenue: p.revenue,
          collectedRevenue: Math.max(0, p.collectedRevenue),
          unpaidRevenue: Math.max(0, p.unpaidRevenue),
          previousRevenue: showComparison && comparisonHasData ? p.previousRevenue : null,
          isPartial: p.isPartial,
        }));

  return (
    <>
      <section className="analytics__stats" aria-label="สรุปรายได้และการรับชำระ">
        <div className="analytics__statsGrid analytics__statsGrid--four">
          <AnalyticsKpiCard
            label="รายได้ค่าห้อง"
            value={analyticsWholeMoney(kpis.roomRevenue)}
            subtext={`ADR ${analyticsWholeMoney(kpis.adr)}`}
            helper="รายได้ค่าห้องสุทธิ (รวมการต่อคืนและหักส่วนลด/คืนเงินค่าห้อง ไม่รวมค่าธรรมเนียม No-Show/ยกเลิกและค่าบัตร)"
            guideId="room_revenue"
          />
          <AnalyticsKpiCard
            label="บริการเสริมและทัวร์"
            value={analyticsWholeMoney(kpis.serviceRevenue)}
            subtext={
              (kpis.otherRevenue ?? 0) > 0
                ? `+ อื่นๆ ${analyticsWholeMoney(kpis.otherRevenue ?? 0)}`
                : undefined
            }
            helper="รายได้จากทัวร์ เช่ารถ ซักรีด และบริการเสริม (รวมแขกนอก) · ยอดอื่นๆ รวมถึงค่าธรรมเนียม No-Show ยกเลิก และค่าบัตร 3%"
          />
          <AnalyticsKpiCard
            label="ยอดรับชำระแล้ว"
            value={analyticsWholeMoney(kpis.collectedRevenue)}
            subtext={`เก็บได้ ${kpis.collectionRate.toFixed(1)}% ของ Total Revenue`}
            helper={outlook
              ? "ยอดที่รับชำระแล้ว รวมเงินที่รับล่วงหน้าสำหรับการจองในเดือนนี้"
              : "ยอดเงินที่รับชำระจริงแล้วของรายการรายได้ในช่วงที่เลือก"}
            change={data.stats.changes.collectedRevenue}
            previousValue={prev ? analyticsWholeMoney(prev.collectedRevenue) : null}
            showComparison={showKpiComparison}
            showChangeBadges={showChangeBadges}
            comparisonHasData={kpiComparisonHasData}
          />
          <AnalyticsKpiCard
            label="ยอดค้างชำระ"
            value={analyticsWholeMoney(kpis.outstandingBalance)}
            subtext={`${unpaidShare.toFixed(1)}% ของ Total Revenue`}
            helper={outlook
              ? "ยอดที่ยังไม่ได้รับชำระ รวมยอดคงเหลือของการจองล่วงหน้าในเดือนนี้"
              : "ยอดที่ยังไม่ได้รับชำระ (Unpaid) ของรายการรายได้ในช่วงที่เลือก"}
            change={data.stats.changes.outstandingBalance}
            lowerIsBetter
            previousValue={prev ? analyticsWholeMoney(prev.outstandingBalance) : null}
            showComparison={showKpiComparison}
            showChangeBadges={showChangeBadges}
            comparisonHasData={kpiComparisonHasData}
          />
        </div>
      </section>

      <section className="analytics__trendPanel" aria-label="กราฟรายได้รวมเทียบยอดรับชำระ">
        <div className="analytics__chartHeader">
          <div>
            <h2 className="analytics__title">
              {showMonthlyChart
                ? "Total Revenue เทียบยอดรับชำระแล้ว (รายเดือน)"
                : outlook ? "รายได้จริงและยอดรับชำระ" : "Total Revenue เทียบยอดรับชำระแล้ว"}
              <AnalyticsInfo description="เปรียบเทียบรายได้รวม (Total Revenue) กับยอดเงินที่รับชำระแล้ว" />
            </h2>
          </div>
          <div className="analytics__chartControls">
            <div className="analytics__trendLegend">
              <span>
                <i className="analytics__trendLegendBar" />
                รับชำระแล้ว
              </span>
              <span>
                <i className="analytics__trendLegendUnpaid" />
                ค้างชำระ (Unpaid)
              </span>
              {showMonthlyChart && showComparison && comparisonHasData && (
                <span>
                  <i className="analytics__trendLegendDashed" />
                  {data.period.compare === "yoy" ? "ช่วงเดียวกันปีก่อน" : "ช่วงก่อนหน้า"}
                </span>
              )}
            </div>
            {data.period.hasCompletedDays && (
              <button
                className="analytics__detailButton"
                type="button"
                onClick={() => onOpenRevenueBreakdown()}
              >
                ดูรายการธุรกรรม <i className="bx bx-chevron-right" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
        <div
          className="analytics__chartWrapper"
          role="img"
          aria-label={`กราฟรายได้และยอดรับชำระ ${periodLabel}`}
        >
          <ResponsiveContainer width="100%" height={260}>
            <ComposedChart
              data={chartData}
              barCategoryGap="24%"
              margin={{ top: 12, right: 12, bottom: 0, left: 0 }}
            >
              <CartesianGrid
                stroke="#e7e7e7"
                strokeOpacity={0.65}
                strokeDasharray="4 4"
                vertical={false}
              />
              <XAxis
                dataKey="xKey"
                tickFormatter={(value) =>
                  showMonthlyChart
                    ? analyticsShortMonthYear(String(value))
                    : analyticsTrendAxisLabel(String(value), data.trendSeries.granularity)
                }
                minTickGap={24}
                axisLine={false}
                tickLine={false}
                tick={{ fill: "#777777", fontSize: 12 }}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                width={58}
                tick={{ fill: "#777777", fontSize: 12 }}
                tickFormatter={(value: number) => analyticsCompactMoney(value)}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const pt = payload[0].payload as RevenueChartDatum;
                  const label = showMonthlyChart
                    ? analyticsShortMonthYear(pt.xKey)
                    : analyticsDateLabel(pt.xKey);
                  return (
                    <div className="analytics__customTooltip">
                      <p className="analytics__customTooltipDate">{label}</p>
                      <div className="analytics__customTooltipRow">
                        <span>Total Revenue</span>
                        <strong>{analyticsMoney(pt.revenue)}</strong>
                      </div>
                      <div className="analytics__customTooltipRow analytics__customTooltipRow--muted">
                        <span>รับชำระแล้ว</span>
                        <strong>{analyticsMoney(pt.collectedRevenue)}</strong>
                      </div>
                      {pt.unpaidRevenue > 0 && (
                        <div className="analytics__customTooltipRow analytics__customTooltipRow--unpaid">
                          <span>ค้างชำระ (Unpaid)</span>
                          <strong>{analyticsMoney(pt.unpaidRevenue)}</strong>
                        </div>
                      )}
                      {showMonthlyChart && pt.previousRevenue !== null && (
                        <div className="analytics__customTooltipRow analytics__customTooltipRow--muted">
                          <span>{data.period.compare === "yoy" ? "ปีก่อน" : "ช่วงก่อนหน้า"}</span>
                          <strong>{analyticsMoney(pt.previousRevenue)}</strong>
                        </div>
                      )}
                    </div>
                  );
                }}
              />
              <Bar
                dataKey="collectedRevenue"
                stackId="revenue"
                name="รับชำระแล้ว"
                fill="var(--primary-color)"
                shape={CollectedBarShape}
                maxBarSize={26}
              />
              <Bar
                dataKey="unpaidRevenue"
                stackId="revenue"
                name="ค้างชำระ (Unpaid)"
                fill="var(--red)"
                radius={[8, 8, 0, 0]}
                maxBarSize={26}
              />
              {showMonthlyChart && showComparison && comparisonHasData && (
                <Line
                  type="monotone"
                  dataKey="previousRevenue"
                  name={data.period.compare === "yoy" ? "ช่วงเดียวกันปีก่อน" : "ช่วงก่อนหน้า"}
                  stroke="#94a0ad"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={{ r: 3, fill: "#727982" }}
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      <div className="analytics__bottomGrid">
        <section className="analytics__detailPanel" aria-labelledby="analytics-payment-mix">
          <div className="analytics__detailHeader">
            <h2 className="analytics__title" id="analytics-payment-mix">
              {outlook ? "สัดส่วนยอดรับชำระ (ผลจริง)" : "สัดส่วนช่องทางชำระเงิน"}
              <AnalyticsInfo description="สัดส่วนเฉพาะยอดที่รับชำระแล้วแยกตามช่องทาง (OTA, Cash, Card, Transfer) ไม่รวมยอดค้างชำระซึ่งแสดงแยกเป็นสถานะด้านล่าง" />
            </h2>
            <span className="analytics__periodLabel">เฉพาะยอดที่รับชำระแล้ว</span>
          </div>
          <div className="analytics__paymentList">
            {data.paidPaymentMethods.map((item) => {
              const meta = PAID_METHOD_META[item.method];
              return (
                <div className="analytics__paymentRow" key={item.method}>
                  <div className="analytics__paymentRowTop">
                    <span className="analytics__paymentIdentity">
                      <span
                        className="analytics__paymentIcon"
                        style={{
                          backgroundColor: `color-mix(in srgb, ${meta.color} 15%, #ffffff)`,
                          color: meta.color,
                        }}
                      >
                        <i className={`bx ${meta.icon}`} aria-hidden="true" />
                      </span>
                      <span>
                        <strong>{meta.label}</strong>
                        <small>{item.share.toFixed(1)}% ของยอดรับชำระ</small>
                      </span>
                    </span>
                    <span className="analytics__paymentValues">
                      <strong>{analyticsMoney(item.amount)}</strong>
                      {showComparisonChanges && (
                        <AnalyticsChangeBadge value={item.change} emptyLabel="—" />
                      )}
                    </span>
                  </div>
                  <div className="analytics__progressTrack" aria-hidden="true">
                    <div
                      className="analytics__progressFill"
                      style={{
                        width: `${Math.min(100, Math.max(0, item.share))}%`,
                        backgroundColor: meta.color,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="analytics__unpaidStatusBox">
            <div className="analytics__unpaidStatusHeader">
              <span className="analytics__paymentIdentity">
                <span
                  className="analytics__paymentIcon"
                  style={{
                    backgroundColor: "color-mix(in srgb, var(--payment-method-unpaid) 15%, #ffffff)",
                    color: "var(--payment-method-unpaid)",
                  }}
                >
                  <i className="bx bx-alert-triangle" aria-hidden="true" />
                </span>
                <span>
                  <strong>ยอดค้างชำระ (Unpaid)</strong>
                  <small>
                    {data.unpaidSummary.shareOfStayRevenue.toFixed(1)}% ของ Total Revenue
                  </small>
                </span>
              </span>
              <span className="analytics__paymentValues">
                <strong>{analyticsMoney(data.unpaidSummary.amount)}</strong>
                {showComparisonChanges && (
                  <AnalyticsChangeBadge
                    value={data.unpaidSummary.change}
                    lowerIsBetter
                    emptyLabel="—"
                  />
                )}
              </span>
            </div>
          </div>
        </section>

        <section className="analytics__detailPanel" aria-labelledby="analytics-services-title">
          <div className="analytics__detailHeader">
            <h2 className="analytics__title" id="analytics-services-title">
              {outlook ? "รายได้บริการเสริมและทัวร์ (ผลจริง)" : "รายละเอียดบริการเสริมและทัวร์"}
              <AnalyticsInfo description="รายได้แยกตามรายการบริการเสริมและทัวร์ (รวมการขายให้แขกนอก) ลงวันที่ทำรายการ เรียงตามยอดรายได้สูงสุด" />
            </h2>
            <span className="analytics__periodLabel">{data.serviceBreakdown.length} รายการ</span>
          </div>
          {data.serviceBreakdown.length === 0 ? (
            <p className="analytics__emptyInline">ยังไม่มีรายการบริการเสริมในช่วงเวลานี้</p>
          ) : (
            <div className="analytics__tableScroll" tabIndex={0} role="region" aria-label="ตารางบริการเสริม">
              <table className="analytics__compactTable">
                <thead>
                  <tr>
                    <th scope="col">รายการ</th>
                    <th scope="col">หมวดหมู่</th>
                    <th scope="col">จำนวน</th>
                    <th scope="col">รายได้</th>
                    <th scope="col">สัดส่วน</th>
                  </tr>
                </thead>
                <tbody>
                  {data.serviceBreakdown.map((service) => {
                    const catMeta = SERVICE_CATEGORY_META[service.category] ?? {
                      label: service.category,
                      color: "#94a3b8",
                    };
                    return (
                      <tr key={service.type}>
                        <th scope="row">{service.label}</th>
                        <td>
                          <span className="analytics__categoryDotLabel">
                            <span
                              className="analytics__colorDot"
                              style={{ backgroundColor: catMeta.color }}
                              aria-hidden="true"
                            />
                            {catMeta.label}
                          </span>
                        </td>
                        <td>{service.count}</td>
                        <td>
                          <span className="analytics__tableMetric">
                            {analyticsMoney(service.revenue)}
                            {showComparisonChanges && (
                              <AnalyticsChangeBadge value={service.change} emptyLabel="—" />
                            )}
                          </span>
                        </td>
                        <td>{service.share.toFixed(1)}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
};

export default AnalyticsRevenueTab;
