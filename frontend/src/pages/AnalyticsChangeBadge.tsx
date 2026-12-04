const AnalyticsChangeBadge = ({
  value,
  unit = "%",
  lowerIsBetter = false,
  emptyLabel = "ไม่มีข้อมูลก่อนหน้า",
}: {
  value: number | null;
  unit?: "%" | "pts";
  lowerIsBetter?: boolean;
  emptyLabel?: string;
}) => {
  if (value === null || !Number.isFinite(value)) {
    return <span className="analytics__change analytics__change--neutral">{emptyLabel}</span>;
  }
  if (value === 0) {
    return (
      <span className="analytics__change analytics__change--neutral">
        0{unit === "pts" ? " pts" : "%"}
      </span>
    );
  }
  const positive = value > 0;
  const favorable = lowerIsBetter ? !positive : positive;
  const formatted = `${Math.abs(value).toFixed(1)}${unit === "pts" ? " pts" : "%"}`;
  return (
    <span className={`analytics__change analytics__change--${favorable ? "up" : "down"}`}>
      <i
        className={`bx ${positive ? "bx-arrow-up" : "bx-arrow-down"}`}
        aria-hidden="true"
      />
      <span>{formatted}</span>
    </span>
  );
};

export default AnalyticsChangeBadge;
