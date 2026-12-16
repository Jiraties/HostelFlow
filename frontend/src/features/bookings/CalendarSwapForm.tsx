import type { RefreshAfterMove } from "../../helpers/calendarSwap";
import { useState, type RefObject } from "react";
import axios from "axios";
import toast from "react-hot-toast";
import { API_URL } from "../../config/api";
import { useAuth } from "../../context/AuthContext";
import { useMovePosition } from "../../hooks/useMovePosition";
import type { useRoomSwap } from "../../hooks/useRoomSwap";
import { formatDisplayDate } from "../../helpers/displayDate";
import { getApiErrorMessage } from "../../helpers/apiErrorMessage";
import type { MoveRoom, RoomMove } from "../../helpers/calendarRoomMove";
import {
  ModalSurface,
  ModalHeader,
  ModalBody,
  ModalNotice,
  ModalFooter,
} from "../../components/modal/AppModal";
import ActionButton from "../../components/ActionButton";
import { SquircleLoader } from "../../components/loading/LoadingPrimitives";
import { PreferredDateInput } from "../../components/PreferredDateInput";

type Props = {
  move: RoomMove;
  rooms: MoveRoom[];
  swapState: ReturnType<typeof useRoomSwap>;
  savingRef: RefObject<boolean>;
  refresh: RefreshAfterMove;
  onClose: () => void;
  onSaved: () => void;
};

export default function CalendarSwapForm({
  move,
  rooms,
  swapState,
  savingRef,
  refresh,
  onClose,
  onSaved,
}: Props) {
  const { user } = useAuth();
  const { data, option, effective, changeDate, select } = swapState;
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState("");
  const error = failure || swapState.error;
  const date = (day: string) =>
    formatDisplayDate(day, user?.settings.dateFormat, { includeYear: false });
  const source = rooms.find((r) => r.roomId === move.source);
  const target = rooms.find((r) => r.roomId === move.target);
  const changedType =
    source?.category !== target?.category ||
    source?.capacity !== target?.capacity;
  const close = () => {
    if (savingRef.current) return;
    onClose();
    if (error) void refresh();
  };
  useMovePosition(move, option?.token ?? error);

  const save = async () => {
    if (savingRef.current || !option || error) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await axios.post(
        API_URL + "/bookings/room-swaps",
        { ...move, effective, token: option.token },
        {
          withCredentials: true,
        },
      );
      toast.success("สลับเตียงสำเร็จ");
      await refresh(option.people);
      savingRef.current = false;
      onSaved();
    } catch (err) {
      setFailure(
        axios.isAxiosError(err) && err.response
          ? getApiErrorMessage(err, "สลับเตียงไม่สำเร็จ")
          : "ยังยืนยันผลไม่ได้ กรุณาตรวจสอบปฏิทินก่อนลองใหม่",
      );
      savingRef.current = false;
      setSaving(false);
      void refresh();
    }
  };

  return (
    <ModalSurface
      className="calendarMove calendarSwap"
      size="compact"
      spacing="tight"
      onClose={close}
      data-disable-input-autofocus
    >
      <ModalHeader title="สลับเตียง" />
      <ModalBody busy={!data && !error}>
        {error ? (
          <ModalNotice tone="danger" role="alert">
            {error}
          </ModalNotice>
        ) : !data || !option ? (
          <SquircleLoader
            label="กำลังตรวจสอบเตียง"
            showLabel
            layout="centered"
          />
        ) : (
          <>
            {data.options.length > 1 && (
              <fieldset className="formChoiceGroup" disabled={saving}>
                <legend>
                  <span className="calendarSwap__legend">
                    <span>{move.source}</span>
                    <i className="bx bx-arrow-right-left" aria-hidden="true" />
                    <span>{move.target}</span>
                  </span>
                </legend>
                <div className="calendarMove__scope calendarSwap__scope">
                  {data.options.map((choice) => {
                    const active = choice.token === option.token;
                    return (
                      <label key={choice.token} className="formChoice">
                        <input
                          type="radio"
                          name="swap"
                          checked={active}
                          onChange={() => select(choice.token)}
                        />
                        <span className="formChoice__copy">
                          <span className="calendarSwap__choiceHeader">
                            <strong>
                              {choice.mode === "overlap"
                                ? "เฉพาะช่วงที่ซ้อนกัน"
                                : "ตลอดช่วงพัก"}
                            </strong>
                            {active && (
                              <i
                                className="bx bx-check calendarSwap__check"
                                aria-hidden="true"
                              />
                            )}
                          </span>
                          <small>
                            {date(choice.from)} – {date(choice.to)}
                          </small>
                          <small>
                            {choice.mode === "overlap"
                              ? "กระทบ 2 การจอง"
                              : `กระทบ ${choice.people.length} การจอง`}
                          </small>
                          {data.recommended === choice.mode && (
                            <span className="calendarSwap__recommend">
                              แนะนำ · ลดการย้ายเตียง
                            </span>
                          )}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            )}
            <ul className="calendarSwap__people" aria-live="polite">
              {option.people.map((person) => (
                <li key={person.bookingId}>
                  <strong>
                    {person.name}
                    {person.bookingId !== move.bookingId &&
                      person.bookingId !== move.swap?.bookingId && (
                        <small> · ย้ายเพิ่ม</small>
                      )}
                  </strong>
                  {person.legs.map((leg) => (
                    <div key={leg.from}>
                      <span className="calendarSwap__route">
                        <span>{leg.oldRoom}</span>
                        <i
                          className="bx bx-arrow-right-stroke"
                          aria-hidden="true"
                        />
                        <span>{leg.newRoom}</span>
                      </span>
                      <small>
                        {date(leg.from)} – {date(leg.to)}
                      </small>
                    </div>
                  ))}
                  {person.newMoves.length > 0 && (
                    <span className="calendarSwap__midStayNote">
                      <i className="bx bx-alert-triangle" aria-hidden="true" />
                      ต้องย้ายเตียงอีกครั้งวันที่{" "}
                      {person.newMoves.map(date).join(", ")}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            {data.inHouse &&
              Date.parse(data.end) - Date.parse(data.earliest) > 86400000 && (
                <div className="appModal__field">
                  <label className="appModal__fieldLabel" htmlFor="swap-day">
                    เริ่มสลับวันที่
                  </label>
                  <PreferredDateInput
                    id="swap-day"
                    className="boxInput"
                    value={effective ?? data.earliest}
                    min={data.earliest}
                    max={new Date(Date.parse(data.end) - 86400000)
                      .toISOString()
                      .slice(0, 10)}
                    disabled={saving}
                    allowClear={false}
                    onChange={changeDate}
                  />
                </div>
              )}
            {(data.inHouse || changedType) && (
              <div className="bookingNoticeStack calendarMove__notices">
                {data.inHouse && (
                  <ModalNotice tone="warning">
                    มีแขกเช็คอินแล้ว กรุณาตรวจสอบก่อนสลับเตียง
                  </ModalNotice>
                )}
                {changedType && (
                  <ModalNotice tone="warning">
                    ประเภทหรือความจุห้องเปลี่ยน ราคาจะคงเดิม
                  </ModalNotice>
                )}
              </div>
            )}
          </>
        )}
      </ModalBody>
      <ModalFooter>
        <ActionButton
          text={error ? "ปิด" : "ยกเลิก"}
          icon="bx-x"
          disabled={saving}
          onClick={close}
        />
        {!error && (
          <ActionButton
            text="ยืนยันการสลับ"
            icon="bx-check"
            highlight
            loading={saving}
            disabled={!option}
            onClick={save}
          />
        )}
      </ModalFooter>
    </ModalSurface>
  );
}
