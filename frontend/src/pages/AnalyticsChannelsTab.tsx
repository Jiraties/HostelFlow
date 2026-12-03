import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { platformMap } from "../helpers/maps";
import type { PlatformId } from "../types/bookingTypes";
import type { AnalyticsResponse } from "../types/analytics";
import {
  analyticsCompactMoney,
  analyticsCountryLabel,
  analyticsMoney,
} from "../helpers/analyticsFormatting";
import AnalyticsChangeBadge from "./AnalyticsChangeBadge";
import AnalyticsKpiCard, { AnalyticsInfo } from "./AnalyticsKpiCard";

const LOS_BUCKET_LABELS: Record<string, string> = {
  "1 night": "1 คืน",
  "2–3 nights": "2–3 คืน",
  "4–6 nights": "4–6 คืน",
  "7+ nights": "7+ คืน",
};

const channelColor = (id: string) =>
  platformMap[id as PlatformId]?.color ?? "var(--primary-color)";

const channelLogo = (id: string) => platformMap[id as PlatformId]?.logo;

type ChannelSortKey =
  | "name"
  | "bookings"
  | "revenue"
  | "adr"
  | "averageNights"
  | "cancellationRate"
  | "share";

const AnalyticsChannelsTab = ({ data, showChangeBadges }: { data: AnalyticsResponse; showChangeBadges: boolean }) => {
  const [sortKey, setSortKey] = useState<ChannelSortKey>("revenue");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const showComparison = data.comparison.enabled;
  const comparisonHasData = data.comparison.hasData;
  const showComparisonChanges = showChangeBadges && showComparison && comparisonHasData;
  const prev = data.stats.previous;
  const { bookingBehavior, guestOrigins } = data;
  const totalChannelRevenue = data.channels.reduce(
    (sum, ch) => sum + ch.revenue,
    0,
  );

  const toggleSort = (nextKey: ChannelSortKey) => {
    if (sortKey === nextKey) {
      setSortDir((dir) => (dir === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(nextKey);
      setSortDir(nextKey === "name" ? "asc" : "desc");
    }
  };

  const sortedChannels = useMemo(() => {
    const withShare = data.channels.map((channel) => ({
      ...channel,
      share:
        totalChannelRevenue > 0
          ? (channel.revenue / totalChannelRevenue) * 100
          : 0,
    }));
    return withShare.sort((a, b) => {
      const mul = sortDir === "asc" ? 1 : -1;
      if (sortKey === "name") return a.name.localeCompare(b.name) * mul;
      return (a[sortKey] - b[sortKey]) * mul;
    });
  }, [data.channels, sortKey, sortDir, totalChannelRevenue]);

  const combinedCancelRate = Number(
    (bookingBehavior.cancellationRate + bookingBehavior.noShowRate).toFixed(1),
  );
  const prevCombinedCancelRate = prev
    ? Number((prev.cancellationRate + prev.noShowRate).toFixed(1))
    : null;
  const cancelRateDelta =
    prevCombinedCancelRate !== null
      ? Number((combinedCancelRate - prevCombinedCancelRate).toFixed(1))
      : null;

  const extensionRateDelta =
    prev !== null
      ? Number((bookingBehavior.extensionRate - prev.extensionRate).toFixed(1))
      : null;

  const renderSortHeader = (key: ChannelSortKey, label: string) => {
    const active = sortKey === key;
    return (
      <th
        scope="col"
        aria-sort={
          active ? (sortDir === "asc" ? "ascending" : "descending") : "none"
        }
      >
        <button
          type="button"
          className={`analytics__sortBtn${active ? " analytics__sortBtn--active" : ""}`}
          onClick={() => toggleSort(key)}
        >
          <span>{label}</span>
          <i
            className={`bx ${
              active
                ? sortDir === "asc"
                  ? "bx-chevron-up"
                  : "bx-chevron-down"
                : "bx-sort-alt-2"
            }`}
            aria-hidden="true"
          />
        </button>
      </th>
    );
  };

  return (
    <>
      <section className="analytics__stats" aria-label="พฤติกรรมการจอง">
        <div className="analytics__statsGrid">
          <AnalyticsKpiCard
            label="การจองที่มีรายได้"
            value={bookingBehavior.totalBookings.toLocaleString("en-US")}
            change={data.stats.changes.bookingsCount}
            previousValue={
              prev ? prev.bookingsCount.toLocaleString("en-US") : null
            }
            showComparison={showComparison}
            showChangeBadges={showChangeBadges}
            comparisonHasData={comparisonHasData}
            compactValue
          />
          <AnalyticsKpiCard
            label="ระยะเวลาพักเฉลี่ย"
            value={`${bookingBehavior.avgLengthOfStay.toFixed(1)} คืน`}
            helper="จำนวนคืนเข้าพักเฉลี่ยต่อการจองที่เช็คอินในช่วงที่เลือก"
            guideId="avg_los"
            compactValue
          />
          <AnalyticsKpiCard
            label="จองล่วงหน้าเฉลี่ย"
            value={`${bookingBehavior.avgLeadTimeDays.toFixed(1)} วัน`}
            helper="ระยะเวลาจองล่วงหน้าเฉลี่ย (วันสร้างการจองถึงวันเช็คอิน)"
            guideId="avg_lead_time"
            compactValue
          />
          <AnalyticsKpiCard
            label="ยกเลิกและ No-Show"
            value={`${combinedCancelRate.toFixed(1)}%`}
            subtext={`ยกเลิก ${bookingBehavior.cancelledCount} · No-Show ${bookingBehavior.noShowCount}`}
            helper="สัดส่วนการจองที่ถูกยกเลิกหรือไม่มาเข้าพักจากการจองทั้งหมดที่มีวันเช็คอินในช่วงที่เลือก"
            guideId="cancel_noshow"
            change={cancelRateDelta}
            unit="pts"
            lowerIsBetter
            previousValue={
              prevCombinedCancelRate !== null
                ? `${prevCombinedCancelRate.toFixed(1)}%`
                : null
            }
            showComparison={showComparison}
            showChangeBadges={showChangeBadges}
            comparisonHasData={comparisonHasData}
            compactValue
          />
          <AnalyticsKpiCard
            label="อัตราการต่อคืน"
            value={`${bookingBehavior.extensionRate.toFixed(1)}%`}
            subtext={`ต่อคืน ${bookingBehavior.extensionCount} · ออกก่อนกำหนด ${bookingBehavior.earlyCheckoutCount}`}
            helper="สัดส่วนการจองที่มีการต่อคืนเพิ่มเติม"
            guideId="extension_rate"
            change={extensionRateDelta}
            unit="pts"
            previousValue={prev ? `${prev.extensionRate.toFixed(1)}%` : null}
            showComparison={showComparison}
            showChangeBadges={showChangeBadges}
            comparisonHasData={comparisonHasData}
            compactValue
          />
        </div>
      </section>

      <section
        className="analytics__detailPanel"
        aria-labelledby="analytics-channel-title"
      >
        <div className="analytics__detailHeader">
          <h2 className="analytics__title" id="analytics-channel-title">
            ผลประกอบการตามช่องทาง
            <AnalyticsInfo
              guideId="channel_performance"
              description="คลิกหัวคอลัมน์เพื่อเรียงลำดับ · รายได้ค่าห้องสุทธิตามช่องทางของช่วงเข้าพักที่เริ่มในช่วงที่เลือก ไม่รวมบริการ · ADR คำนวณจากรายได้ค่าห้อง ÷ จำนวนคืน"
            />
          </h2>
          <span className="analytics__periodLabel">
            คลิกหัวคอลัมน์เพื่อเรียงลำดับ
          </span>
        </div>
        <div
          className="analytics__tableScroll"
          tabIndex={0}
          role="region"
          aria-label="ตารางผลการดำเนินงานตามช่องทาง"
        >
          <table className="analytics__channelTable">
            <thead>
              <tr>
                {renderSortHeader("name", "ช่องทาง")}
                {renderSortHeader("bookings", "จำนวนจอง")}
                {renderSortHeader("revenue", "รายได้")}
                {renderSortHeader("adr", "ADR")}
                {renderSortHeader("averageNights", "คืนเฉลี่ย")}
                {renderSortHeader("cancellationRate", "ยกเลิก / No-Show")}
                {renderSortHeader("share", "สัดส่วนรายได้")}
              </tr>
            </thead>
            <tbody>
              {sortedChannels.map((channel) => {
                const logo = channelLogo(channel.id);
                return (
                  <tr key={channel.name}>
                    <th scope="row">
                      <span className="analytics__channelIdentity">
                        {logo ? (
                          <img
                            className="analytics__channelLogo"
                            src={logo}
                            alt=""
                            width={40}
                            height={40}
                          />
                        ) : (
                          <span className="analytics__channelIcon analytics__channelIcon--direct">
                            <i className="bx bx-link" aria-hidden="true" />
                          </span>
                        )}
                        {channel.name}
                      </span>
                    </th>
                    <td>
                      <span className="analytics__tableMetric">
                        {channel.bookings}
                        {showComparisonChanges && (
                          <AnalyticsChangeBadge
                            value={channel.change}
                            emptyLabel="—"
                          />
                        )}
                      </span>
                    </td>
                    <td>
                      <span className="analytics__tableMetric">
                        {analyticsMoney(channel.revenue)}
                        {showComparisonChanges && (
                          <AnalyticsChangeBadge
                            value={channel.revenueChange}
                            emptyLabel="—"
                          />
                        )}
                      </span>
                    </td>
                    <td>{analyticsMoney(channel.adr)}</td>
                    <td>{channel.averageNights.toFixed(1)}</td>
                    <td>{channel.cancellationRate.toFixed(1)}%</td>
                    <td>{channel.share.toFixed(1)}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section
        className="analytics__trendPanel"
        aria-label="กราฟเปรียบเทียบรายได้ตามช่องทาง"
      >
        <div className="analytics__chartHeader">
          <h2 className="analytics__title">
            เปรียบเทียบรายได้ตามช่องทาง
          </h2>
          <div className="analytics__trendLegend">
            <span>
              <i className="analytics__trendLegendBar" />
              ช่วงที่เลือก
            </span>
            {showComparison && comparisonHasData && (
              <span>
                <i className="analytics__trendLegendMutedBar" />
                {data.period.compare === "yoy"
                  ? "ช่วงเดียวกันปีก่อน"
                  : "ช่วงก่อนหน้า"}
              </span>
            )}
          </div>
        </div>
        <div
          className="analytics__chartWrapper"
          role="img"
          aria-label="เปรียบเทียบรายได้ตามช่องทาง"
        >
          <ResponsiveContainer width="100%" height={230}>
            <BarChart
              data={data.channels}
              barGap={6}
              margin={{ top: 10, right: 12, bottom: 0, left: 0 }}
            >
              <CartesianGrid
                stroke="#e7e7e7"
                strokeOpacity={0.65}
                strokeDasharray="4 4"
                vertical={false}
              />
              <XAxis
                dataKey="name"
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
                cursor={{ fill: "rgba(15, 23, 42, 0.04)", radius: 10 }}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const channel = payload[0]?.payload as
                    | AnalyticsResponse["channels"][number]
                    | undefined;
                  if (!channel) return null;
                  const comparisonLabel =
                    data.period.compare === "yoy"
                      ? "ช่วงเดียวกันปีก่อน"
                      : "ช่วงก่อนหน้า";

                  return (
                    <div className="analytics__customTooltip">
                      <p className="analytics__customTooltipDate analytics__customTooltipTitle">
                        <span
                          className="analytics__colorDot"
                          style={{ backgroundColor: channelColor(channel.id) }}
                        />
                        {channel.name}
                      </p>
                      <div className="analytics__customTooltipRow">
                        <span>ช่วงที่เลือก</span>
                        <strong>{analyticsMoney(channel.revenue)}</strong>
                      </div>
                      {showComparison && comparisonHasData && (
                        <div className="analytics__customTooltipRow analytics__customTooltipRow--muted">
                          <span>{comparisonLabel}</span>
                          <strong>{analyticsMoney(channel.previousRevenue)}</strong>
                        </div>
                      )}
                    </div>
                  );
                }}
              />
              <Bar
                dataKey="revenue"
                name="ช่วงที่เลือก"
                fill="var(--primary-color)"
                radius={[8, 8, 0, 0]}
                maxBarSize={28}
              >
                {data.channels.map((channel) => (
                  <Cell key={channel.id} fill={channelColor(channel.id)} />
                ))}
              </Bar>
              {showComparison && comparisonHasData && (
                <Bar
                  dataKey="previousRevenue"
                  name={
                    data.period.compare === "yoy"
                      ? "ช่วงเดียวกันปีก่อน"
                      : "ช่วงก่อนหน้า"
                  }
                  fill="#e2e8f0"
                  radius={[8, 8, 0, 0]}
                  maxBarSize={28}
                />
              )}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <div className="analytics__bottomGrid">
        <section
          className="analytics__detailPanel"
          aria-labelledby="analytics-los-title"
        >
          <div className="analytics__detailHeader">
            <h2 className="analytics__title" id="analytics-los-title">
              การกระจายจำนวนคืนเข้าพัก
            </h2>
            <span className="analytics__periodLabel">
              {bookingBehavior.checkInBookings.toLocaleString("en-US")}{" "}
              การเข้าพัก
            </span>
          </div>
          <div className="analytics__paymentList">
            {bookingBehavior.lengthOfStayDistribution.map((bucket) => (
              <div className="analytics__paymentRow" key={bucket.bucket}>
                <div className="analytics__paymentRowTop">
                  <span className="analytics__distributionLabel">
                    {LOS_BUCKET_LABELS[bucket.bucket] ?? bucket.bucket}
                  </span>
                  <span className="analytics__paymentValues">
                    <strong>{bucket.count}</strong>
                    <span className="analytics__periodLabel">
                      {bucket.share.toFixed(1)}%
                    </span>
                  </span>
                </div>
                <div className="analytics__progressTrack" aria-hidden="true">
                  <div
                    className="analytics__progressFill"
                    style={{
                      width: `${Math.min(100, Math.max(0, bucket.share))}%`,
                      backgroundColor: "var(--primary-color)",
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section
          className="analytics__detailPanel"
          aria-labelledby="analytics-origins-title"
        >
          <div className="analytics__detailHeader">
            <h2 className="analytics__title" id="analytics-origins-title">
              สัญชาติแขก
            </h2>
            {guestOrigins.totalCount > 0 && (
              <span className="analytics__periodLabel">
                {guestOrigins.totalCount.toLocaleString("en-US")} การเข้าพัก
              </span>
            )}
          </div>

          {guestOrigins.totalCount > 0 &&
            guestOrigins.recordedCount < guestOrigins.totalCount && (
              <p className="analytics__originCoverageNote">
                <i className="bx bx-info-circle" aria-hidden="true" />
                <span>
                  บันทึกสัญชาติแล้ว{" "}
                  {guestOrigins.recordedCount.toLocaleString("en-US")} จาก{" "}
                  {guestOrigins.totalCount.toLocaleString("en-US")} การเข้าพัก (
                  {guestOrigins.completenessRate.toFixed(1)}%)
                </span>
              </p>
            )}

          {guestOrigins.topCountries.length === 0 ? (
            <p className="analytics__emptyInline">
              ยังไม่มีข้อมูลสัญชาติแขกในช่วงเวลานี้
            </p>
          ) : (
            <div className="analytics__paymentList">
              {guestOrigins.topCountries.map((country) => (
                <div
                  className="analytics__paymentRow"
                  key={country.countryCode}
                >
                  <div className="analytics__paymentRowTop">
                    <span className="analytics__distributionLabel">
                      {analyticsCountryLabel(country.countryCode)}
                      {country.countryCode !== "OTHER" && (
                        <small className="analytics__countryCode">
                          {country.countryCode}
                        </small>
                      )}
                    </span>
                    <span className="analytics__paymentValues">
                      <strong>{country.count}</strong>
                      <span className="analytics__periodLabel">
                        {country.share.toFixed(1)}%
                      </span>
                    </span>
                  </div>
                  <div className="analytics__progressTrack" aria-hidden="true">
                    <div
                      className="analytics__progressFill"
                      style={{
                        width: `${Math.min(100, Math.max(0, country.share))}%`,
                        backgroundColor: "var(--primary-color)",
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
};

export default AnalyticsChannelsTab;
