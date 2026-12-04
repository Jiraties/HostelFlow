import { createContext } from "react";

// Menus stay inside the dialog's focus boundary but outside its scrollable form.
export const ModalPortalContext = createContext<HTMLElement | null>(null);

export const ModalTitleIdContext = createContext<string | undefined>(undefined);

export const ModalDismissContext = createContext<(() => void) | undefined>(undefined);
