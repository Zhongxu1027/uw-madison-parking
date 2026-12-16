import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { ui } from "./ui";
import type { Language } from "./language";

export type ModalProps = { language: Language; onClose: () => void };

export default function Modal({ title, language, children, onClose }: ModalProps & { title: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog ref={dialog} className="modal" aria-labelledby={titleId} onCancel={event => {
      event.preventDefault();
      onClose();
    }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="modal-inner">
        <div className="modal-heading">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label={ui[language].close}><X size={20} /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
