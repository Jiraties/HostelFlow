import { useState } from "react";
import {
  CALENDAR_DENSITY_LEVELS,
  type CalendarColorMode,
  type CalendarDensity,
} from "../../types/userSettings";
import "./CalendarAppearanceControls.css";

export const calendarDensityLabels: Record<CalendarDensity, string> = {
  compact: "กระชับ",
  comfortable: "ปกติ",
  spacious: "กว้าง",
};

type CalendarAppearanceControlsProps = {
  bookingPeek?: boolean;
  showNoteIndicator?: boolean;
  highlightMoved?: boolean;
  colorMode: CalendarColorMode;
  density: CalendarDensity;
  variant?: "settings" | "popover";
  onBookingPeekChange?: (enabled: boolean) => void;
  onShowNoteIndicatorChange?: (enabled: boolean) => void;
  onHighlightMovedChange?: (enabled: boolean) => void;
  onColorModeChange: (mode: CalendarColorMode) => void;
  onDensityChange: (density: CalendarDensity) => void;
};

const CalendarAppearanceControls = ({
  bookingPeek = true,
  showNoteIndicator = true,
  highlightMoved = true,
  colorMode,
  density,
  variant = "settings",
  onBookingPeekChange,
  onShowNoteIndicatorChange,
  onHighlightMovedChange,
  onColorModeChange,
  onDensityChange,
}: CalendarAppearanceControlsProps) => {
  const [initSwitches, setInitSwitches] = useState<Record<string, boolean>>({});
  const markInit = (key: string) =>
    setInitSwitches((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  const densityIndex = Math.max(
    0,
    CALENDAR_DENSITY_LEVELS.indexOf(density),
  );
  const maxIndex = CALENDAR_DENSITY_LEVELS.length - 1;
  const fillPercent = `${(densityIndex / maxIndex) * 100}%`;

  return (
    <div className={`calendarAppearance calendarAppearance--${variant}`}>
      {variant === "settings" && (
        <>
          <div className="calendarAppearance__row">
            <div className="calendarAppearance__copy">
              <span className="calendarAppearance__label">Booking Peek</span>
              <span className="calendarAppearance__hint">
                แสดงรายละเอียดการจองเมื่อชี้บนปฏิทิน
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={bookingPeek}
              aria-label="เปิดหรือปิด Booking Peek"
              data-on={bookingPeek ? "true" : "false"}
              className={`t-toggle calendarAppearance__switch${
                initSwitches.peek ? " is-init" : ""
              }`}
              onClick={() => {
                markInit("peek");
                onBookingPeekChange?.(!bookingPeek);
              }}
            >
              <span className="t-toggle-thumb calendarAppearance__switchThumb" />
            </button>
          </div>

          <div className="calendarAppearance__row">
            <div className="calendarAppearance__copy">
              <span className="calendarAppearance__label">สัญลักษณ์โน้ต</span>
              <span className="calendarAppearance__hint">
                แสดงมุมสีเหลืองบนการจองที่มีโน้ต
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={showNoteIndicator}
              aria-label="เปิดหรือปิดสัญลักษณ์โน้ตบนปฏิทิน"
              data-on={showNoteIndicator ? "true" : "false"}
              className={`t-toggle calendarAppearance__switch${
                initSwitches.note ? " is-init" : ""
              }`}
              onClick={() => {
                markInit("note");
                onShowNoteIndicatorChange?.(!showNoteIndicator);
              }}
            >
              <span className="t-toggle-thumb calendarAppearance__switchThumb" />
            </button>
          </div>

          <div className="calendarAppearance__row">
            <div className="calendarAppearance__copy">
              <span className="calendarAppearance__label">เน้นการจองที่เพิ่งย้าย</span>
              <span className="calendarAppearance__hint">
                แสดงเส้นประบนการจองที่เพิ่งย้าย
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={highlightMoved}
              aria-label="เปิดหรือปิดการเน้นการจองที่เพิ่งย้ายบนตาราง"
              data-on={highlightMoved ? "true" : "false"}
              className={`t-toggle calendarAppearance__switch${
                initSwitches.moved ? " is-init" : ""
              }`}
              onClick={() => {
                markInit("moved");
                onHighlightMovedChange?.(!highlightMoved);
              }}
            >
              <span className="t-toggle-thumb calendarAppearance__switchThumb" />
            </button>
          </div>
        </>
      )}

      <div className="calendarAppearance__row calendarAppearance__row--color">
        <div className="calendarAppearance__copy">
          <span className="calendarAppearance__label">สีในปฏิทิน</span>
        </div>
        <div
          className="calendarAppearance__segment"
          role="group"
          aria-label="สีในปฏิทิน"
        >
          <button
            type="button"
            aria-pressed={colorMode === "source"}
            className={`calendarAppearance__segmentBtn${
              colorMode === "source" ? " is-active" : ""
            }`}
            onClick={() => {
              if (colorMode !== "source") onColorModeChange("source");
            }}
          >
            Platform
          </button>
          <button
            type="button"
            aria-pressed={colorMode === "status"}
            className={`calendarAppearance__segmentBtn${
              colorMode === "status" ? " is-active" : ""
            }`}
            onClick={() => {
              if (colorMode !== "status") onColorModeChange("status");
            }}
          >
            Status
          </button>
        </div>
      </div>

      <div className="calendarAppearance__row calendarAppearance__row--slider">
        <div className="calendarAppearance__sliderHead">
          <label
            className="calendarAppearance__label"
            htmlFor={`calendar-size-slider-${variant}`}
          >
            ขนาดปฏิทิน
          </label>
          <span className="calendarAppearance__sizeValue">
            {calendarDensityLabels[density]}
          </span>
        </div>
        <div className="calendarAppearance__sliderWrap">
          <span className="calendarAppearance__sliderEnd" aria-hidden="true">
            กระชับ
          </span>
          <div
            className="calendarAppearance__sliderTrackBox"
            style={{ "--slider-fill": fillPercent } as React.CSSProperties}
          >
            <div className="calendarAppearance__sliderTicks" aria-hidden="true">
              {CALENDAR_DENSITY_LEVELS.map((level, idx) => (
                <span
                  key={level}
                  className={`calendarAppearance__sliderTick${
                    idx <= densityIndex ? " is-filled" : ""
                  }`}
                />
              ))}
            </div>
            <input
              id={`calendar-size-slider-${variant}`}
              className="calendarAppearance__slider"
              type="range"
              min={0}
              max={maxIndex}
              step={1}
              value={densityIndex}
              aria-label="ขนาดปฏิทิน"
              aria-valuetext={`${calendarDensityLabels[density]} (${densityIndex + 1} จาก ${CALENDAR_DENSITY_LEVELS.length})`}
              onChange={(event) => {
                const nextLevel =
                  CALENDAR_DENSITY_LEVELS[Number(event.target.value)];
                if (nextLevel && nextLevel !== density) {
                  onDensityChange(nextLevel);
                }
              }}
            />
          </div>
          <span className="calendarAppearance__sliderEnd" aria-hidden="true">
            กว้าง
          </span>
        </div>
      </div>
    </div>
  );
};

export default CalendarAppearanceControls;
