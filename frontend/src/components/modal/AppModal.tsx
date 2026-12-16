import { useContext, type ComponentPropsWithoutRef, type FormEventHandler, type MouseEventHandler, type ReactNode } from "react";
import { Link } from "react-router";
import ModalRoot from "../MotionModal";
import { ModalDismissContext, ModalTitleIdContext } from "../ModalPortalContext";
import ModalCloseButton from "../ModalCloseButton";
import { PreferredDateInput } from "../PreferredDateInput";
import "./AppModal.css";

export { ModalRoot };

type ModalSize = "compact" | "standard" | "wide";
type ModalSpacing = "tight" | "normal" | "relaxed";

type ModalSurfaceProps = {
  as?: "div" | "form" | "section";
  size?: ModalSize;
  spacing?: ModalSpacing;
  layout?: "stack" | "block";
  onClose?: () => void;
  onSubmit?: FormEventHandler<HTMLFormElement>;
  className?: string;
  children: ReactNode;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-label"?: string;
  "data-disable-input-autofocus"?: boolean | "true";
};

export function ModalSurface({
  as = "div",
  size = "standard",
  spacing = "normal",
  layout = "stack",
  onClose,
  onSubmit,
  className = "",
  children,
  ...surfaceProps
}: ModalSurfaceProps) {
  const dismiss = useContext(ModalDismissContext);
  const classes = [
    "appModal",
    `appModal--${size}`,
    `appModal--spacing-${spacing}`,
    layout === "block" ? "appModal--block" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  const content = (
    <>
      {onClose && <ModalCloseButton onClick={dismiss ?? onClose} />}
      {children}
    </>
  );

  if (as === "form") {
    return (
      <form className={classes} onSubmit={onSubmit} {...surfaceProps}>
        {content}
      </form>
    );
  }

  if (as === "section") {
    return (
      <section className={classes} {...surfaceProps}>
        {content}
      </section>
    );
  }

  return (
    <div className={classes} {...surfaceProps}>
      {content}
    </div>
  );
}

type AppModalProps = {
  open: boolean;
  onClose: () => void;
  size?: ModalSize;
  spacing?: ModalSpacing;
  as?: "div" | "form" | "section";
  onSubmit?: FormEventHandler<HTMLFormElement>;
  className?: string;
  onClick?: MouseEventHandler<HTMLDivElement>;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-label"?: string;
  "data-disable-input-autofocus"?: boolean | "true";
  children: ReactNode;
};

export function AppModal({
  open,
  onClose,
  size = "standard",
  spacing = "normal",
  as = "div",
  onSubmit,
  className = "",
  onClick,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  "aria-label": ariaLabel,
  "data-disable-input-autofocus": disableAutofocus,
  children,
}: AppModalProps) {
  return (
    <ModalRoot
      open={open}
      onClose={onClose}
      onClick={onClick}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      aria-label={ariaLabel}
    >
      <ModalSurface
        as={as}
        size={size}
        spacing={spacing}
        onClose={onClose}
        onSubmit={onSubmit}
        className={className}
        data-disable-input-autofocus={disableAutofocus}
      >
        {children}
      </ModalSurface>
    </ModalRoot>
  );
}

export function ModalHeading({
  className = "",
  id,
  ...props
}: ComponentPropsWithoutRef<"h1">) {
  const titleId = useContext(ModalTitleIdContext);
  return (
    <h1
      {...props}
      id={id ?? titleId}
      className={`appModal__title ${className}`.trim()}
    />
  );
}

export function ModalHeader({
  title,
  titleId,
  info,
}: {
  title: ReactNode;
  titleId?: string;
  info?: ReactNode;
}) {
  return (
    <header className="appModal__header">
      <ModalHeading id={titleId}>{title}</ModalHeading>
      {info}
    </header>
  );
}

type ModalBodyProps = {
  className?: string;
  busy?: boolean;
  children: ReactNode;
};

export function ModalBody({
  className = "",
  busy,
  children,
}: ModalBodyProps) {
  return (
    <div
      className={`appModal__body ${className}`.trim()}
      aria-busy={busy || undefined}
    >
      {children}
    </div>
  );
}

type ModalFooterProps = {
  feedback?: ReactNode;
  className?: string;
  children: ReactNode;
};

export function ModalFooter({
  feedback,
  className = "",
  children,
}: ModalFooterProps) {
  return (
    <footer className={`appModal__footer ${className}`.trim()}>
      {feedback !== undefined && (
        <div className="appModal__footerFeedback" aria-live="polite">
          {feedback}
        </div>
      )}
      {children}
    </footer>
  );
}

type ModalFormGridProps = {
  relaxed?: boolean;
  className?: string;
  children: ReactNode;
};

export function ModalFormGrid({
  relaxed = false,
  className = "",
  children,
}: ModalFormGridProps) {
  return (
    <div
      className={`appModal__grid${relaxed ? " appModal__grid--relaxed" : ""} ${className}`.trim()}
    >
      {children}
    </div>
  );
}

type ModalDateRangeFieldProps = {
  startId: string;
  endId: string;
  startLabel?: string;
  endLabel?: string;
  startDate: string;
  endDate: string;
  onStartChange: (value: string) => void;
  onEndChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
};

export function ModalDateRangeField({
  startId,
  endId,
  startLabel = "จากวันที่",
  endLabel = "ถึงวันที่",
  startDate,
  endDate,
  onStartChange,
  onEndChange,
  disabled = false,
  className = "",
}: ModalDateRangeFieldProps) {
  return (
    <div className={`appModal__dateRange ${className}`.trim()}>
      <div className="appModal__dateLabels">
        <label htmlFor={startId}>{startLabel}</label>
        <label htmlFor={endId}>{endLabel}</label>
      </div>
      <div className="appModal__dateInputs">
        <PreferredDateInput
          id={startId}
          aria-label={startLabel}
          value={startDate}
          max={endDate || undefined}
          allowClear={false}
          disabled={disabled}
          className="boxInput appModal__dateInput"
          onChange={onStartChange}
        />
        <PreferredDateInput
          id={endId}
          aria-label={endLabel}
          value={endDate}
          min={startDate || undefined}
          allowClear={false}
          disabled={disabled}
          className="boxInput appModal__dateInput"
          onChange={onEndChange}
        />
      </div>
    </div>
  );
}

type ModalSummaryTone = "brand" | "warning" | "danger" | "success";

type ModalSummaryCardProps = {
  eyebrow?: ReactNode;
  value: ReactNode;
  subtext?: ReactNode;
  icon: string;
  tone?: ModalSummaryTone;
  className?: string;
};

export function ModalSummaryCard({
  eyebrow,
  value,
  subtext,
  icon,
  tone = "brand",
  className = "",
}: ModalSummaryCardProps) {
  return (
    <div className={`appModal__summaryCard ${className}`.trim()}>
      <div className="appModal__summaryCopy">
        {eyebrow && <span className="appModal__summaryEyebrow">{eyebrow}</span>}
        <strong className="appModal__summaryValue">{value}</strong>
        {subtext && (
          <small className="appModal__summarySubtext">{subtext}</small>
        )}
      </div>
      <span
        className={`appModal__summaryIcon appModal__summaryIcon--${tone}`}
        aria-hidden="true"
      >
        <i className={`bx ${icon}`} />
      </span>
    </div>
  );
}

type ModalListProps = {
  className?: string;
  children: ReactNode;
};

export function ModalList({
  className = "",
  children,
}: ModalListProps) {
  return (
    <ul className={`appModal__list ${className}`.trim()}>
      {children}
    </ul>
  );
}

type ModalListItemProps = {
  primary: ReactNode;
  secondary?: ReactNode;
  trailing?: ReactNode;
  to?: string;
  onClick?: () => void;
  showChevron?: boolean;
  "aria-label"?: string;
  className?: string;
};

export function ModalListItem({
  primary,
  secondary,
  trailing,
  to,
  onClick,
  showChevron = Boolean(to || onClick),
  "aria-label": ariaLabel,
  className = "",
}: ModalListItemProps) {
  const inner = (
    <>
      <span className="appModal__listDetails">
        <span className="appModal__listPrimary">{primary}</span>
        {secondary && (
          <small className="appModal__listSecondary">{secondary}</small>
        )}
      </span>
      {(trailing || showChevron) && (
        <span className="appModal__listTrailing">
          {trailing}
          {showChevron && (
            <i
              className="bx bx-chevron-right appModal__listChevron"
              aria-hidden="true"
            />
          )}
        </span>
      )}
    </>
  );

  const interactive = Boolean(to || onClick);
  const itemClass =
    `appModal__listItem${interactive ? " appModal__listItem--interactive" : ""} ${className}`.trim();

  return (
    <li className="appModal__listRow">
      {to ? (
        <Link className={itemClass} to={to} aria-label={ariaLabel}>
          {inner}
        </Link>
      ) : onClick ? (
        <button
          type="button"
          className={itemClass}
          onClick={onClick}
          aria-label={ariaLabel}
        >
          {inner}
        </button>
      ) : (
        <div className={itemClass}>{inner}</div>
      )}
    </li>
  );
}

type ModalNoticeProps = {
  tone?: "info" | "warning" | "danger";
  icon?: string;
  role?: "alert" | "status";
  className?: string;
  children: ReactNode;
};

const DEFAULT_NOTICE_ICONS: Record<"info" | "warning" | "danger", string> = {
  info: "bx-info-circle",
  warning: "bx-message-bubble-exclamation",
  danger: "bx-message-bubble-exclamation",
};

export function ModalNotice({
  tone = "info",
  icon,
  role,
  className = "",
  children,
}: ModalNoticeProps) {
  return (
    <div
      className={`appModal__notice appModal__notice--${tone} ${className}`.trim()}
      role={role}
    >
      <i className={`bx ${icon ?? DEFAULT_NOTICE_ICONS[tone]}`} aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}
