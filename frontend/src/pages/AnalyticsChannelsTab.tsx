import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import bookingLogo from "../../assets/images/booking.jpeg";
import hostelworldLogo from "../../assets/images/hostelworld.png";
import walkInLogo from "../../assets/images/WalkIn.png";
import type { AnalyticsResponse } from "../types/analytics";
import {
  analyticsCompactMoney,
  analyticsComparisonLabel,
  analyticsCountryLabel,
  analyticsMoney,
} from "../helpers/analyticsFormatting";
import AnalyticsChangeBadge from "./AnalyticsChangeBadge";
import { AnalyticsInfo } from "./AnalyticsOverviewTab";

const channelLogos: Record<string, string> = {
  BOOK: bookingLogo,
  HOST: hostelworldLogo,
  WALK: walkInLogo,
};

const AnalyticsChannelsTab = ({ data }: { data: AnalyticsResponse }) => {
  const comparisonLabel = analyticsComparisonLabel(data.period);
  const totalChannelRevenue = data.channels.reduce((sum, ch) => sum + ch.revenue, 0);
  const { bookingBehavior, guestOrigins } = data;

  const behaviorCards = [
    {
      label: "Active Bookings",
      value: bookingBehavior.totalBookings.toLocaleString("en-US"),
      change: data.stats.changes.bookingsCount,
      helper: "จำนวนการจองที่มีรายได้ค่าห้องในช่วงเวลาที่เลือก",
    },
    {
      label: "Avg. Length of Stay",
      value: `${bookingBehavior.avgLengthOfStay.toFixed(1)} nights`,
      helper: "จำนวนคืนเข้าพักเฉลี่ยต่อการจอง",
    },
    {
      label: "Avg. Lead Time",
      value: `${bookingBehavior.avgLeadTimeDays.toFixed(1)} days`,
      helper: "ระยะเวลาจองล่วงหน้าเฉลี่ย (วันสร้างการจองถึงวันเช็คอิน)",
    },
    {
      label: "Cancellation & No-Show",
      value: `${(bookingBehavior.cancellationRate + bookingBehavior.noShowRate).toFixed(1)}%`,
      subtext: `ยกเลิก ${bookingBehavior.cancelledCount} · No-show ${bookingBehavior.noShowCount}`,
      helper: "สัดส่วนการจองที่ถูกยกเลิกหรือไม่มาเข้าพักในช่วงที่เลือก",
    },
    {
      label: "Extension Rate",
      value: `${bookingBehavior.extensionRate.toFixed(1)}%`,
      subtext: `ต่อคืน ${bookingBehavior.extensionCount} · ออกก่อน ${bookingBehavior.earlyCheckoutCount}`,
      helper: "สัดส่วนการจองที่มีการต่อคืนเพิ่มเติม",
    },
  ];

  return (
    <>
      <section className="analytics__stats" aria-label="พฤติกรรมการจอง">
        <div className="analytics__statsGrid">
          {behaviorCards.map((card) => (
            <div className="analytics__statCard" key={card.label}>
              <p className="analytics__statLabel" title={card.helper}>
                {card.label}
              </p>
              <strong className="analytics__statValue analytics__statValue--compact">
                {card.value}
              </strong>
              {card.subtext && <span className="analytics__statSubtext">{card.subtext}</span>}
              {"change" in card && (
                <div className="analytics__comparison">
                  <AnalyticsChangeBadge value={card.change ?? null} />
                  <span className="analytics__change--versus">{comparisonLabel}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="analytics__detailPanel" aria-labelledby="analytics-channel-title">
        <div className="analytics__detailHeader">
          <h2 className="analytics__title" id="analytics-channel-title">
            Channel Performance
            <AnalyticsInfo description="รายได้ค่าห้องสุทธิตามช่องทางของช่วงเข้าพักที่เริ่มในช่วงที่เลือก ไม่รวมบริการ · ADR คำนวณจากรายได้ค่าห้อง ÷ จำนวนคืน · Cancel/No-Show คิดจากการจองที่มีวันเช็คอินในช่วงที่เลือก" />
          </h2>
          <span className="analytics__periodLabel">{comparisonLabel}</span>
        </div>
        <div className="analytics__tableScroll" tabIndex={0} role="region" aria-label="ตารางผลการดำเนินงานตามช่องทาง">
          <table className="analytics__channelTable">
            <thead>
              <tr>
                <th scope="col">Channel</th>
                <th scope="col">Bookings</th>
                <th scope="col">Revenue</th>
                <th scope="col">ADR</th>
                <th scope="col">Avg. Nights</th>
                <th scope="col">Cancel / No-Show</th>
                <th scope="col">Revenue Share</th>
              </tr>
            </thead>
            <tbody>
              {data.channels.map((channel) => {
                const revenueShare =
                  totalChannelRevenue > 0 ? (channel.revenue / totalChannelRevenue) * 100 : 0;
                const logo = channelLogos[channel.id];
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
                        <AnalyticsChangeBadge value={channel.change} />
                      </span>
                    </td>
                    <td>
                      <span className="analytics__tableMetric">
                        {analyticsMoney(channel.revenue)}
                        <AnalyticsChangeBadge value={channel.revenueChange} />
                      </span>
                    </td>
                    <td>{analyticsMoney(channel.adr)}</td>
                    <td>{channel.averageNights.toFixed(1)}</td>
                    <td>{channel.cancellationRate.toFixed(1)}%</td>
                    <td>{revenueShare.toFixed(1)}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="analytics__trendPanel" aria-label="กราฟเปรียบเทียบรายได้ตามช่องทาง">
        <div className="analytics__chartHeader">
          <h2 className="analytics__title">
            Channel Revenue Comparison
            <AnalyticsInfo description="เปรียบเทียบรายได้ค่าห้องสุทธิของแต่ละช่องทางระหว่างช่วงที่เลือกกับช่วงเปรียบเทียบ" />
          </h2>
          <div className="analytics__trendLegend">
            <span>
              <i className="analytics__trendLegendBar" />
              ช่วงที่เลือก
            </span>
            <span>
              <i className="analytics__trendLegendMutedBar" />
              {data.period.compare === "yoy" ? "ปีก่อน" : "ช่วงก่อนหน้า"}
            </span>
          </div>
        </div>
        <div className="analytics__chartWrapper" role="img" aria-label="เปรียบเทียบรายได้ตามช่องทาง">
          <ResponsiveContainer width="100%" height={230}>
            <BarChart
              data={data.channels}
              barGap={6}
              margin={{ top: 10, right: 12, bottom: 0, left: 0 }}
            >
              <CartesianGrid stroke="#e7e7e7" strokeOpacity={0.65} strokeDasharray="4 4" vertical={false} />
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
                contentStyle={{
                  border: "none",
                  borderRadius: "1rem",
                  boxShadow: "var(--main-shadow)",
                  fontSize: "0.95rem",
                }}
                formatter={(value, name) => [analyticsMoney(Number(value)), String(name)]}
              />
              <Bar
                dataKey="revenue"
                name="ช่วงที่เลือก"
                fill="var(--primary-color)"
                radius={[8, 8, 0, 0]}
                maxBarSize={28}
              />
              <Bar
                dataKey="previousRevenue"
                name={data.period.compare === "yoy" ? "ปีก่อน" : "ช่วงก่อนหน้า"}
                fill="#d4dce3"
                radius={[8, 8, 0, 0]}
                maxBarSize={28}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <div className="analytics__bottomGrid">
        <section className="analytics__detailPanel" aria-labelledby="analytics-los-title">
          <div className="analytics__detailHeader">
            <h2 className="analytics__title" id="analytics-los-title">
              Length of Stay Distribution
              <AnalyticsInfo description="การกระจายตัวของจำนวนคืนเข้าพักจากการจองที่เช็คอินในช่วงเวลาที่เลือก" />
            </h2>
            <span className="analytics__periodLabel">
              {bookingBehavior.checkInBookings.toLocaleString("en-US")} bookings
            </span>
          </div>
          <div className="analytics__paymentList">
            {bookingBehavior.lengthOfStayDistribution.map((bucket) => (
              <div className="analytics__paymentRow" key={bucket.bucket}>
                <div className="analytics__paymentRowTop">
                  <strong>{bucket.bucket}</strong>
                  <span className="analytics__paymentValues">
                    <strong>{bucket.count}</strong>
                    <span className="analytics__periodLabel">{bucket.share.toFixed(1)}%</span>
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

        <section className="analytics__detailPanel" aria-labelledby="analytics-origins-title">
          <div className="analytics__detailHeader">
            <h2 className="analytics__title" id="analytics-origins-title">
              Guest Origins
              <AnalyticsInfo description="สัดส่วนสัญชาติของแขกที่บันทึกข้อมูลแล้ว (ข้อมูลรวมแบบไม่ระบุตัวตน)" />
            </h2>
            <span className="analytics__periodLabel">
              บันทึกแล้ว {guestOrigins.recordedCount} / {guestOrigins.totalCount}
            </span>
          </div>
          {guestOrigins.topCountries.length === 0 ? (
            <p className="analytics__emptyInline">ยังไม่มีข้อมูลสัญชาติแขกในช่วงเวลานี้</p>
          ) : (
            <div className="analytics__paymentList">
              {guestOrigins.topCountries.map((country) => (
                <div className="analytics__paymentRow" key={country.countryCode}>
                  <div className="analytics__paymentRowTop">
                    <span>
                      <strong>{analyticsCountryLabel(country.countryCode)}</strong>
                      {country.countryCode !== "OTHER" && (
                        <small className="analytics__countryCode">{country.countryCode}</small>
                      )}
                    </span>
                    <span className="analytics__paymentValues">
                      <strong>{country.count}</strong>
                      <span className="analytics__periodLabel">{country.share.toFixed(1)}%</span>
                    </span>
                  </div>
                  <div className="analytics__progressTrack" aria-hidden="true">
                    <div
                      className="analytics__progressFill"
                      style={{
                        width: `${Math.min(100, Math.max(0, country.share))}%`,
                        backgroundColor: "var(--payment-method-ota)",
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
