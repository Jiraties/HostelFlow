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
import type { AnalyticsPaymentMethodItem, AnalyticsResponse } from "../types/analytics";
import {
  analyticsCompactMoney,
  analyticsComparisonLabel,
  analyticsDateLabel,
  analyticsMoney,
  analyticsShortMonthLabel,
  analyticsTrendAxisLabel,
} from "../helpers/analyticsFormatting";
import AnalyticsChangeBadge from "./AnalyticsChangeBadge";
import { AnalyticsInfo } from "./AnalyticsOverviewTab";

const PAYMENT_METHOD_META: Record<
  AnalyticsPaymentMethodItem["method"],
  { label: string; color: string; icon: string }
> = {
  OTA: { label: "OTA", color: "var(--payment-method-ota)", icon: "bx-buildings" },
  Cash: { label: "Cash", color: "var(--payment-method-cash)", icon: "bx-money" },
  Card: { label: "Card", color: "var(--payment-method-card)", icon: "bx-credit-card" },
  Transfer: { label: "Transfer", color: "var(--payment-method-transfer)", icon: "bx-transfer" },
  Unpaid: { label: "Unpaid", color: "var(--payment-method-unpaid)", icon: "bx-time-five" },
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
  const comparisonLabel = analyticsComparisonLabel(data.period);
  const showMonthlyChart = data.monthlyTrend.length > 1;
  const chartData = showMonthlyChart
    ? data.monthlyTrend.map((m) => ({
        xKey: m.month,
        revenue: m.revenue,
        collectedRevenue: m.collectedRevenue,
        previousRevenue: m.previousRevenue,
      }))
    : data.trendSeries.points.map((p) => ({
        xKey: p.key,
        revenue: p.revenue,
        collectedRevenue: p.collectedRevenue,
        previousRevenue: p.previousRevenue,
      }));

  const financeStats = [
    {
      label: "Room Revenue",
      value: analyticsMoney(data.stats.roomRevenue),
      helper: "รายได้ค่าห้องสุทธิ (รวมการต่อคืนและหักส่วนลด/คืนเงินค่าห้อง)",
    },
    {
      label: "Services & Extras",
      value: analyticsMoney(data.stats.serviceRevenue),
      helper: "รายได้จากทัวร์ เช่ารถ ซักรีด และบริการเสริม (รวมแขกนอก)",
    },
    {
      label: "Collected Revenue",
      value: analyticsMoney(data.stats.collectedRevenue),
      change: data.stats.changes.collectedRevenue,
      helper: `เก็บเงินได้ ${data.stats.collectionRate.toFixed(1)}% ของ Stay Revenue`,
      subtext: `Collection Rate ${data.stats.collectionRate.toFixed(1)}%`,
    },
    {
      label: "ADR",
      value: analyticsMoney(data.stats.adr),
      change: data.stats.changes.adr,
      helper: "Average Daily Rate = รายได้ค่าห้องสุทธิ ÷ จำนวนคืนที่ขายได้",
    },
  ];

  return (
    <>
      <section className="analytics__stats" aria-label="สรุปรายได้และการรับชำระ">
        <div className="analytics__statsGrid analytics__statsGrid--four">
          {financeStats.map((stat) => (
            <div className="analytics__statCard" key={stat.label}>
              <p className="analytics__statLabel" title={stat.helper}>
                {stat.label}
              </p>
              <strong className="analytics__statValue">{stat.value}</strong>
              {stat.subtext && <span className="analytics__statSubtext">{stat.subtext}</span>}
              {"change" in stat && (
                <div className="analytics__comparison">
                  <AnalyticsChangeBadge value={stat.change ?? null} />
                  <span className="analytics__change--versus">{comparisonLabel}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="analytics__trendPanel" aria-label="กราฟรายได้คาดการณ์เทียบยอดรับชำระ">
        <div className="analytics__chartHeader">
          <div>
            <h2 className="analytics__title">
              {showMonthlyChart ? "Monthly Revenue & Collection" : "Expected vs Collected Revenue"}
              <AnalyticsInfo description="เปรียบเทียบยอด Expected Stay Revenue กับยอดที่รับชำระแล้ว (Collected) และยอดค้างชำระ (Unpaid)" />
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
              {showMonthlyChart && (
                <span>
                  <i className="analytics__trendLegendDashed" />
                  {data.period.compare === "yoy" ? "ปีก่อน" : "ช่วงก่อน"}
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
                    ? analyticsShortMonthLabel(String(value))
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
                    ? analyticsShortMonthLabel(String(value))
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
                fillOpacity={0.8}
                radius={[8, 8, 0, 0]}
                maxBarSize={22}
              />
              {showMonthlyChart && (
                <Line
                  type="monotone"
                  dataKey="previousRevenue"
                  name={data.period.compare === "yoy" ? "ปีก่อน" : "ช่วงก่อน"}
                  stroke="#9aa3ad"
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
              <AnalyticsInfo description="สัดส่วนยอดรายได้ตามช่องทางชำระเงิน (OTA, Cash, Card, Transfer และ Unpaid) ในช่วงเวลาที่เลือก" />
            </h2>
            <span className="analytics__periodLabel">{comparisonLabel}</span>
          </div>
          <div className="analytics__paymentList">
            {data.paymentMethods.map((item) => {
              const meta = PAYMENT_METHOD_META[item.method];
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
                        <small>{item.share.toFixed(1)}%</small>
                      </span>
                    </span>
                    <span className="analytics__paymentValues">
                      <strong>{analyticsMoney(item.amount)}</strong>
                      <AnalyticsChangeBadge
                        value={item.change}
                        lowerIsBetter={item.method === "Unpaid"}
                      />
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
        </section>

        <section className="analytics__detailPanel" aria-labelledby="analytics-services-title">
          <div className="analytics__detailHeader">
            <h2 className="analytics__title" id="analytics-services-title">
              Services &amp; Extras Breakdown
              <AnalyticsInfo description="รายได้แยกตามรายการบริการเสริมและทัวร์ (รวมการขายให้แขกนอก) เรียงตามยอดรายได้สูงสุด" />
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
                          <AnalyticsChangeBadge value={service.change} />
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
