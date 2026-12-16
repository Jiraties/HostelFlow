import axios from "axios";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import toast from "react-hot-toast";
import ActionButton from "../../components/ActionButton";
import { PreferredDateInput } from "../../components/PreferredDateInput";
import { ModalRoot, ModalSurface, ModalBody, ModalFooter, ModalHeader, ModalNotice } from "../../components/modal/AppModal";
import { SquircleLoader } from "../../components/loading/LoadingPrimitives";
import { API_URL } from "../../config/api";
import { useAuth } from "../../context/AuthContext";
import { getApiErrorMessage } from "../../helpers/apiErrorMessage";
import { bookingDetailsPath } from "../../helpers/bookingPaths";
import { applyRoomMove, groupDestination, readMoveStays, type MoveRoom, type RoomMove } from "../../helpers/calendarRoomMove";
import { bangkokStayDate } from "../../helpers/checkoutNights";
import { formatDisplayDate } from "../../helpers/displayDate";
import { formatCompactRoomNames } from "../../helpers/roomStayHelpers";
import type { booking } from "../../types/bookingTypes";
import { fetchOccupiedRooms, saveRoomStays } from "./roomStayApi";

type MovePreviewState = {
  roomIds: string[];
  effective: string;
  conflict: boolean | null;
};

type Props = {
  move: RoomMove;
  rooms: MoveRoom[];
  gridRows: number[];
  displayedMonthEnd?: string;
  previewAnchorKey?: string;
  onClose: () => void;
  onSaved: () => void;
  onPreviewChange?: (preview: MovePreviewState | null) => void;
  refresh: () => Promise<void>;
};

const stale = "ข้อมูลการจองเปลี่ยนไป กรุณาตรวจสอบปฏิทินแล้วลองใหม่";

function computeDialogPosition(
  anchor: DOMRect,
  dialogW: number,
  dialogH: number,
  vw: number,
  vh: number,
): { x: number; y: number } {
  const margin = 16;
  const gap = 14;
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
  const maxX = Math.max(margin, vw - dialogW - margin);
  const maxY = Math.max(margin, vh - dialogH - margin);
  const centeredY = clamp(anchor.top + (anchor.height - dialogH) / 2, margin, maxY);

  if (anchor.right + gap + dialogW <= vw - margin) {
    return { x: Math.max(margin, anchor.right + gap), y: centeredY };
  }
  if (anchor.left - gap - dialogW >= margin) {
    return { x: Math.min(maxX, anchor.left - gap - dialogW), y: centeredY };
  }
  const visLeft = Math.max(margin, anchor.left);
  const visRight = Math.min(vw - margin, anchor.right);
  const centeredX = clamp((visLeft + visRight - dialogW) / 2, margin, maxX);
  const spaceBelow = vh - margin - (anchor.bottom + gap);
  const spaceAbove = anchor.top - gap - margin;
  if (spaceBelow >= dialogH || spaceBelow >= spaceAbove) {
    return { x: centeredX, y: clamp(anchor.bottom + gap, margin, maxY) };
  }
  return { x: centeredX, y: clamp(anchor.top - gap - dialogH, margin, maxY) };
}

export default function CalendarMoveDialog(props: Omit<Props, "move"> & { move: RoomMove | null }) {
  const savingRef = useRef(false);
  const close = () => { if (!savingRef.current) props.onClose(); };

  useLayoutEffect(() => {
    if (!props.move) {
      document
        .querySelector<HTMLElement>(".calendarMoveBackdrop")
        ?.removeAttribute("data-reposition-ready");
    }
  }, [props.move]);

  return (
    <ModalRoot open={!!props.move} onClose={close} className="calendarMoveBackdrop" disableRestoreFocus>
      {props.move ? <MoveForm {...props} move={props.move} savingRef={savingRef} /> : <></>}
    </ModalRoot>
  );
}

function MoveForm({ move, rooms, gridRows, displayedMonthEnd, previewAnchorKey, onClose, onSaved, onPreviewChange, refresh, savingRef }: Props & {
  savingRef: RefObject<boolean>;
}) {
  const { user } = useAuth();
  const date = (value: string) => formatDisplayDate(value, user?.settings.dateFormat);
  const [effective, setEffective] = useState(move.earliest);
  const [scope, setScope] = useState<"one" | "group" | null>(null);
  const [record, setRecord] = useState<booking>();
  const [failure, setFailure] = useState("");
  const [availability, setAvailability] = useState<{ from: string; occupied?: string[] }>();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const close = () => { if (!savingRef.current) onClose(); };

  useEffect(() => {
    const controller = new AbortController();
    axios.get<booking>(API_URL + bookingDetailsPath(move.bookingId), {
      signal: controller.signal, withCredentials: true,
    }).then(({ data }) => {
      if (controller.signal.aborted) return;
      if (!readMoveStays(data, move)) {
        setFailure(stale);
        refresh();
      } else setRecord(data);
    }).catch(() => {
      if (!controller.signal.aborted) setFailure("โหลดข้อมูลการจองไม่สำเร็จ กรุณาลองใหม่");
    });
    return () => controller.abort();
  }, [move, refresh]);

  useEffect(() => {
    if (effective < move.earliest || effective >= move.to) return;
    const controller = new AbortController();
    fetchOccupiedRooms(move.bookingId, effective, move.to, controller.signal)
      .then((occupied) => {
        if (!controller.signal.aborted) setAvailability({ from: effective, occupied });
      })
      .catch(() => {
        if (!controller.signal.aborted) setAvailability({ from: effective });
      });
    return () => controller.abort();
  }, [move, effective]);

  const plan = record && readMoveStays(record, move);
  const ids = plan?.selected.roomIds ?? [];
  const single = ids.map((id) => id === move.source ? move.target : id);
  const group = ids.length > 1 ? groupDestination(rooms, ids, move, gridRows) : null;
  const chosen = scope ?? (plan?.wholeRoom ? null : "one");
  const destination = chosen === "group" && group ? group : single;
  const next = plan && chosen && applyRoomMove(plan.stays, move, effective, destination);
  const checked = availability?.from === effective ? availability : null;
  const conflicts = destination.filter((id) => checked?.occupied?.includes(id));
  const source = rooms.find((r) => r.roomId === move.source);
  const target = rooms.find((r) => r.roomId === move.target);
  const changedType = source?.category !== target?.category || source?.capacity !== target?.capacity;
  const lastNight = new Date(Date.parse(move.to) - 86400000).toISOString().slice(0, 10);
  const canChooseDate = record?.status === "checkedIn" && lastNight > move.earliest;
  const crossesIntoNextMonth = Boolean(displayedMonthEnd && move.to > displayedMonthEnd);
  const tooManyStays = next && plan && next.length > 5 && next.length > plan.stays.length;
  const ready = !tooManyStays && next && checked?.occupied && !conflicts.length && !failure;
  const label = (list: string[]) => formatCompactRoomNames(list);

  const hasPlan = Boolean(plan);
  const groupKey = group ? group.join("\0") : "";
  const previewConflict = checked?.occupied ? conflicts.length > 0 : null;
  useEffect(() => {
    if (!onPreviewChange) return;
    if (!hasPlan) {
      onPreviewChange(null);
      return;
    }
    onPreviewChange({
      roomIds: chosen === "group" && groupKey ? groupKey.split("\0") : [move.target],
      effective,
      conflict: previewConflict,
    });
  }, [onPreviewChange, hasPlan, chosen, groupKey, move.target, effective, previewConflict]);

  useEffect(() => () => onPreviewChange?.(null), [onPreviewChange]);

  useLayoutEffect(() => {
    const applyPosition = () => {
      const container = document.querySelector<HTMLElement>(".calendarMoveBackdrop");
      if (!container) return;
      if (window.innerWidth <= 760) {
        container.removeAttribute("data-anchored");
        container.removeAttribute("data-reposition-ready");
        return;
      }
      const anchor = document.querySelector<HTMLElement>("[data-move-preview]");
      const dialog = container.querySelector<HTMLElement>(".calendarMove");
      if (!anchor || !dialog) return;
      const anchorRect = anchor.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const dialogW = Math.min(dialog.offsetWidth || 416, vw - 32);
      const dialogH = Math.min(dialog.offsetHeight || 300, vh - 32);
      const { x, y } = computeDialogPosition(anchorRect, dialogW, dialogH, vw, vh);
      container.style.setProperty("--move-dialog-x", `${Math.round(x)}px`);
      container.style.setProperty("--move-dialog-y", `${Math.round(y)}px`);
      container.setAttribute("data-anchored", "true");
    };

    applyPosition();
    const frame = requestAnimationFrame(() => {
      applyPosition();
      document
        .querySelector<HTMLElement>(".calendarMoveBackdrop")
        ?.setAttribute("data-reposition-ready", "true");
    });
    const dialog = document.querySelector<HTMLElement>(".calendarMove");
    const observer =
      dialog && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(applyPosition)
        : null;
    if (dialog && observer) observer.observe(dialog);
    window.addEventListener("resize", applyPosition);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", applyPosition);
    };
  }, [move, previewAnchorKey, hasPlan, failure, saveError, conflicts.length]);

  const save = async () => {
    if (!ready || !next || savingRef.current) return;
    if (effective < bangkokStayDate(new Date())) {
      setFailure(stale);
      refresh();
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setSaveError("");
    try {
      await saveRoomStays(move.bookingId, move.revision, next);
      toast.success(`ย้ายไป ${chosen === "group" ? label(destination) : move.target} แล้ว`);
      await refresh();
      savingRef.current = false;
      onSaved();
    } catch (error) {
      const message = getApiErrorMessage(error, "ย้ายห้องไม่สำเร็จ กรุณาลองใหม่");
      if (axios.isAxiosError(error) && (error.response?.status === 409 || !error.response)) {
        setFailure(error.response ? message : "ยังยืนยันผลไม่ได้ กรุณาตรวจสอบปฏิทินก่อนลองใหม่");
        refresh();
      } else setSaveError(message);
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <ModalSurface className="calendarMove" size="compact" spacing="tight" onClose={close} data-disable-input-autofocus>
      <ModalHeader title="ย้ายห้องพัก" />
      <ModalBody busy={!failure && !plan}>
        {failure ? <ModalNotice tone="danger" role="alert">{failure}</ModalNotice> :
          !plan ? <SquircleLoader label="กำลังตรวจสอบการจอง" showLabel layout="centered" /> :
          <>
            <div className="appModal__summaryCard calendarMove__summary">
              <div className="appModal__summaryCopy">
                <span className="appModal__summaryEyebrow">{record?.name}</span>
                <strong className="appModal__summaryValue">
                  {chosen === "group" ? `${label(ids)} → ${label(destination)}` : `${move.source} → ${move.target}`}
                </strong>
              </div>
              <span className="calendarMove__dates">{date(effective)} – {date(move.to)} · {(Date.parse(move.to) - Date.parse(effective)) / 86400000} คืน</span>
            </div>
            {ids.length > 1 && (
              <fieldset className="formChoiceGroup" disabled={saving}>
                <legend>{plan.wholeRoom ? "จองเหมาห้อง · เลือกวิธีย้าย" : "ห้องที่ต้องการย้าย"}</legend>
                <div className="calendarMove__scope">
                  {(["one", "group"] as const).map((option) => {
                    const all = option === "group";
                    if (all && !group) return null;
                    return (
                      <label className="formChoice" key={option}>
                        <input type="radio" name="moveScope" checked={chosen === option}
                          onChange={() => setScope(option)} />
                        <i
                          className={`bx ${all ? "bx-group" : "bx-bed"} calendarMove__scopeIcon`}
                          aria-hidden="true"
                        />
                        <span className="formChoice__copy">
                          <strong>{all ? "ย้ายทั้งกลุ่ม" : `ย้ายเฉพาะ ${move.source}`}</strong>
                          <small>หลังย้าย · {label(all && group ? group : single)}</small>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            )}
            {canChooseDate && (
              <div className="appModal__field">
                <label className="appModal__fieldLabel" htmlFor="calendar-move-date">เริ่มย้ายวันที่</label>
                <PreferredDateInput id="calendar-move-date" className="boxInput"
                  value={effective} min={move.earliest} max={lastNight} allowClear={false}
                  disabled={saving} onChange={(value) => {
                    if (value >= move.earliest && value <= lastNight && value !== effective) {
                      setAvailability(undefined);
                      setEffective(value);
                    }
                  }} />
              </div>
            )}
            {!checked && <SquircleLoader label="กำลังตรวจสอบห้องว่าง" showLabel />}
            {(crossesIntoNextMonth ||
              plan.stays.length > 1 ||
              changedType ||
              (checked && (!checked.occupied || conflicts.length > 0)) ||
              tooManyStays ||
              saveError) && (
              <div className="bookingNoticeStack calendarMove__notices">
                {crossesIntoNextMonth && (
                  <ModalNotice tone="info">
                    ช่วงพักนี้ต่อเนื่องไปเดือนถัดไป การย้ายจะมีผลถึงวันที่ {date(move.to)}
                  </ModalNotice>
                )}
                {plan.stays.length > 1 && (
                  <ModalNotice tone="info">ช่วงพักอื่นยังใช้ห้องเดิม</ModalNotice>
                )}
                {changedType && (
                  <ModalNotice tone="warning">
                    ประเภทหรือความจุห้องเปลี่ยน โปรดตรวจสอบจำนวนผู้เข้าพัก ราคาจะคงเดิม
                  </ModalNotice>
                )}
                {checked && !checked.occupied && (
                  <ModalNotice tone="danger" role="alert">
                    ตรวจสอบห้องว่างไม่สำเร็จ กรุณาลองใหม่
                  </ModalNotice>
                )}
                {checked?.occupied && conflicts.length > 0 && (
                  <ModalNotice tone="danger" role="alert">
                    {label(conflicts)} ไม่ว่างตลอดช่วงนี้
                    {canChooseDate ? " ลองเปลี่ยนวันย้ายหรือเลือกห้องอื่น" : " กรุณาเลือกห้องอื่น"}
                  </ModalNotice>
                )}
                {tooManyStays && (
                  <ModalNotice tone="danger" role="alert">
                    การย้ายนี้จะเกิน 5 ช่วงพัก กรุณาตรวจสอบในจัดการช่วงการเข้าพัก
                  </ModalNotice>
                )}
                {saveError && (
                  <ModalNotice tone="danger" role="alert">{saveError}</ModalNotice>
                )}
              </div>
            )}
          </>}
      </ModalBody>
      <ModalFooter>
        <ActionButton text={failure ? "ปิด" : "ยกเลิก"} icon="bx-x" disabled={saving} onClick={close} />
        {!failure && <ActionButton text="ยืนยันการย้าย" icon="bx-check" highlight
          loading={saving} disabled={!ready} onClick={save} />}
      </ModalFooter>
    </ModalSurface>
  );
}
