import PinAlt from "@boxicons/react/PinAlt";
import { useState } from "react";
import Popover from "@mui/material/Popover";
import SurfaceTransition from "../../components/SurfaceTransition";
import useMediaQuery from "@mui/material/useMediaQuery";
import axios from "axios";
import { useAuth } from "../../context/AuthContext";
import ActionButton from "../../components/ActionButton";
import UnsavedChangesModal from "../../components/UnsavedChangesModal";
import { ModalRoot, ModalSurface, ModalHeader } from "../../components/modal/AppModal";
import { formatDisplayDateTime } from "../../helpers/displayDate";
import { updateBookingNoteOrPin } from "./bookingNoteApi";
import { invalidateCalendarQueries } from "../../helpers/queryCache";
import "./PlanningNote.css";

export type NoteDetails = {
  note: string;
  pinned: boolean;
  noteUpdatedAt?: string;
  noteUpdatedBy?: string;
};

export type NoteTarget = {
  anchor: HTMLButtonElement;
  bookingId: string;
  name: string;
  context: string;
  details: NoteDetails;
};

export const Attribution = ({ details }: { details: NoteDetails }) => {
  const { user, resolveStaffName } = useAuth();
  if (!details.noteUpdatedAt || !details.noteUpdatedBy) return null;
  return (
    <p className="planningNote__meta">
      {resolveStaffName(details.noteUpdatedBy)} · {formatDisplayDateTime(details.noteUpdatedAt, user?.settings.dateFormat)}
    </p>
  );
};

type Props = {
  target: NoteTarget;
  onClose: () => void;
  onChange: (id: string, details: NoteDetails) => void;
};

const PlanningNote = ({ target, onClose, onChange }: Props) => {
  const mobile = useMediaQuery("(max-width:760px)");
  const [open, setOpen] = useState(true);
  const [saved, setSaved] = useState(target.details);
  const [draft, setDraft] = useState(saved.note);
  const [busy, setBusy] = useState<"pin" | "note" | null>(null);
  const [discard, setDiscard] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const dirty = draft !== saved.note;

  const dismiss = () => {
    if (!open || busy || discard) return;
    if (dirty) setDiscard(true);
    else setOpen(false);
  };

  const apply = (details: NoteDetails) => {
    invalidateCalendarQueries();
    setSaved(details);
    onChange(target.bookingId, details);
  };

  const save = async (action: "pin" | "note") => {
    if (!open || busy || (action === "note" && (!dirty || conflict))) return;
    const pin = action === "pin";
    setBusy(action);
    setError("");
    try {
      const { data } = await updateBookingNoteOrPin(
        target.bookingId,
        pin ? { pinned: !saved.pinned, expectedPinned: saved.pinned }
          : { note: draft, expectedNote: saved.note },
      );
      const { note = "", pinned = false, noteUpdatedBy, noteUpdatedAt } = data.booking;
      apply({ note, pinned, noteUpdatedBy, noteUpdatedAt });
      if (!pin) setOpen(false);
      else if (!dirty) setDraft(note);
      else if (note !== saved.note) setConflict(true);
    } catch (err) {
      const response = axios.isAxiosError(err) ? err.response : undefined;
      const latest: NoteDetails | undefined = response?.data?.latest;
      if (response?.status === 409 && latest) {
        apply(latest);
        if (dirty && latest.note !== saved.note && latest.note !== draft) setConflict(true);
        else if (!dirty) setDraft(latest.note);
      }
      setError(response?.data?.message || "บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง");
    } finally {
      setBusy(null);
    }
  };

  const editor = (
    <ModalSurface size="compact" spacing="tight" className="planningNote" onClose={dismiss}>
      <ModalHeader title={target.name} />
      <p className="planningNote__meta">{target.context}</p>
      {conflict && (
        <div className="planningNote__conflict" role="alert">
          <strong>โน้ตล่าสุด</strong>
          <p>{saved.note || "ไม่มีโน้ต"}</p>
          <button type="button" onClick={() => {
            setDraft(saved.note);
            setConflict(false);
            setError("");
          }}>ใช้โน้ตล่าสุด</button>
          <button type="button" onClick={() => {
            setConflict(false);
            setError("");
          }}>แก้ไขร่างต่อ</button>
        </div>
      )}
      <textarea
        className="boxInput"
        aria-label="โน้ตการจอง"
        placeholder="เพิ่มโน้ต..."
        autoFocus
        rows={4}
        value={draft}
        readOnly={!!busy}
        onChange={event => setDraft(event.target.value)}
        onKeyDown={event => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) {
            event.preventDefault();
            void save("note");
          }
        }}
      />
      <Attribution details={saved} />
      {error && <p role="alert" className="formField__error">{error}</p>}
      <div className="planningNote__actions">
        <button
          type="button" aria-pressed={saved.pinned}
          disabled={!!busy || conflict}
          onClick={() => void save("pin")}
          title="ปักหมุดการจองในตาราง"
        >
          <PinAlt pack={saved.pinned ? "filled" : "basic"} size="sm" aria-hidden="true" />
          {saved.pinned ? "ปักแล้ว" : "ปักหมุด"}
        </button>
        <ActionButton icon="bx-x" text="ยกเลิก" disabled={!!busy} onClick={dismiss} />
        <ActionButton icon="bx-check" text="บันทึก" highlight disabled={!dirty || !!busy || conflict}
          loading={busy === "note"} onClick={() => void save("note")} />
      </div>
    </ModalSurface>
  );

  return (
    <>
      {mobile ? (
        <ModalRoot open={open} onTransitionExited={onClose} onClose={dismiss}>{editor}</ModalRoot>
      ) : (
        <Popover open={open} anchorEl={target.anchor} onClose={dismiss}
          closeAfterTransition onTransitionExited={onClose}
          anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
          transformOrigin={{ vertical: -6, horizontal: "right" }}
          slots={{ transition: SurfaceTransition }}
          slotProps={{ paper: { className: "planningNotePaper", role: "dialog", "aria-label": "โน้ตการจอง" } }}
        >{editor}</Popover>
      )}
      <ModalRoot open={discard} onClose={() => setDiscard(false)}>
        <UnsavedChangesModal onClose={() => setDiscard(false)} onDiscard={() => { setDiscard(false); setOpen(false); }} />
      </ModalRoot>
    </>
  );
};

export default PlanningNote;
