import { useRef, useState } from "react";
import type { Task } from "../platform/shared/contracts";
import { WorkspaceIcon } from "./WorkspaceNavigation";
import WorkspaceSelect from "./WorkspaceSelect";
import RemovalDialog from "./RemovalDialog";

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
  const editor = useRef<HTMLTextAreaElement>(null);
  const title = useRef<HTMLButtonElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const late = !task.done && Date.parse(task.dueAt) < Date.now();

  function edit() {
    onExpand(false);
    if (draft) editor.current?.focus();
    else setDraft({ text: task.text, category: task.category });
  }

  function cancel() {
    setDraft(null);
    title.current?.focus();
  }

  return (
    <>
      <label className="task-toggle">
        <input type="checkbox" checked={task.done} aria-label={`Mark ${task.text} ${task.done ? "open" : "done"}`}
          onChange={event => onChange({ done: event.target.checked })} />
        <span><WorkspaceIcon name="check" /></span>
      </label>
      <button type="button" ref={title} className="task-title" title="Edit task" aria-expanded={!!draft}
        onClick={edit}><bdi>{task.text}</bdi></button>
      <span className="task-category"><bdi>{task.category}</bdi></span>
      <button type="button" className="task-reminder" data-late={late} data-scheduled={!!reminder}
        onClick={onReminder} aria-description={reminder ? [reminder, task.repeat].filter(Boolean).join(", ") : undefined}
        aria-label={`${reminder ? "Edit reminder" : "Set reminder"} for ${task.text}`}>
        <WorkspaceIcon name={reminder ? "bell" : "clock"} />
        <span>{reminder || "Set reminder"}
          {reminder && task.repeat && <small>{task.repeat === "30min" ? "Every 30 minutes" : task.repeat}</small>}
        </span>
      </button>
      <button type="button" ref={more} className="task-more icon-action" aria-label={`More actions for ${task.text}`}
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
        <form className="task-editor" onKeyDown={event => {
          if (!event.defaultPrevented && event.key === "Escape") cancel();
        }} onSubmit={event => {
          event.preventDefault();
          if (!draft.text.trim()) return;
          onChange({ ...draft, text: draft.text.trim() });
          cancel();
        }}>
          <textarea ref={editor} autoFocus rows={2} aria-label="Task name" dir="auto" value={draft.text} required
            onChange={event => setDraft({ ...draft, text: event.target.value })}
            onKeyDown={event => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }} />
          <WorkspaceSelect label="Task category" value={draft.category} options={categories}
            onChange={category => setDraft({ ...draft, category })} />
          <button className="secondary-action" type="button" onClick={cancel}>Cancel</button>
          <button className="primary-action" disabled={!draft.text.trim()}>Save</button>
        </form>
      )}
      {confirmDelete && <RemovalDialog title="Delete this task?" context="To-Do" action="Delete task"
        onCancel={() => setConfirmDelete(false)} onConfirm={onDelete}>
        <p dir="auto">{task.text}</p>
      </RemovalDialog>}
    </>
  );
}
