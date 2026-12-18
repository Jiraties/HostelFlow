import Note from "@boxicons/react/Note";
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
  anchor?: HTMLElement;
  position?: { top: number; left: number };
  bookingId: string;
  name: string;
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
  conflictDraft?: string;
  onClose: () => void;
  onChange: (id: string, details: NoteDetails) => void;
};

const PlanningNote = ({ target, conflictDraft, onClose, onChange }: Props) => {
  const mobile = useMediaQuery("(max-width:760px)");
  const [open, setOpen] = useState(true);
  const [saved, setSaved] = useState(target.details);
  const [draft, setDraft] = useState(conflictDraft ?? saved.note);
  const [busy, setBusy] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(conflictDraft !== undefined);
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

  const save = async () => {
    if (!open || busy || !dirty || conflict) return;
    setBusy(true);
    setError("");
    try {
      const { data } = await updateBookingNoteOrPin(
        target.bookingId,
        { note: draft, expectedNote: saved.note },
      );
      const { note = "", pinned = false, noteUpdatedBy, noteUpdatedAt } = data.booking;
      apply({ note, pinned, noteUpdatedBy, noteUpdatedAt });
      setOpen(false);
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
      setBusy(false);
    }
  };

  const editor = (
    <ModalSurface size="compact" spacing="tight" className="planningNote" onClose={dismiss}>
      <ModalHeader
        title={
          <span className="planningNote__title">
            <Note className="planningNote__icon" aria-hidden="true" />
            <span>{target.name}</span>
          </span>
        }
      />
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
        rows={3}
        value={draft}
        readOnly={busy}
        onChange={event => setDraft(event.target.value)}
        onKeyDown={event => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) {
            event.preventDefault();
            void save();
          }
        }}
      />
      <Attribution details={saved} />
      {error && <p role="alert" className="formField__error">{error}</p>}
      <div className="planningNote__actions">
        <ActionButton icon="bx-x" text="ยกเลิก" disabled={busy} onClick={dismiss} />
        <ActionButton icon="bx-check" text="บันทึก" highlight disabled={!dirty || busy || conflict}
          loading={busy} onClick={() => void save()} />
      </div>
    </ModalSurface>
  );

  return (
    <>
      {mobile || !target.anchor ? (
        <ModalRoot open={open} onTransitionExited={onClose} onClose={dismiss}>{editor}</ModalRoot>
      ) : (
        <Popover
          open={open}
          anchorReference={target.position ? "anchorPosition" : "anchorEl"}
          anchorEl={target.position ? undefined : target.anchor}
          anchorPosition={target.position}
          onClose={dismiss}
          closeAfterTransition
          onTransitionExited={onClose}
          anchorOrigin={target.position ? undefined : { vertical: "bottom", horizontal: "right" }}
          transformOrigin={target.position ? { vertical: "top", horizontal: "left" } : { vertical: -6, horizontal: "right" }}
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
