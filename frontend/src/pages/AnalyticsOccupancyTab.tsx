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

const THAI_DOW_LABELS: Record<string, string> = {
  Mon: "จ.",
  Tue: "อ.",
  Wed: "พ.",
  Thu: "พฤ.",
  Fri: "ศ.",
  Sat: "ส.",
  Sun: "อา.",
};

const AnalyticsOccupancyTab = ({
  data,
  showChangeBadges,
  periodLabel,
}: {
  data: AnalyticsResponse;
  showChangeBadges: boolean;
  periodLabel: string;
}) => {
  const [dowMetric, setDowMetric] = useState<"occupancy" | "revenue">("occupancy");
  const showComparisonChanges = showChangeBadges && data.comparison.enabled && data.comparison.hasData;
  const dowData = data.dayOfWeek.map((d) => ({
    ...d,
    thaiLabel: THAI_DOW_LABELS[d.label] ?? d.label,
  }));

  return (
    <>
      <section className="analytics__detailPanel" aria-labelledby="analytics-inventory-title">
        <div className="analytics__detailHeader">
          <h2 className="analytics__title" id="analytics-inventory-title">
            ผลประกอบการแยกประเภทห้องพัก
            <AnalyticsInfo
              guideId="inventory_performance"
              description="ห้องดอร์มใช้หน่วย bednights และ RevPAB · ห้องส่วนตัวใช้หน่วยห้อง-คืน และ RevPAR (ส่วน Occupancy รวมของทั้งโฮสเทลคิดตามความจุเตียงรวม 52 เตียง)"
            />
          </h2>
          <span className="analytics__periodLabel">ห้องดอร์ม (bednights) · ห้องส่วนตัว (ห้อง-คืน)</span>
        </div>
        <div className="analytics__inventoryGrid">
          {data.inventory.map((item) => {
            const isPrivate = item.id === "private";
            const primaryOccupancy = isPrivate ? item.roomOccupancy : item.occupancy;
            const displayName = isPrivate ? "ห้องส่วนตัว (Private)" : "ห้องดอร์ม (Dorm)";
            const unitLabelTh = isPrivate ? "ห้อง-คืน" : "bednights";
            return (
              <article className="analytics__inventoryCard" key={item.id}>
                <div className="analytics__inventoryIdentity">
                  <span className="analytics__channelIcon analytics__channelIcon--direct">
                    <i className={`bx ${isPrivate ? "bx-home" : "bx-bed"}`} aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="analytics__title">
                      {displayName}
                      <AnalyticsInfo
                        guideId={isPrivate ? "inventory_private" : "inventory_dorm"}
                        description={
                          isPrivate
                            ? "ห้องส่วนตัว (Balcony, Window, Pottery 1–2): 4 ห้อง รวมความจุ 10 เตียง · RevPAR = รายได้ห้องส่วนตัว ÷ ห้อง-คืนพร้อมขาย"
                            : "ห้องดอร์ม 5 ห้อง: 42 เตียง · RevPAB = รายได้ห้องดอร์ม ÷ bednights พร้อมขาย"
                        }
                      />
                    </h3>
                    <p className="analytics__inventorySub">
                      ขายได้ {item.soldUnits.toLocaleString("en-US")} /{" "}
                      {item.availableUnits.toLocaleString("en-US")} {unitLabelTh} · ADR{" "}
                      {analyticsWholeMoney(item.adr)}/{isPrivate ? "ห้อง" : "เตียง"}
                    </p>
                  </div>
                </div>
                <dl className="analytics__inventoryMetrics">
                  <div>
                    <dt>{isPrivate ? "Room Occupancy" : "Bed Occupancy"}</dt>
                    <dd>
                      <strong>{primaryOccupancy.toFixed(1)}%</strong>
                      {showComparisonChanges && (
                        <AnalyticsChangeBadge value={item.changes[0] ?? null} unit="pts" emptyLabel="—" />
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>รายได้ค่าห้อง</dt>
                    <dd>
                      <strong>{analyticsWholeMoney(item.revenue)}</strong>
                      {showComparisonChanges && (
                        <AnalyticsChangeBadge value={item.changes[1] ?? null} emptyLabel="—" />
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>{item.rateLabel}</dt>
                    <dd>
                      <strong>{analyticsWholeMoney(item.rate)}</strong>
                      {showComparisonChanges && (
                        <AnalyticsChangeBadge value={item.changes[2] ?? null} emptyLabel="—" />
                      )}
                    </dd>
                  </div>
                </dl>
                {item.trend.length > 0 && (
                  <div
                    className="analytics__sparkline"
                    role="img"
                    aria-label={`${displayName}: อัตราเข้าพักรายวัน ${periodLabel}`}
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
                          formatter={(value) => [`${Number(value).toFixed(1)}%`, "Occupancy รายวัน"]}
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
            สรุปตามกลุ่มห้องพัก
            <AnalyticsInfo
              guideId="room_groups"
              description="Occupancy และรายได้เฉลี่ยแยกตามกลุ่มห้องพัก (แสดงหน่วยห้อง-คืนสำหรับห้องส่วนตัว และ bednights สำหรับห้องดอร์ม)"
            />
          </h2>
          <span className="analytics__periodLabel">{data.roomGroups.length} กลุ่มห้อง</span>
        </div>
        <div className="analytics__tableScroll" tabIndex={0} role="region" aria-label="ตารางอัตราเข้าพักรายกลุ่มห้อง">
          <table className="analytics__channelTable">
            <thead>
              <tr>
                <th scope="col">กลุ่มห้อง</th>
                <th scope="col">ประเภท</th>
                <th scope="col">ความจุ</th>
                <th scope="col">Occupancy</th>
                <th scope="col">ขายได้ / พร้อมขาย</th>
                <th scope="col">รายได้</th>
                <th scope="col">อัตราเฉลี่ย</th>
              </tr>
            </thead>
            <tbody>
              {data.roomGroups.map((group) => (
                <tr key={group.id}>
                  <th scope="row">{group.name}</th>
                  <td>
                    <span className="analytics__softBadge">
                      {group.category === "private" ? "ห้องส่วนตัว" : "ห้องดอร์ม"}
                    </span>
                  </td>
                  <td>{group.capacity} เตียง</td>
                  <td>
                    <div className="analytics__inlineBarCell">
                      <span className="analytics__tableMetric">
                        {group.occupancy.toFixed(1)}%
                        {showComparisonChanges && (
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
                    <small className="analytics__mutedUnit">
                      {group.category === "private" ? "ห้อง-คืน" : "bednights"}
                    </small>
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
              แนวโน้มตามวันในสัปดาห์
              <AnalyticsInfo
                guideId="day_of_week"
                description="ค่าเฉลี่ย Occupancy หรือรายได้รายวันแยกตามวันในสัปดาห์ (จันทร์–อาทิตย์) จากวันที่เสร็จสิ้นแล้ว"
              />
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
                รายได้เฉลี่ย
              </button>
            </div>
          </div>
          <div className="analytics__chartWrapper" role="img" aria-label="แนวโน้มรายวันในสัปดาห์">
            <ResponsiveContainer width="100%" height={235}>
              <BarChart
                data={dowData}
                barCategoryGap="24%"
                margin={{ top: 10, right: 8, bottom: 0, left: 0 }}
              >
                <CartesianGrid stroke="#e7e7e7" strokeOpacity={0.65} strokeDasharray="4 4" vertical={false} />
                <XAxis
                  dataKey="thaiLabel"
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
                      ? [`${Number(value).toFixed(1)}%`, "Occupancy เฉลี่ย"]
                      : [analyticsMoney(Number(value)), "รายได้เฉลี่ยต่อวัน"]
                  }
                />
                <Bar
                  dataKey={dowMetric === "occupancy" ? "avgOccupancy" : "avgRevenue"}
                  name={dowMetric === "occupancy" ? "Occupancy เฉลี่ย" : "รายได้เฉลี่ยต่อวัน"}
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
              การปิดห้อง (Room Blocks)
              <AnalyticsInfo description="จำนวน bednights ที่ถูกปิดห้องชั่วคราว (ซ่อมบำรุง ใช้ภายใน ฯลฯ) ในช่วงเวลาที่เลือก โดย Room Block ไม่ถูกนับเป็นยอดขาย" />
            </h2>
            <span className="analytics__periodLabel">
              {data.roomBlocksSummary.totalBlockedBedNights.toLocaleString("en-US")} bednights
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
                        <strong>{item.bedNights.toLocaleString("en-US")} bednights</strong>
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
