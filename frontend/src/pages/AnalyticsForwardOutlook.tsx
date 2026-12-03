import { Link } from "react-router";
import type { AnalyticsUpcomingMonth } from "../types/analytics";
import { analyticsFullDateLabel, analyticsMonthLabel, analyticsWholeMoney } from "../helpers/analyticsFormatting";
import { AnalyticsInfo } from "./AnalyticsKpiCard";

const AnalyticsForwardOutlook = ({
  upcomingMonths,
  today,
  remainingRevenue,
  headingId = "analytics-upcoming-occupancy",
}: {
  upcomingMonths: AnalyticsUpcomingMonth[];
  today: string;
  remainingRevenue?: number;
  headingId?: string;
}) => (
  <section className="analytics__detailPanel" aria-labelledby={headingId}>
    <div className="analytics__detailHeader">
      <div>
        <h2 className="analytics__title" id={headingId}>
          Occupancy ล่วงหน้า — จากการจองที่มีอยู่จริง
          <AnalyticsInfo
            guideId="upcoming_occupancy"
            description="อัตราเข้าพักล่วงหน้าคำนวณจากการจองที่มีอยู่จริงในระบบ ณ วันนี้ (Asia/Bangkok) โดยแยกอิสระจากตัวกรองช่วงเวลาย้อนหลัง ไม่ใช่การพยากรณ์ (Forecast)"
          />
        </h2>
        <p className="analytics__basisNote">
          อ้างอิง ณ วันที่ {analyticsFullDateLabel(today)} (Asia/Bangkok) · อิสระจากตัวกรองช่วงเวลาย้อนหลัง
        </p>
      </div>
    </div>

    <div className="analytics__outlookGrid analytics__outlookGrid--three">
      {upcomingMonths.map((item) => {
        const showRemainingSplit =
          item.isCurrentMonth && item.remainingStartDate > item.startDate;
        const primaryValue = showRemainingSplit
          ? item.remainingOccupancy
          : item.bookedOccupancy;

        return (
          <article className="analytics__outlookCard analytics__outlookCard--clean" key={item.month}>
            <div className="analytics__outlookTop">
              <div className="analytics__outlookHeading">
                <h3>{analyticsMonthLabel(item.month)}</h3>
                <p className="analytics__outlookSub">
                  {item.isCurrentMonth ? "เดือนปัจจุบัน" : "เดือนถัดไป"}
                </p>
              </div>
              <Link
                className="analytics__calendarLink"
                to={`/calendar?date=${item.calendarDate}`}
                aria-label={`เปิดปฏิทินห้องพัก ${analyticsMonthLabel(item.month)}`}
              >
                ปฏิทิน <i className="bx bx-calendar" aria-hidden="true" />
              </Link>
            </div>

            <div className="analytics__outlookHero">
              <div>
                <strong className="analytics__outlookPercent">{primaryValue.toFixed(1)}%</strong>
                <span className="analytics__outlookPrimaryLabel">
                  {showRemainingSplit ? "ช่วงที่เหลือของเดือน" : "Occupancy ตามการจอง"}
                </span>
                {showRemainingSplit && (
                  <p className="analytics__outlookSplitNote">
                    ทั้งเดือน: <strong>{item.bookedOccupancy.toFixed(1)}%</strong>
                  </p>
                )}
              </div>
              <div className="analytics__miniBars analytics__miniBars--inline" aria-hidden="true">
                {item.bars.map((height, index) => (
                  <span
                    key={index}
                    style={{ height: `${Math.max(8, height)}%` }}
                    title={`${height.toFixed(1)}%`}
                  />
                ))}
              </div>
            </div>

            <dl className="analytics__outlookMeta analytics__outlookMeta--clean">
              <div>
                <dt>จองแล้ว</dt>
                <dd>{item.reservedBedNights.toLocaleString("en-US")} bednights</dd>
              </div>
              <div>
                <dt>ยังว่าง</dt>
                <dd>{item.remainingAvailableBedNights.toLocaleString("en-US")} bednights</dd>
              </div>
              {item.isCurrentMonth && remainingRevenue !== undefined && (
                <div>
                  <dt>รายได้ตามการจอง</dt>
                  <dd>{analyticsWholeMoney(remainingRevenue)}</dd>
                </div>
              )}
            </dl>
          </article>
        );
      })}
    </div>
  </section>
);

export default AnalyticsForwardOutlook;
