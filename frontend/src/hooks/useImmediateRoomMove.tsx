import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import axios from "axios";
import toast from "react-hot-toast";
import { saveRoomStays } from "../features/bookings/roomStayApi";
import { getApiErrorMessage } from "../helpers/apiErrorMessage";
import type { RefreshAfterMove, SavedMoves } from "../helpers/calendarSwap";
import type { RoomMove } from "../helpers/calendarRoomMove";
import { invalidateOperationalCaches } from "../helpers/queryCache";

export function useImmediateRoomMove(refresh: RefreshAfterMove) {
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  // The pill lives in the global Toaster, outside the calendar render tree.
  const undoButton = useRef<HTMLButtonElement | null>(null);
  const paused = useRef(false);
  const setUndoPaused = useCallback((value: boolean) => {
    paused.current = value;
    if (undoButton.current) undoButton.current.disabled = value;
  }, []);
  const attachUndo = useCallback((button: HTMLButtonElement | null) => {
    undoButton.current = button;
    if (button) button.disabled = paused.current;
  }, []);
  const currentRefresh = useRef<typeof refresh | null>(refresh);
  const undoId = useRef<string | undefined>(undefined);

  useLayoutEffect(() => {
    currentRefresh.current = refresh;
    return () => {
      currentRefresh.current = null;
    };
  }, [refresh]);

  useLayoutEffect(
    () => () => {
      if (undoId.current) toast.dismiss(undoId.current);
    },
    [],
  );

  const saveImmediate = useCallback(async (move: RoomMove, name: string) => {
    if (busy.current) return;
    const { bookingId, source, target, from, to } = move;
    const write = async (room: string, revision: number) => {
      busy.current = true;
      setSaving(true);
      const notice = window.setTimeout(() => {
        toast.loading("กำลังบันทึกการย้ายห้อง", { id: "calendar-move-saving" });
      }, 450);
      let confirmed: SavedMoves | undefined;
      try {
        // Both directions use the locked availability and revision checks on save.
        const saved = await saveRoomStays(bookingId, revision, [
          { from, to, roomIds: [room] },
        ]);
        confirmed = [{ bookingId, legs: [{
          from, to, oldRoom: room === source ? target : source, newRoom: room,
        }] }];
        return saved;
      } catch (err) {
        const action = room === source ? "เลิกย้ายไม่ได้" : "ย้ายห้องไม่ได้";
        toast.error(
          axios.isAxiosError(err) && err.response
            ? action + " · " + getApiErrorMessage(err, "กรุณาตรวจสอบปฏิทิน")
            : "ยังยืนยันผลไม่ได้ กรุณาตรวจสอบปฏิทินก่อนลองใหม่",
        );
      } finally {
        window.clearTimeout(notice);
        toast.dismiss("calendar-move-saving");
        if (currentRefresh.current) await currentRefresh.current(confirmed);
        else invalidateOperationalCaches();
        busy.current = false;
        setSaving(false);
      }
    };

    const saved = await write(target, move.revision);
    if (!saved || !currentRefresh.current) return;
    if (undoId.current) toast.dismiss(undoId.current);
    const revision = saved.revision;
    const undo = async (id: string) => {
      if (busy.current || paused.current || undoId.current !== id) return;
      undoId.current = undefined;
      toast.dismiss(id);
      if (await write(source, revision))
        toast.success(`ย้ายกลับไป ${source} แล้ว`);
    };
    const mainRect = document
      .querySelector<HTMLElement>(".calendar__main")
      ?.getBoundingClientRect();
    const pillOffset = mainRect
      ? Math.round(mainRect.left + mainRect.width / 2 - window.innerWidth / 2)
      : 0;
    const pillStyle = pillOffset
      ? ({ "--calendar-pill-offset": `${pillOffset}px` } as CSSProperties)
      : undefined;
    undoId.current = toast.custom(
      (t) => (
        <div
          className="calendarMovePill"
          data-visible={t.visible}
          style={pillStyle}
          role="status"
          aria-live="polite"
        >
          <span className="calendarMovePill__icon" aria-hidden="true">
            <i className="bx bx-check" />
          </span>
          <span className="calendarMovePill__details">
            <strong>ย้าย {name}</strong>
            <span className="calendarMovePill__route">
              <span>{source}</span>
              <i className="bx bx-arrow-right-stroke" aria-hidden="true" />
              <span>{target}</span>
            </span>
          </span>
          <button
            type="button"
            ref={t.visible ? attachUndo : null}
            disabled={!t.visible}
            className="calendarMovePill__undo"
            onClick={() => void undo(t.id)}
          >
            <i className="bx bx-undo" aria-hidden="true" />
            Undo
          </button>
        </div>
      ),
      { duration: 8000, position: "bottom-center" },
    );
  }, [attachUndo]);

  return { saving, saveImmediate, setUndoPaused };
}
