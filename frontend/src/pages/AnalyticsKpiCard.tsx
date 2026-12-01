import { useState } from "react";
import AppTooltip from "../components/Tooltip";
import AnalyticsChangeBadge from "./AnalyticsChangeBadge";
import AnalyticsFormulaModal from "./AnalyticsFormulaModal";
import {
  ANALYTICS_METRIC_GUIDES,
  type AnalyticsMetricGuideId,
} from "./analyticsMetricGuides";

export const AnalyticsInfo = ({
  description,
  guideId,
}: {
  description: string;
  guideId?: AnalyticsMetricGuideId;
}) => {
  const [open, setOpen] = useState(false);

  if (guideId) {
    const guide = ANALYTICS_METRIC_GUIDES[guideId];
    return (
      <>
        <button
          type="button"
          className="analytics__info analytics__info--modal"
          aria-label={`ดูวิธีคำนวณ ${guide.title}`}
          title="ดูวิธีคำนวณ"
          onClick={(e) => {
            e.stopPropagation();
            setOpen(true);
          }}
        >
          <i className="bx bx-info-circle" aria-hidden="true" />
        </button>
        <AnalyticsFormulaModal
          open={open}
          guide={guide}
          onClose={() => setOpen(false)}
        />
      </>
    );
  }

  return (
    <AppTooltip
      className="analytics__info"
      content={<span className="analytics__tooltipText">{description}</span>}
      ariaLabel={description}
      stopClickPropagation
    >
      <i className="bx bx-info-circle" aria-hidden="true" />
    </AppTooltip>
  );
};

export type AnalyticsKpiCardProps = {
  label: string;
  value: string;
  helper: string;
  guideId?: AnalyticsMetricGuideId;
  subtext?: string;
  change?: number | null;
  unit?: "%" | "pts";
  lowerIsBetter?: boolean;
  previousValue?: string | null;
  showComparison?: boolean;
  comparisonHasData?: boolean;
  compactValue?: boolean;
  onClick?: () => void;
  clickAriaLabel?: string;
};

const AnalyticsKpiCard = ({
  label,
  value,
  helper,
  guideId,
  subtext,
  change = null,
  unit = "%",
  lowerIsBetter = false,
  previousValue = null,
  showComparison = false,
  comparisonHasData = true,
  compactValue = false,
  onClick,
  clickAriaLabel,
}: AnalyticsKpiCardProps) => (
  <div
    className={`analytics__statCard${onClick ? " analytics__statCard--interactive" : ""}`}
  >
    {onClick && (
      <button
        className="analytics__cardTrigger"
        type="button"
        onClick={onClick}
        aria-label={clickAriaLabel || `ดูรายละเอียด ${label}`}
      >
        <i className="bx bx-chevron-right" aria-hidden="true" />
      </button>
    )}
    <div className="analytics__statHeader">
      <p className="analytics__statLabel">{label}</p>
      <AnalyticsInfo description={helper} guideId={guideId} />
    </div>
    <strong
      className={`analytics__statValue${compactValue ? " analytics__statValue--compact" : ""}`}
    >
      {value}
    </strong>
    {subtext && <span className="analytics__statSubtext">{subtext}</span>}
    {showComparison && (
      <div className="analytics__comparison">
        {comparisonHasData ? (
          <>
            <AnalyticsChangeBadge
              value={change}
              unit={unit}
              lowerIsBetter={lowerIsBetter}
              emptyLabel="ไม่มีฐานเทียบ"
            />
            {previousValue !== null && (
              <span className="analytics__change--versus">ก่อนหน้า {previousValue}</span>
            )}
          </>
        ) : (
          <span className="analytics__change--versus">ไม่มีข้อมูลช่วงก่อนหน้า</span>
        )}
      </div>
    )}
  </div>
);

export default AnalyticsKpiCard;
