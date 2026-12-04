import { useId, useState } from "react";
import MuiModal, { type ModalProps } from "@mui/material/Modal";
import SurfaceTransition from "./SurfaceTransition";
import { ModalDismissContext, ModalPortalContext, ModalTitleIdContext } from "./ModalPortalContext";

const MotionModal = ({
  children,
  open,
  className = "",
  onClose,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  ...props
}: Omit<ModalProps, "onClose"> & { onClose?: () => void }) => {
  const titleId = useId();
  const [portalTarget, setPortalTarget] = useState<HTMLDivElement | null>(null);
  // Callers often clear the selected record when closing. Retain the last open
  // element for the short exit so the sheet does not turn into empty content.
  const [lastOpenChildren, setLastOpenChildren] = useState(children);
  if (open && lastOpenChildren !== children) setLastOpenChildren(children);
  return (
    <MuiModal
      {...props}
      open={open}
      onClose={onClose}
      className={`appModalBackdrop motionModal ${className}`.trim()}
      data-motion-open={open}
      closeAfterTransition
    >
      <SurfaceTransition in={open}>
        <div
          ref={setPortalTarget}
          className="motionModal__surface"
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledBy ?? (ariaLabel ? undefined : titleId)}
          aria-describedby={ariaDescribedBy}
          aria-hidden={!open || undefined}
          inert={!open}
        >
          <ModalPortalContext.Provider value={portalTarget}>
            <ModalTitleIdContext.Provider value={titleId}>
              <ModalDismissContext.Provider value={onClose}>
                {open ? children : lastOpenChildren}
              </ModalDismissContext.Provider>
            </ModalTitleIdContext.Provider>
          </ModalPortalContext.Provider>
        </div>
      </SurfaceTransition>
    </MuiModal>
  );
};

export default MotionModal;
