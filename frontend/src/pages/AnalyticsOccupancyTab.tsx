import { useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { AnalyticsResponse } from "../types/analytics";
import {
  analyticsCompactMoney,
  analyticsDateLabel,
  analyticsMoney,
  analyticsWholeMoney,
} from "../helpers/analyticsFormatting";
import AnalyticsChangeBadge from "./AnalyticsChangeBadge";
import { AnalyticsInfo } from "./AnalyticsKpiCard";
import AnalyticsForwardOutlook from "./AnalyticsForwardOutlook";

const AnalyticsOccupancyTab = ({
  data,
  periodLabel,
}: {
  data: AnalyticsResponse;
  periodLabel: string;
}) => {
  const [dowMetric, setDowMetric] = useState<"occupancy" | "revenue">("occupancy");
  const showComparison = data.comparison.enabled && data.comparison.hasData;

  return (
    <>
      <section className="analytics__detailPanel" aria-labelledby="analytics-inventory-title">
        <div className="analytics__detailHeader">
          <h2 className="analytics__title" id="analytics-inventory-title">
            Inventory Performance
            <AnalyticsInfo description="ห้องรวม (Dormitory) ใช้หน่วย bed-nights และ RevPAB · ห้องส่วนตัว (Private Room) ใช้หน่วย room-nights และ RevPAR (ส่วนอัตราเข้าพักรวมของทั้งโฮสเทลคิดตามความจุเตียงรวม 52 เตียง)" />
          </h2>
          <span className="analytics__periodLabel">Dormitory (bed-nights) · Private (room-nights)</span>
        </div>
        <div className="analytics__inventoryGrid">
          {data.inventory.map((item) => {
            const isPrivate = item.id === "private";
            const primaryOccupancy = isPrivate ? item.roomOccupancy : item.occupancy;
            return (
              <article className="analytics__inventoryCard" key={item.id}>
                <div className="analytics__inventoryIdentity">
                  <span className="analytics__channelIcon analytics__channelIcon--direct">
                    <i className={`bx ${isPrivate ? "bx-home" : "bx-bed"}`} aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="analytics__title">
                      {item.name}
                      <AnalyticsInfo
                        description={
                          isPrivate
                            ? "ห้องส่วนตัว (Balcony, Window, Pottery 1–2): 4 ห้อง รวมความจุ 10 เตียง · RevPAR = รายได้ห้องส่วนตัว ÷ room-nights พร้อมขาย"
                            : "ห้องรวม 5 ห้องดอร์ม: 42 เตียง · RevPAB = รายได้ห้องรวม ÷ bed-nights พร้อมขาย"
                        }
                      />
                    </h3>
                    <p className="analytics__inventorySub">
                      Sold {item.soldUnits.toLocaleString("en-US")} /{" "}
                      {item.availableUnits.toLocaleString("en-US")} {item.unitLabel} · ADR{" "}
                      {analyticsWholeMoney(item.adr)}/{isPrivate ? "room" : "bed"}
                    </p>
                  </div>
                </div>
                <dl className="analytics__inventoryMetrics">
                  <div>
                    <dt>{isPrivate ? "Room Occupancy" : "Bed Occupancy"}</dt>
                    <dd>
                      <strong>{primaryOccupancy.toFixed(1)}%</strong>
                      {showComparison && (
                        <AnalyticsChangeBadge value={item.changes[0] ?? null} unit="pts" emptyLabel="—" />
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Allocated Revenue</dt>
                    <dd>
                      <strong>{analyticsWholeMoney(item.revenue)}</strong>
                      {showComparison && (
                        <AnalyticsChangeBadge value={item.changes[1] ?? null} emptyLabel="—" />
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>{item.rateLabel}</dt>
                    <dd>
                      <strong>{analyticsWholeMoney(item.rate)}</strong>
                      {showComparison && (
                        <AnalyticsChangeBadge value={item.changes[2] ?? null} emptyLabel="—" />
                      )}
                    </dd>
                  </div>
                </dl>
                {item.trend.length > 0 && (
                  <div
                    className="analytics__sparkline"
                    role="img"
                    aria-label={`${item.name}: อัตราเข้าพักรายวัน ${periodLabel}`}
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
                          formatter={(value) => [`${Number(value).toFixed(1)}%`, "Daily Occupancy"]}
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
                )}
              </article>
            );
          })}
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
            <AnalyticsInfo description="อัตราเข้าพักและรายได้เฉลี่ยแยกตามกลุ่มห้องพัก (แสดงหน่วย room-nights สำหรับห้องส่วนตัว และ bed-nights สำหรับห้องดอร์ม)" />
          </h2>
          <span className="analytics__periodLabel">{data.roomGroups.length} room groups</span>
        </div>
        <div className="analytics__tableScroll" tabIndex={0} role="region" aria-label="ตารางอัตราเข้าพักรายกลุ่มห้อง">
          <table className="analytics__channelTable">
            <thead>
              <tr>
                <th scope="col">Room Group</th>
                <th scope="col">Type</th>
                <th scope="col">Capacity</th>
                <th scope="col">Occupancy</th>
                <th scope="col">Sold / Available</th>
                <th scope="col">Revenue</th>
                <th scope="col">Rate</th>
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
                  <td>
                    {group.capacity} {group.capacity === 1 ? "bed" : "beds"}
                  </td>
                  <td>
                    <div className="analytics__inlineBarCell">
                      <span className="analytics__tableMetric">
                        {group.occupancy.toFixed(1)}%
                        {showComparison && (
                          <AnalyticsChangeBadge value={group.occupancyChange} unit="pts" emptyLabel="—" />
                        )}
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
                    {group.soldUnits.toLocaleString("en-US")} /{" "}
                    {group.availableUnits.toLocaleString("en-US")}{" "}
                    <small className="analytics__mutedUnit">{group.unitLabel}</small>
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
              <AnalyticsInfo description="ค่าเฉลี่ยอัตราเข้าพักหรือรายได้รายวันแยกตามวันในสัปดาห์ (จันทร์–อาทิตย์) จากวันที่เสร็จสิ้นแล้ว" />
            </h2>
            <div className="analytics__segmented" role="group" aria-label="เลือกตัวชี้วัดรายวันในสัปดาห์">
              <button
                type="button"
                className={`analytics__segmentBtn${dowMetric === "occupancy" ? " analytics__segmentBtn--active" : ""}`}
                aria-pressed={dowMetric === "occupancy"}
                onClick={() => setDowMetric("occupancy")}
              >
                Occupancy
              </button>
              <button
                type="button"
                className={`analytics__segmentBtn${dowMetric === "revenue" ? " analytics__segmentBtn--active" : ""}`}
                aria-pressed={dowMetric === "revenue"}
                onClick={() => setDowMetric("revenue")}
              >
                Avg. Revenue
              </button>
            </div>
          </div>
          <div className="analytics__chartWrapper" role="img" aria-label="แนวโน้มรายวันในสัปดาห์">
            <ResponsiveContainer width="100%" height={235}>
              <BarChart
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
                  axisLine={false}
                  tickLine={false}
                  width={54}
                  domain={dowMetric === "occupancy" ? [0, 100] : [0, "auto"]}
                  tick={{ fill: "#777777", fontSize: 12 }}
                  tickFormatter={(value: number) =>
                    dowMetric === "occupancy" ? `${value}%` : analyticsCompactMoney(value)
                  }
                />
                <Tooltip
                  contentStyle={{
                    border: "none",
                    borderRadius: "1rem",
                    boxShadow: "var(--main-shadow)",
                    fontSize: "0.95rem",
                  }}
                  formatter={(value) =>
                    dowMetric === "occupancy"
                      ? [`${Number(value).toFixed(1)}%`, "Avg. Occupancy"]
                      : [analyticsMoney(Number(value)), "Avg. Daily Revenue"]
                  }
                />
                <Bar
                  dataKey={dowMetric === "occupancy" ? "avgOccupancy" : "avgRevenue"}
                  name={dowMetric === "occupancy" ? "Avg. Occupancy" : "Avg. Daily Revenue"}
                  fill={dowMetric === "occupancy" ? "var(--primary-color)" : "var(--analytics-revenue-color)"}
                  radius={[8, 8, 0, 0]}
                  maxBarSize={32}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="analytics__detailPanel" aria-labelledby="analytics-room-blocks-title">
          <div className="analytics__detailHeader">
            <h2 className="analytics__title" id="analytics-room-blocks-title">
              Room Blocks (Operational Context)
              <AnalyticsInfo description="จำนวน bed-nights ที่ถูกปิดห้องชั่วคราว (ซ่อมบำรุง ใช้ภายใน ฯลฯ) ในช่วงเวลาที่เลือก โดย Room Block ไม่ถูกนับเป็นยอดขาย" />
            </h2>
            <span className="analytics__periodLabel">
              {data.roomBlocksSummary.totalBlockedBedNights.toLocaleString("en-US")} bed-nights
            </span>
          </div>
          {data.roomBlocksSummary.byReason.length === 0 ? (
            <p className="analytics__emptyInline">ไม่มีการปิดห้อง (Room Block) ในช่วงเวลานี้</p>
          ) : (
            <div className="analytics__paymentList">
              {data.roomBlocksSummary.byReason.map((item) => {
                const share =
                  data.roomBlocksSummary.totalBlockedBedNights > 0
                    ? (item.bedNights / data.roomBlocksSummary.totalBlockedBedNights) * 100
                    : 0;
                return (
                  <div className="analytics__paymentRow" key={item.reasonType}>
                    <div className="analytics__paymentRowTop">
                      <strong>{item.label}</strong>
                      <span className="analytics__paymentValues">
                        <strong>{item.bedNights.toLocaleString("en-US")} bed-nights</strong>
                        <span className="analytics__periodLabel">{share.toFixed(0)}%</span>
                      </span>
                    </div>
                    <div className="analytics__progressTrack" aria-hidden="true">
                      <div
                        className="analytics__progressFill"
                        style={{
                          width: `${Math.min(100, share)}%`,
                          backgroundColor: "var(--analytics-muted)",
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <AnalyticsForwardOutlook
        upcomingMonths={data.upcomingMonths}
        today={data.period.today}
        headingId="analytics-occupancy-upcoming"
      />
    </>
  );
};

export default AnalyticsOccupancyTab;
