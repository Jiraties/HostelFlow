import { Link } from "react-router";
import type { AnalyticsUpcomingMonth } from "../types/analytics";
import { analyticsFullDateLabel, analyticsMonthLabel } from "../helpers/analyticsFormatting";
import { AnalyticsInfo } from "./AnalyticsKpiCard";

const AnalyticsForwardOutlook = ({
  upcomingMonths,
  today,
  headingId = "analytics-upcoming-occupancy",
}: {
  upcomingMonths: AnalyticsUpcomingMonth[];
  today: string;
  headingId?: string;
}) => (
  <section className="analytics__detailPanel" aria-labelledby={headingId}>
    <div className="analytics__detailHeader">
      <div>
        <h2 className="analytics__title" id={headingId}>
          Upcoming Occupancy — Based on Existing Reservations
          <AnalyticsInfo description="อัตราเข้าพักล่วงหน้าคำนวณจากการจองที่มีอยู่จริงในระบบ ณ วันนี้ (Asia/Bangkok) โดยแยกอิสระจากตัวกรองช่วงเวลาย้อนหลัง ไม่ใช่การพยากรณ์ (Forecast)" />
        </h2>
        <p className="analytics__basisNote">
          Anchored to {analyticsFullDateLabel(today)} (Asia/Bangkok) · อิสระจากตัวกรองช่วงเวลาย้อนหลัง
        </p>
      </div>
    </div>

    <div className="analytics__outlookGrid analytics__outlookGrid--three">
      {upcomingMonths.map((item) => {
        const showRemainingSplit =
          item.isCurrentMonth && item.remainingStartDate > item.startDate;
        return (
          <article className="analytics__outlookCard" key={item.month}>
            <div className="analytics__outlookTop">
              <div>
                <h3>{analyticsMonthLabel(item.month)}</h3>
                <p className="analytics__outlookSub">
                  {item.isCurrentMonth ? "Current month (On-the-books)" : "Upcoming month"}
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

            <div className="analytics__outlookValue">
              <strong>
                {(showRemainingSplit ? item.remainingOccupancy : item.bookedOccupancy).toFixed(1)}%
              </strong>
              <span className="analytics__outlookPrimaryLabel">
                {showRemainingSplit ? "Remaining month" : "Booked occupancy"}
              </span>
            </div>

            {showRemainingSplit && (
              <p className="analytics__outlookSplitNote">
                Full-month booked: <strong>{item.bookedOccupancy.toFixed(1)}%</strong>
              </p>
            )}

            <dl className="analytics__outlookMeta">
              <div>
                <dt>Reserved</dt>
                <dd>{item.reservedBedNights.toLocaleString("en-US")} bed-nights</dd>
              </div>
              <div>
                <dt>Remaining avail.</dt>
                <dd>{item.remainingAvailableBedNights.toLocaleString("en-US")} bed-nights</dd>
              </div>
            </dl>

            <div className="analytics__miniBars" aria-hidden="true">
              {item.bars.map((height, index) => (
                <span
                  key={index}
                  style={{ height: `${Math.max(4, height)}%` }}
                  title={`${height.toFixed(1)}%`}
                />
              ))}
            </div>
          </article>
        );
      })}
    </div>
  </section>
);

export default AnalyticsForwardOutlook;
