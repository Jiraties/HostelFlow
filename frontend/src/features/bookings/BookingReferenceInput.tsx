import { useState } from "react";
import { bookingReferenceError } from "../../helpers/bookingReference";
import { bookingReferenceWarning } from "../../helpers/bookingReferenceFormats";
import type { PlatformId } from "../../types/bookingTypes";
import "./BookingReferenceInput.css";

type Props = {
  id: string;
  platform: PlatformId | "";
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  showRequired: boolean;
};

export function BookingReferenceInput({ id, platform, value, onChange, disabled, showRequired }: Props) {
  const [review, setReview] = useState(false);
  const error = value || showRequired ? bookingReferenceError(value) : undefined;
  const warning = review && !error ? bookingReferenceWarning(platform, value) : undefined;
  return (
    <>
      <input
        id={id}
        className="boxInput"
        type="text"
        inputMode={platform === "WALK" ? "numeric" : undefined}
        aria-invalid={Boolean(error)}
        aria-describedby={error || warning ? `${id}-feedback` : undefined}
        value={value}
        disabled={disabled}
        placeholder={platform === "WALK" ? "เช่น 170720261819" : "เลขการจอง"}
        onChange={(event) => {
          setReview(false);
          onChange(event.target.value);
        }}
        onBlur={() => setReview(true)}
        onPaste={(event) => {
          // A single-line input would silently join lines, possibly creating a plausible ID.
          const text = event.clipboardData.getData("text/plain").trim();
          const input = event.currentTarget;
          if (input.selectionStart === null || input.selectionEnd === null) return;
          event.preventDefault();
          onChange(
            input.value.slice(0, input.selectionStart) +
              text.replace(/[\r\n]+/g, " ") +
              input.value.slice(input.selectionEnd),
          );
          setReview(true);
        }}
      />
      {(error || warning) && (
        <span id={`${id}-feedback`} role="status" className={error ? "formField__error" : "bookingReferenceWarning"}>
          {error || warning}
        </span>
      )}
    </>
  );
}
