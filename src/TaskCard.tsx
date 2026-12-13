import { useRef, useState } from "react";
import type { Task } from "../platform/shared/contracts";
import { WorkspaceIcon } from "./WorkspaceNavigation";
import WorkspaceSelect from "./WorkspaceSelect";
import RemovalDialog from "./RemovalDialog";
import { NoteEditor, NoteText } from "./PaymentNotes";
import { notePlainText } from "../platform/shared/notes";

interface TaskCardProps {
  task: Task;
  categories: { value: string; label: string }[];
  reminder: string;
  expanded: boolean;
  onExpand(open: boolean): void;
  onChange(change: Partial<Task>): void;
  onReminder(): void;
  onDelete(): void;
  moveUp?: () => void;
  moveDown?: () => void;
}

export default function TaskCard({ task, categories, reminder, expanded, onExpand, onChange, onReminder,
  onDelete, moveUp, moveDown }: TaskCardProps) {
  const [draft, setDraft] = useState<Pick<Task, "text" | "category"> | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const editor = useRef<HTMLFormElement>(null);
  const label = notePlainText(task.text) || task.text;
  const title = useRef<HTMLButtonElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const late = !task.done && Date.parse(task.dueAt) < Date.now();

  function edit() {
    onExpand(false);
    if (draft) editor.current?.querySelector<HTMLElement>("textarea, .note-preview-toggle[aria-pressed=true]")?.focus();
    else setDraft({ text: task.text, category: task.category });
  }

  function cancel() {
    setDraft(null);
    title.current?.focus();
  }

  return (
    <>
      <label className="task-toggle">
        <input type="checkbox" checked={task.done} aria-label={`Mark ${label} ${task.done ? "open" : "done"}`}
          onChange={event => onChange({ done: event.target.checked })} />
        <span><WorkspaceIcon name="check" /></span>
      </label>
      <div className="task-title">
        <button type="button" ref={title} className="task-title-edit" aria-label={label} title="Edit task"
          aria-expanded={!!draft} onClick={edit} />
        <NoteText text={task.text} disabled={!!draft} onChange={text => onChange({ text })} />
      </div>
      <span className="task-category"><bdi>{task.category}</bdi></span>
      <button type="button" className="task-reminder" data-late={late} data-scheduled={!!reminder}
        onClick={onReminder} aria-description={reminder ? [reminder, task.repeat].filter(Boolean).join(", ") : undefined}
        aria-label={`${reminder ? "Edit reminder" : "Set reminder"} for ${label}`}>
        <WorkspaceIcon name={reminder ? "bell" : "clock"} />
        <span>{reminder || "Set reminder"}
          {reminder && task.repeat && <small>{task.repeat === "30min" ? "Every 30 minutes" : task.repeat}</small>}
        </span>
      </button>
      <button type="button" ref={more} className="task-more icon-action" aria-label={`More actions for ${label}`}
        aria-expanded={expanded} onClick={() => onExpand(!expanded)} onKeyDown={event => {
          if (event.key === "Escape") onExpand(false);
        }}><WorkspaceIcon name="more" /></button>
      {expanded && (
        <div className="task-tools" onKeyDown={event => {
          if (event.key === "Escape") { onExpand(false); more.current?.focus(); }
        }}>
          <button type="button" className="secondary-action" onClick={edit}><WorkspaceIcon name="edit" />Edit</button>
          <button type="button" className="icon-action" title="Move up" aria-label="Move up" disabled={!moveUp} onClick={moveUp}><WorkspaceIcon name="up" /></button>
          <button type="button" className="icon-action" title="Move down" aria-label="Move down" disabled={!moveDown} onClick={moveDown}><WorkspaceIcon name="down" /></button>
          <button type="button" className="icon-action danger-action" aria-label="Delete task" title="Delete task" onClick={() => setConfirmDelete(true)}><WorkspaceIcon name="trash" /></button>
        </div>
      )}
      {draft && (
        <form ref={editor} className="task-editor" onKeyDown={event => {
          if (!event.defaultPrevented && event.key === "Escape") cancel();
        }} onSubmit={event => {
          event.preventDefault();
          if (!notePlainText(draft.text.trim())) return;
          onChange({ ...draft, text: draft.text.trim() });
          cancel();
        }}>
          <NoteEditor task="edit" label="Task name" value={draft.text} onChange={text => setDraft({ ...draft, text })} />
          <WorkspaceSelect label="Task category" value={draft.category} options={categories}
            onChange={category => setDraft({ ...draft, category })} />
          <button className="secondary-action" type="button" onClick={cancel}>Cancel</button>
          <button className="primary-action" disabled={!notePlainText(draft.text.trim())}>Save</button>
        </form>
      )}
      {confirmDelete && <RemovalDialog title="Delete this task?" context="To-Do" action="Delete task"
        onCancel={() => setConfirmDelete(false)} onConfirm={onDelete}>
        <NoteText text={task.text} />
      </RemovalDialog>}
    </>
  );
}
