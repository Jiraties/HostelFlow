import type { CSSProperties } from "react";
import { Bouncy, Squircle, Zoomies } from "ldrs/react";
import "ldrs/react/Squircle.css";
import "ldrs/react/Bouncy.css";
import "ldrs/react/Zoomies.css";
import { useDelayedLoading } from "../../hooks/useDelayedLoading";
import Logo from "../Logo";
import "./LoadingPrimitives.css";

export type LoaderTone = "brand" | "inverse" | "muted";

const TONE_COLOR: Record<LoaderTone, string> = {
  brand: "var(--primary-color)",
  inverse: "#ffffff",
  muted: "#727982",
};

export type SquircleSizePreset = "sm" | "button" | "md" | "lg";

const SQUIRCLE_CONFIG: Record<SquircleSizePreset, { size: number; stroke: number }> = {
  sm: { size: 16, stroke: 2.5 },
  button: { size: 18, stroke: 2.6 },
  md: { size: 24, stroke: 3.2 },
  lg: { size: 36, stroke: 4.2 },
};

export const SquircleLoader = ({
  size = "md",
  tone = "brand",
  label,
  showLabel = false,
  layout = "inline",
  delayMs = 0,
  className = "",
}: {
  size?: SquircleSizePreset | number;
  tone?: LoaderTone;
  label?: string;
  showLabel?: boolean;
  layout?: "inline" | "centered";
  delayMs?: number;
  className?: string;
}) => {
  const visible = useDelayedLoading(true, delayMs, 0);
  if (!visible) return null;

  const resolved =
    typeof size === "number"
      ? { size, stroke: Math.max(2.2, Math.min(4.8, Number((size * 0.13).toFixed(1)))) }
      : SQUIRCLE_CONFIG[size];

  return (
    <span
      className={`hf-loader hf-loader--${layout} hf-loader--${tone} ${className}`.trim()}
      role="status"
      aria-live="polite"
    >
      <span aria-hidden="true">
        <Squircle
          size={resolved.size}
          stroke={resolved.stroke}
          strokeLength={0.18}
          bgOpacity={tone === "inverse" ? 0.25 : 0.14}
          speed={0.9}
          color={TONE_COLOR[tone]}
        />
      </span>
      {label ? (
        showLabel ? (
          <span className="hf-loader__label">{label}</span>
        ) : (
          <span className="hf-srOnly">{label}</span>
        )
      ) : null}
    </span>
  );
};

export type BouncySizePreset = "sm" | "md" | "lg";

const BOUNCY_SIZE: Record<BouncySizePreset, number> = {
  sm: 24,
  md: 30,
  lg: 36,
};

export const BouncyLoader = ({
  size = "md",
  tone = "brand",
  message,
  variant = "inline",
  className = "",
}: {
  size?: BouncySizePreset | number;
  tone?: LoaderTone;
  message: string;
  variant?: "inline" | "panel";
  className?: string;
}) => {
  const resolvedSize = typeof size === "number" ? size : BOUNCY_SIZE[size];

  return (
    <span
      className={`hf-processing hf-processing--${variant} hf-processing--${tone} ${className}`.trim()}
      role="status"
      aria-live="polite"
    >
      <span aria-hidden="true">
        <Bouncy size={resolvedSize} speed={1.75} color={TONE_COLOR[tone]} />
      </span>
      <span className="hf-processing__message">{message}</span>
    </span>
  );
};

export type ZoomiesWidthPreset = "sm" | "md" | "lg";

const ZOOMIES_WIDTH: Record<ZoomiesWidthPreset, number> = {
  sm: 64,
  md: 80,
  lg: 96,
};

export const ZoomiesLoader = ({
  active = true,
  width = "md",
  tone = "brand",
  label,
  delayMs = 140,
  minVisibleMs = 250,
  className = "",
}: {
  active?: boolean;
  width?: ZoomiesWidthPreset | number;
  tone?: LoaderTone;
  label?: string;
  delayMs?: number;
  minVisibleMs?: number;
  className?: string;
}) => {
  const visible = useDelayedLoading(active, delayMs, minVisibleMs);
  if (!visible) return null;

  const resolvedWidth = typeof width === "number" ? width : ZOOMIES_WIDTH[width];

  return (
    <span
      className={`hf-refreshBar ${className}`.trim()}
      role="status"
      aria-live="polite"
    >
      <span className="hf-refreshBar__track" aria-hidden="true">
        <Zoomies
          size={resolvedWidth}
          stroke={3}
          bgOpacity={0.14}
          speed={1.4}
          color={TONE_COLOR[tone]}
        />
      </span>
      {label ? (
        <span className="hf-refreshBar__label">{label}</span>
      ) : (
        <span className="hf-srOnly">กำลังอัปเดตข้อมูล</span>
      )}
    </span>
  );
};

export const SkeletonBox = ({
  width,
  height,
  radius,
  circle = false,
  className = "",
  style,
}: {
  width?: number | string;
  height?: number | string;
  radius?: number | string;
  circle?: boolean;
  className?: string;
  style?: CSSProperties;
}) => (
  <span
    aria-hidden="true"
    className={`hf-skeleton ${circle ? "hf-skeleton--circle" : ""} ${className}`.trim()}
    style={{
      width,
      height,
      borderRadius: circle ? "50%" : radius,
      ...style,
    }}
  />
);

export const AppBootLoader = () => {
  const visible = useDelayedLoading(true, 150, 0);
  if (!visible) {
    return <div className="hf-bootScreen" aria-busy="true" />;
  }

  return (
    <div className="hf-bootScreen" role="status" aria-live="polite" aria-busy="true">
      <div className="hf-bootScreen__logo">
        <Logo isAbsolute={false} />
      </div>
      <SquircleLoader size="lg" label="กำลังเตรียมข้อมูลระบบ..." />
    </div>
  );
};
