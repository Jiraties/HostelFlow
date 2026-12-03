import "./ActionButton.css";

import type { MouseEvent } from "react";
import { SquircleLoader } from "./loading/LoadingPrimitives";

const ActionButton = ({
  text,
  icon,
  onClick,
  className = "",
  highlight = false,
  disabled = false,
  loading = false,
  loadingLabel,
  tooltip,
  ariaLabel,
  mobileText,
}: {
  text: string;
  icon: string;
  tooltip?: string;
  mobileText?: string;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  className?: string;
  highlight?: boolean;
  disabled?: boolean;
  loading?: boolean;
  loadingLabel?: string;
  ariaLabel?: string;
}) => {
  const isIconOnly = text.trim().length === 0;
  const isDisabled = disabled || loading;

  return (
    <button
      type="button"
      title={tooltip || ""}
      className={
        "home__action " +
        className +
        (isIconOnly ? " home__actionIconOnly" : "") +
        (highlight ? " home__actionHighlight" : "") +
        (disabled && !loading ? " home__actionDisabled" : "") +
        (loading ? " home__actionLoading" : "")
      }
      onClick={onClick}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      aria-label={
        isIconOnly
          ? loading
            ? loadingLabel || ariaLabel || tooltip || "กำลังดำเนินการ"
            : ariaLabel || mobileText || tooltip || "ดำเนินการ"
          : undefined
      }
    >
      {!isIconOnly && <p>{text}</p>}
      {mobileText && (
        <span className="home__actionMobileText">{mobileText}</span>
      )}
      {loading ? (
        <span className="home__actionSpinner">
          <SquircleLoader
            size={isIconOnly ? 18 : 16}
            tone={highlight ? "inverse" : "brand"}
            label={loadingLabel || "กำลังดำเนินการ"}
          />
        </span>
      ) : (
        <i className={`bx ${icon}`} aria-hidden="true" />
      )}
    </button>
  );
};

export default ActionButton;
