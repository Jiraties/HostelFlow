import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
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
  OTA: { label: "OTA", color: "var(--payment-method-ota)", icon: "bx-buildings" },
  Cash: { label: "Cash", color: "var(--payment-method-cash)", icon: "bx-money" },
  Card: { label: "Card", color: "var(--payment-method-card)", icon: "bx-credit-card" },
  Transfer: { label: "Transfer", color: "var(--payment-method-transfer)", icon: "bx-transfer" },
};

const SERVICE_CATEGORY_LABELS: Record<string, string> = {
  tours: "ทัวร์ / เดินทาง",
  rentals: "เช่ายานพาหนะ",
  extras: "บริการเสริม",
};

const AnalyticsRevenueTab = ({
  data,
  periodLabel,
  onOpenRevenueBreakdown,
}: {
  data: AnalyticsResponse;
  periodLabel: string;
  onOpenRevenueBreakdown: (groupKey?: string) => void;
}) => {
  const showComparison = data.comparison.enabled;
  const comparisonHasData = data.comparison.hasData;
  const prev = data.stats.previous;
  const showMonthlyChart = data.monthlyTrend.length > 1;

  const chartData = showMonthlyChart
    ? data.monthlyTrend.map((m) => ({
        xKey: m.month,
        revenue: m.revenue,
        collectedRevenue: m.collectedRevenue,
        previousRevenue: showComparison && comparisonHasData ? m.previousRevenue : null,
        isPartial: m.isPartial,
      }))
    : data.trendSeries.points
        .filter((p) => !p.isFuture)
        .map((p) => ({
          xKey: p.key,
          revenue: p.revenue,
          collectedRevenue: p.collectedRevenue,
          previousRevenue: showComparison && comparisonHasData ? p.previousRevenue : null,
          isPartial: p.isPartial,
        }));

  return (
    <>
      <div className="analytics__basisBanner">
        <i className="bx bx-info-circle" aria-hidden="true" />
        <span>
          <strong>เกณฑ์การนับวันที่ (Date Basis):</strong> ค่าห้องและการต่อคืนลงวันที่เริ่มเข้าพัก / เริ่มต่อคืน (Expected Stay Revenue) · รายการคืนเงินและส่วนลดหักออกจากช่วงเข้าพักที่เกี่ยวข้อง · บริการเสริมลงวันที่ทำรายการ
        </span>
      </div>

      <section className="analytics__stats" aria-label="สรุปรายได้และการรับชำระ">
        <div className="analytics__statsGrid analytics__statsGrid--four">
          <AnalyticsKpiCard
            label="Room Revenue"
            value={analyticsWholeMoney(data.stats.roomRevenue)}
            subtext={`ADR ${analyticsWholeMoney(data.stats.adr)}`}
            helper="รายได้ค่าห้องสุทธิ (รวมการต่อคืนและหักส่วนลด/คืนเงินค่าห้อง)"
          />
          <AnalyticsKpiCard
            label="Services & Extras"
            value={analyticsWholeMoney(data.stats.serviceRevenue)}
            helper="รายได้จากทัวร์ เช่ารถ ซักรีด และบริการเสริม (รวมแขกนอก)"
          />
          <AnalyticsKpiCard
            label="Collected Payments"
            value={analyticsWholeMoney(data.stats.collectedRevenue)}
            subtext={`เก็บได้ ${data.stats.collectionRate.toFixed(1)}% ของ Stay Revenue`}
            helper="ยอดเงินที่รับชำระจริงแล้วของรายการรายได้ในช่วงที่เลือก"
            change={data.stats.changes.collectedRevenue}
            previousValue={prev ? analyticsWholeMoney(prev.collectedRevenue) : null}
            showComparison={showComparison}
            comparisonHasData={comparisonHasData}
          />
          <AnalyticsKpiCard
            label="Outstanding Balance"
            value={analyticsWholeMoney(data.stats.outstandingBalance)}
            subtext={`${data.unpaidSummary.shareOfStayRevenue.toFixed(1)}% ของ Stay Revenue`}
            helper="ยอดที่ยังไม่ได้รับชำระ (Unpaid) ของรายการรายได้ในช่วงที่เลือก"
            change={data.stats.changes.outstandingBalance}
            lowerIsBetter
            previousValue={prev ? analyticsWholeMoney(prev.outstandingBalance) : null}
            showComparison={showComparison}
            comparisonHasData={comparisonHasData}
          />
        </div>
      </section>

      <section className="analytics__trendPanel" aria-label="กราฟรายได้คาดการณ์เทียบยอดรับชำระ">
        <div className="analytics__chartHeader">
          <div>
            <h2 className="analytics__title">
              {showMonthlyChart ? "Monthly Stay Revenue vs Collected" : "Stay Revenue vs Collected Payments"}
              <AnalyticsInfo description="เปรียบเทียบรายได้ตามสิทธิ์การเข้าพัก (Stay Revenue) กับยอดเงินที่รับชำระแล้ว (Collected)" />
            </h2>
          </div>
          <div className="analytics__chartControls">
            <div className="analytics__trendLegend">
              <span>
                <i className="analytics__trendLegendBar" />
                Stay Revenue
              </span>
              <span>
                <i className="analytics__trendLegendCollected" />
                Collected
              </span>
              {showMonthlyChart && showComparison && comparisonHasData && (
                <span>
                  <i className="analytics__trendLegendDashed" />
                  {data.period.compare === "yoy" ? "Same period last year" : "Previous period"}
                </span>
              )}
            </div>
            <button
              className="analytics__detailButton"
              type="button"
              onClick={() => onOpenRevenueBreakdown()}
            >
              ดูรายการธุรกรรม <i className="bx bx-chevron-right" aria-hidden="true" />
            </button>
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
                contentStyle={{
                  border: "none",
                  borderRadius: "1rem",
                  boxShadow: "var(--main-shadow)",
                  fontSize: "0.95rem",
                }}
                labelFormatter={(value) =>
                  showMonthlyChart
                    ? analyticsShortMonthYear(String(value))
                    : analyticsDateLabel(String(value))
                }
                formatter={(value, name) => [analyticsMoney(Number(value)), String(name)]}
              />
              <Bar
                dataKey="revenue"
                name="Stay Revenue"
                fill="var(--analytics-revenue-color)"
                radius={[8, 8, 0, 0]}
                maxBarSize={22}
              />
              <Bar
                dataKey="collectedRevenue"
                name="Collected"
                fill="var(--payment-method-cash)"
                fillOpacity={0.82}
                radius={[8, 8, 0, 0]}
                maxBarSize={22}
              />
              {showMonthlyChart && showComparison && comparisonHasData && (
                <Line
                  type="monotone"
                  dataKey="previousRevenue"
                  name={data.period.compare === "yoy" ? "Same period last year" : "Previous period"}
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
              Payment Method Mix
              <AnalyticsInfo description="สัดส่วนเฉพาะยอดที่รับชำระแล้วแยกตามช่องทาง (OTA, Cash, Card, Transfer) ไม่รวมยอดค้างชำระซึ่งแสดงแยกเป็นสถานะด้านล่าง" />
            </h2>
            <span className="analytics__periodLabel">Collected payments only</span>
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
                        <small>{item.share.toFixed(1)}% of collected</small>
                      </span>
                    </span>
                    <span className="analytics__paymentValues">
                      <strong>{analyticsMoney(item.amount)}</strong>
                      {showComparison && comparisonHasData && (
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
                  <i className="bx bx-time-five" aria-hidden="true" />
                </span>
                <span>
                  <strong>Unpaid Balance (Payment Status)</strong>
                  <small>
                    {data.unpaidSummary.shareOfStayRevenue.toFixed(1)}% of Stay Revenue · แยกจากช่องทางชำระเงิน
                  </small>
                </span>
              </span>
              <span className="analytics__paymentValues">
                <strong>{analyticsMoney(data.unpaidSummary.amount)}</strong>
                {showComparison && comparisonHasData && (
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
              Services &amp; Extras Breakdown
              <AnalyticsInfo description="รายได้แยกตามรายการบริการเสริมและทัวร์ (รวมการขายให้แขกนอก) ลงวันที่ทำรายการ เรียงตามยอดรายได้สูงสุด" />
            </h2>
            <span className="analytics__periodLabel">{data.serviceBreakdown.length} items</span>
          </div>
          {data.serviceBreakdown.length === 0 ? (
            <p className="analytics__emptyInline">ยังไม่มีรายการบริการเสริมในช่วงเวลานี้</p>
          ) : (
            <div className="analytics__tableScroll" tabIndex={0} role="region" aria-label="ตารางบริการเสริม">
              <table className="analytics__compactTable">
                <thead>
                  <tr>
                    <th scope="col">Service</th>
                    <th scope="col">Category</th>
                    <th scope="col">Qty</th>
                    <th scope="col">Revenue</th>
                    <th scope="col">Share</th>
                  </tr>
                </thead>
                <tbody>
                  {data.serviceBreakdown.map((service) => (
                    <tr key={service.type}>
                      <th scope="row">{service.label}</th>
                      <td>
                        <span className="analytics__softBadge">
                          {SERVICE_CATEGORY_LABELS[service.category] ?? service.category}
                        </span>
                      </td>
                      <td>{service.count}</td>
                      <td>
                        <span className="analytics__tableMetric">
                          {analyticsMoney(service.revenue)}
                          {showComparison && comparisonHasData && (
                            <AnalyticsChangeBadge value={service.change} emptyLabel="—" />
                          )}
                        </span>
                      </td>
                      <td>{service.share.toFixed(1)}%</td>
                    </tr>
                  ))}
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
