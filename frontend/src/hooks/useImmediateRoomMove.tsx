import { useCallback, useLayoutEffect, useRef, useState } from "react";
import axios from "axios";
import toast from "react-hot-toast";
import { saveRoomStays } from "../features/bookings/roomStayApi";
import { getApiErrorMessage } from "../helpers/apiErrorMessage";
import type { RoomMove } from "../helpers/calendarRoomMove";
import { invalidateOperationalCaches } from "../helpers/queryCache";

export function useImmediateRoomMove(refresh: () => Promise<void>) {
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const currentRefresh = useRef<typeof refresh | null>(refresh);
  const undoId = useRef<string | undefined>(undefined);

  useLayoutEffect(() => {
    currentRefresh.current = refresh;
    return () => { currentRefresh.current = null; };
  }, [refresh]);

  useLayoutEffect(() => () => {
    if (undoId.current) toast.dismiss(undoId.current);
  }, []);

  const saveImmediate = useCallback(async (move: RoomMove, name: string) => {
    if (busy.current) return;
    const { bookingId, source, target, from, to } = move;
    const write = async (room: string, revision: number) => {
      busy.current = true;
      setSaving(true);
      const notice = window.setTimeout(() => {
        toast.loading("กำลังบันทึกการย้ายห้อง", { id: "calendar-move-saving" });
      }, 450);
      try {
        // Both directions use the locked availability and revision checks on save.
        return await saveRoomStays(bookingId, revision, [{ from, to, roomIds: [room] }]);
      } catch (err) {
        const action = room === source ? "เลิกย้ายไม่ได้" : "ย้ายห้องไม่ได้";
        toast.error(axios.isAxiosError(err) && err.response
          ? action + " · " + getApiErrorMessage(err, "กรุณาตรวจสอบปฏิทิน")
          : "ยังยืนยันผลไม่ได้ กรุณาตรวจสอบปฏิทินก่อนลองใหม่");
      } finally {
        window.clearTimeout(notice);
        toast.dismiss("calendar-move-saving");
        if (currentRefresh.current) await currentRefresh.current();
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
      if (busy.current || undoId.current !== id) return;
      undoId.current = undefined;
      toast.dismiss(id);
      if (await write(source, revision)) toast.success(`ย้ายกลับไป ${source} แล้ว`);
    };
    undoId.current = toast.success(t => (
      <span className="calendarMoveToast">
        <span className="calendarMoveToast__details">
          <strong>{name}</strong>
          <span>{source} → {target}</span>
        </span>
        <button type="button" onClick={() => void undo(t.id)}>เลิกทำ</button>
      </span>
    ), { duration: 8000, position: "bottom-center" });
  }, []);

  return { saving, saveImmediate };
}
