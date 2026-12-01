import AppTooltip from "../components/Tooltip";
import AnalyticsChangeBadge from "./AnalyticsChangeBadge";

export const AnalyticsInfo = ({ description }: { description: string }) => (
  <AppTooltip
    className="analytics__info"
    content={<span className="analytics__tooltipText">{description}</span>}
    ariaLabel={description}
    stopClickPropagation
  >
    <i className="bx bx-info-circle" aria-hidden="true" />
  </AppTooltip>
);

export type AnalyticsKpiCardProps = {
  label: string;
  value: string;
  helper: string;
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
      <AnalyticsInfo description={helper} />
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
