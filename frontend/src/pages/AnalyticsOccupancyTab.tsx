import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { AnalyticsResponse } from "../types/analytics";
import {
  analyticsCompactMoney,
  analyticsComparisonLabel,
  analyticsDateLabel,
  analyticsMoney,
  analyticsMonthLabel,
} from "../helpers/analyticsFormatting";
import AnalyticsChangeBadge from "./AnalyticsChangeBadge";
import { AnalyticsInfo } from "./AnalyticsOverviewTab";

const AnalyticsOccupancyTab = ({
  data,
  periodLabel,
}: {
  data: AnalyticsResponse;
  periodLabel: string;
}) => {
  const comparisonLabel = analyticsComparisonLabel(data.period);

  return (
    <>
      <section className="analytics__detailPanel" aria-labelledby="analytics-inventory-title">
        <div className="analytics__detailHeader">
          <h2 className="analytics__title" id="analytics-inventory-title">
            Inventory Performance
            <AnalyticsInfo description="Occupancy คิดตามความจุที่จองไว้ต่อคืน · รายได้ค่าห้องสุทธิใช้ฐานเดียวกับ Stay Revenue · การจองที่มีหลายประเภทห้องแบ่งรายได้ตามความจุ × จำนวนคืน · RevPAB / RevPAR ใช้รายได้ค่าห้องสุทธิ ÷ เตียง / ห้องพร้อมขาย ÷ จำนวนวัน" />
          </h2>
          <span className="analytics__periodLabel">{comparisonLabel}</span>
        </div>
        <div className="analytics__inventoryGrid">
          {data.inventory.map((item) => (
            <article className="analytics__inventoryCard" key={item.id}>
              <div className="analytics__inventoryIdentity">
                <span className="analytics__channelIcon analytics__channelIcon--direct">
                  <i className={`bx ${item.id === "private" ? "bx-home" : "bx-bed"}`} aria-hidden="true" />
                </span>
                <div>
                  <h3 className="analytics__title">
                    {item.name}
                    <AnalyticsInfo description={item.id === "private" ? "ห้องส่วนตัว (Balcony, Window, Pottery 1–2)" : "ห้องรวม (เตียงใน 5 ห้องดอร์ม)"} />
                  </h3>
                  <p className="analytics__inventorySub">
                    ขายได้ {item.soldBedNights.toLocaleString("en-US")} / {item.availableBedNights.toLocaleString("en-US")} bed-nights · ADR {analyticsMoney(item.adr)}
                  </p>
                </div>
              </div>
              <dl className="analytics__inventoryMetrics">
                {[
                  { label: "Occupancy", value: `${item.occupancy.toFixed(1)}%` },
                  { label: "Revenue", value: analyticsMoney(item.revenue) },
                  { label: item.rateLabel, value: analyticsMoney(item.rate) },
                ].map((metric, index) => (
                  <div key={metric.label}>
                    <dt>{metric.label}</dt>
                    <dd>
                      <strong>{metric.value}</strong>
                      <AnalyticsChangeBadge
                        value={item.changes[index] ?? null}
                        unit={index === 0 ? "pts" : "%"}
                      />
                    </dd>
                  </div>
                ))}
              </dl>
              <div
                className="analytics__sparkline"
                role="img"
                aria-label={`${item.name}: อัตราเข้าพัก ${periodLabel}`}
              >
                <ResponsiveContainer width="100%" height={100}>
                  <AreaChart data={item.trend} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
                    <XAxis
                      dataKey="date"
                      minTickGap={50}
                      interval="preserveStartEnd"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: "#777777", fontSize: 12 }}
                      tickFormatter={analyticsDateLabel}
                    />
                    <Tooltip
                      contentStyle={{
                        border: "none",
                        borderRadius: "0.85rem",
                        boxShadow: "var(--main-shadow)",
                        fontSize: "0.9rem",
                      }}
                      labelFormatter={(date) => analyticsDateLabel(String(date))}
                      formatter={(value) => [`${Number(value).toFixed(1)}%`, "Occupancy"]}
                    />
                    <Area
                      type="monotone"
                      dataKey="value"
                      stroke="var(--primary-color)"
                      strokeWidth={2}
                      fill="var(--primary-color)"
                      fillOpacity={0.12}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </article>
          ))}
        </div>
        {data.unallocatedRoomRevenue !== 0 && (
          <p className="analytics__basisNote">
            รายได้ค่าห้องที่ยังแยกประเภทห้องไม่ได้: {analyticsMoney(data.unallocatedRoomRevenue)}
          </p>
        )}
      </section>

      <section className="analytics__detailPanel" aria-labelledby="analytics-room-groups-title">
        <div className="analytics__detailHeader">
          <h2 className="analytics__title" id="analytics-room-groups-title">
            Room Group Breakdown
            <AnalyticsInfo description="อัตราเข้าพักและรายได้เฉลี่ยแยกตามกลุ่มห้องพัก (ห้องส่วนตัวและห้องดอร์มแต่ละห้อง)" />
          </h2>
          <span className="analytics__periodLabel">{comparisonLabel}</span>
        </div>
        <div className="analytics__tableScroll" tabIndex={0} role="region" aria-label="ตารางอัตราเข้าพักรายกลุ่มห้อง">
          <table className="analytics__channelTable">
            <thead>
              <tr>
                <th scope="col">Room Group</th>
                <th scope="col">Type</th>
                <th scope="col">Capacity</th>
                <th scope="col">Occupancy</th>
                <th scope="col">Sold / Avail.</th>
                <th scope="col">Revenue</th>
                <th scope="col">RevPAB / RevPAR</th>
              </tr>
            </thead>
            <tbody>
              {data.roomGroups.map((group) => (
                <tr key={group.id}>
                  <th scope="row">{group.name}</th>
                  <td>
                    <span className="analytics__softBadge">
                      {group.category === "private" ? "Private" : "Dorm"}
                    </span>
                  </td>
                  <td>{group.capacity}</td>
                  <td>
                    <div className="analytics__inlineBarCell">
                      <span className="analytics__tableMetric">
                        {group.occupancy.toFixed(1)}%
                        <AnalyticsChangeBadge value={group.occupancyChange} unit="pts" />
                      </span>
                      <div className="analytics__inlineBarTrack" aria-hidden="true">
                        <div
                          className="analytics__inlineBarFill"
                          style={{ width: `${Math.min(100, group.occupancy)}%` }}
                        />
                      </div>
                    </div>
                  </td>
                  <td>
                    {group.soldBedNights.toLocaleString("en-US")} /{" "}
                    {group.availableBedNights.toLocaleString("en-US")}
                  </td>
                  <td>{analyticsMoney(group.revenue)}</td>
                  <td>
                    {analyticsMoney(group.rate)}{" "}
                    <small className="analytics__mutedUnit">{group.rateLabel}</small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="analytics__bottomGrid">
        <section className="analytics__detailPanel" aria-labelledby="analytics-dow-title">
          <div className="analytics__detailHeader">
            <h2 className="analytics__title" id="analytics-dow-title">
              Day-of-Week Pattern
              <AnalyticsInfo description="ค่าเฉลี่ยอัตราเข้าพักและรายได้รายวันแยกตามวันในสัปดาห์ (จันทร์–อาทิตย์) เพื่อช่วยวางแผนราคาและโปรโมชั่น" />
            </h2>
          </div>
          <div className="analytics__chartWrapper" role="img" aria-label="แนวโน้มรายวันในสัปดาห์">
            <ResponsiveContainer width="100%" height={230}>
              <ComposedChart
                data={data.dayOfWeek}
                barCategoryGap="24%"
                margin={{ top: 10, right: 8, bottom: 0, left: 0 }}
              >
                <CartesianGrid stroke="#e7e7e7" strokeOpacity={0.65} strokeDasharray="4 4" vertical={false} />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#777777", fontSize: 12 }}
                />
                <YAxis
                  yAxisId="revenue"
                  axisLine={false}
                  tickLine={false}
                  width={54}
                  tick={{ fill: "#777777", fontSize: 12 }}
                  tickFormatter={(value: number) => analyticsCompactMoney(value)}
                />
                <YAxis
                  yAxisId="occupancy"
                  orientation="right"
                  axisLine={false}
                  tickLine={false}
                  width={42}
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
                  formatter={(value, name) =>
                    name === "Avg. Occupancy"
                      ? [`${Number(value).toFixed(1)}%`, "อัตราเข้าพักเฉลี่ย"]
                      : [analyticsMoney(Number(value)), "รายได้เฉลี่ย/วัน"]
                  }
                />
                <Bar
                  yAxisId="revenue"
                  dataKey="avgRevenue"
                  name="Avg. Revenue"
                  fill="var(--analytics-revenue-color)"
                  radius={[8, 8, 0, 0]}
                  maxBarSize={26}
                />
                <Line
                  yAxisId="occupancy"
                  type="monotone"
                  dataKey="avgOccupancy"
                  name="Avg. Occupancy"
                  stroke="var(--analytics-occupancy-color)"
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: "var(--analytics-occupancy-color)" }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="analytics__detailPanel" aria-labelledby="analytics-blocks-outlook">
          <div className="analytics__detailHeader">
            <h2 className="analytics__title" id="analytics-blocks-outlook">
              Forward Outlook &amp; Room Blocks
              <AnalyticsInfo description="ภาพรวมการจองล่วงหน้าและจำนวน bed-nights ที่ถูกปิดห้อง (Room Block) ในช่วงเวลาที่เลือก (Room Block ไม่ถูกนับเป็นความจุที่ขายได้)" />
            </h2>
          </div>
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
          <div className="analytics__blocksSummary">
            <div className="analytics__blocksHeader">
              <strong>Room Blocks ในช่วงที่เลือก</strong>
              <span>{data.roomBlocksSummary.totalBlockedBedNights.toLocaleString("en-US")} bed-nights</span>
            </div>
            {data.roomBlocksSummary.byReason.length === 0 ? (
              <p className="analytics__basisNote">ไม่มีการปิดห้อง (Room Block) ในช่วงเวลานี้</p>
            ) : (
              <div className="analytics__blocksChips">
                {data.roomBlocksSummary.byReason.map((item) => (
                  <span className="analytics__softBadge" key={item.reasonType}>
                    {item.label}: {item.bedNights} bed-nights
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </>
  );
};

export default AnalyticsOccupancyTab;
