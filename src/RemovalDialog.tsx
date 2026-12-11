import { useLayoutEffect, useRef } from "react";

interface RemovalProps {
  title: string;
  context: string;
  action: string;
  children: React.ReactNode;
  onCancel(): void;
  onConfirm(): void;
}

export default function RemovalDialog({ title, context, action, children, onCancel, onConfirm }: RemovalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current!;
    dialog.showModal();
    cancelButtonRef.current?.focus();
    return () => dialog.close();
  }, []);

  function dismiss(action: () => void) {
    dialogRef.current?.close();
    action();
  }

  return (
    <dialog
      ref={dialogRef}
      className="modal unsaved-modal project-delete-modal"
      aria-labelledby="removal-title"
      aria-describedby="removal-description"
      onCancel={(event) => {
        event.preventDefault();
        dismiss(onCancel);
      }}
    >
      <div className="modal-header">
        <div>
          <p className="card-kicker">{context}</p>
          <h2 id="removal-title">{title}</h2>
        </div>
        <button className="icon-action" type="button" aria-label={"Cancel " + context.toLowerCase()} onClick={() => dismiss(onCancel)}>
          X
        </button>
      </div>
      <div className="unsaved-modal-body">
        <div className="unsaved-icon" aria-hidden="true">!</div>
        <div className="unsaved-copy" id="removal-description">
          {children}
        </div>
      </div>
      <div className="modal-actions">
        <button ref={cancelButtonRef} type="button" onClick={() => dismiss(onCancel)}>Cancel</button>
        <button className="delete-project-confirm" type="button" onClick={() => dismiss(onConfirm)}>{action}</button>
      </div>
    </dialog>
  );
}
