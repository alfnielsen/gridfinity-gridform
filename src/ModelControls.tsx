import { importTypes, partFile } from "./importParts";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Box, Check, ChevronDown, Plus, Save, SaveAll, Tags, Trash2, Upload, X } from "lucide-react";
import { normalizeTags } from "./modelTags";
import { initialProject, type Project } from "./model";
import { ModelThumbnail } from "./ModelThumbnail";
import { previewKey } from "./templateInfo";
import {
  copyModel, defaultModelName, deleteModel, importModel, newModel, openModel, savedModels, saveModel, saveThumbnail, uniqueName, type Model,
} from "./projectStorage";

export function useModelMetadata(model: Model, project: Project) {
  const { id } = model;
  const { mode } = project;
  const thumbnailKey = useMemo(() => previewKey(project), [project]);
  const [image, setImage] = useState<{ key: string; src: string }>();
  const [tags, setTags] = useState(model.tags);
  const [customName, setCustomName] = useState(model.autoName ? null : model.name);
  const name = useMemo(() => {
    if (customName !== null) return customName;
    const originalMode = model.history.entries[model.history.index].value.mode;
    return mode === originalMode ? model.name : defaultModelName(mode, id);
  }, [customName, mode, model, id]);
  return {
    name, customName, setCustomName, tags, setTags, thumbnailKey, setImage,
    thumbnail: image?.key === thumbnailKey ? image.src : undefined,
  };
}

type Props = {
  metadata: ReturnType<typeof useModelMetadata>;
  model: Model;
  history: Model["history"];
  onOpen: (model: Model) => void;
  onImportPart: (file: File) => void;
  onStatus: (status: string) => void;
  onSwitching: (switching: boolean) => void;
  hidden: boolean;
  disabled: boolean;
};

export function ModelControls({
  model, metadata, history, onOpen, onImportPart, onStatus, onSwitching, hidden, disabled,
}: Props) {
  const { id, timestamp } = model;
  const mode = history.entries[history.index].value.mode;
  const { name, customName, setCustomName, tags, setTags } = metadata;
  const { thumbnailKey, thumbnail } = metadata;
  const dialog = useRef<HTMLDialogElement>(null);
  const copyName = useRef<HTMLInputElement>(null);
  const [copyError, setCopyError] = useState("");
  const [saveCount, setSaveCount] = useState(0);
  const [confirmed, setConfirmed] = useState(false);
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState("");
  const [list, setList] = useState<ReturnType<typeof savedModels> | null>(null);
  const picker = useRef<HTMLDivElement>(null);
  const arrow = useRef<HTMLButtonElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const blank = model.blank && tags === model.tags && customName === null && history === model.history && !saveCount;
  const lastRequest = useRef(0);

  useLayoutEffect(() => {
    if (blank) {
      onStatus("New model");
      return;
    }
    let current = true;
    let timer: number | undefined;
    setConfirmed(false);
    onStatus("Saving…");
    saveModel({ id, name, tags, timestamp, history, autoName: customName === null }, thumbnailKey).then(
      () => {
        if (!current) return;
        onStatus("Saved locally");
        setFailed(false);
        if (saveCount !== lastRequest.current) {
          lastRequest.current = saveCount;
          setConfirmed(true);
          timer = window.setTimeout(() => setConfirmed(false), 1500);
        }
      },
      () => {
        if (!current) return;
        onStatus("Session only");
        setFailed(true);
      },
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [blank, id, timestamp, name, tags, customName, history, saveCount, onStatus, thumbnailKey]);

  useEffect(() => {
    if (!blank && thumbnail) saveThumbnail(id, thumbnailKey, thumbnail);
  }, [blank, id, thumbnailKey, thumbnail]);

  useEffect(() => {
    if (!list) return;
    const outside = (e: Event) => {
      if (!picker.current?.contains(e.target as Node)) setList(null);
    };
    const close = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setList(null);
      arrow.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", close, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", close, true);
    };
  }, [list]);

  function rename(input: HTMLInputElement) {
    const next = input.value.trim() || name;
    input.value = uniqueName(next, id);
    if (input.value !== name) setCustomName(input.value);
  }

  function showSaveAs() {
    setCopyError("");
    copyName.current!.value = defaultModelName(mode);
    dialog.current!.showModal();
    copyName.current!.select();
  }

  function saveAs() {
    try {
      const copy = copyModel(copyName.current!.value, history, tags);
      dialog.current!.close();
      onOpen(copy);
    } catch (error) {
      setCopyError((error as Error).message);
      copyName.current!.select();
    }
  }

  async function switchTo(load: () => Model | Promise<Model>, deleting = false) {
    setList(null);
    if (!deleting && failed && !confirm("This model could not be saved. Leave it and discard unsaved changes?")) return;
    onSwitching(true);
    try {
      await onOpen(await load());
    } catch (error) {
      setMessage(error instanceof Error && error.name === "Error"
        ? error.message : "Could not open this model. Check the file or browser storage.");
      onSwitching(false);
    }
  }

  function remove() {
    if (!confirm('Delete “' + name + '” and its local history? This cannot be undone.')) return;
    switchTo(async () => {
      const other = savedModels().find(m => m.id !== id);
      const next = other && await openModel(other.id);
      await deleteModel(id);
      return next ?? newModel();
    }, true);
  }

  return (
    <>
    <div className="model-controls" hidden={hidden} onKeyDown={e => {
      if (e.key === "Delete" || e.key === "Backspace") e.stopPropagation();
    }}>
      <div className="model-heading">
        <Box size={18} />
        <input key={name} aria-label="Model name" placeholder="Model name" defaultValue={name} title={name}
          disabled={disabled} onFocus={e => e.currentTarget.select()}
          onBlur={e => rename(e.currentTarget)}
          onKeyDown={e => {
            if (e.key === "Escape" || e.key === "Enter") {
              e.stopPropagation();
              if (e.key === "Escape") e.currentTarget.value = name;
              e.currentTarget.blur();
            }
          }}
        />
        <div ref={picker}>
          <button ref={arrow} aria-label="Open saved models" title="Open saved models"
            disabled={disabled} aria-expanded={!!list}
            onClick={() => {
              try { setList(list ? null : savedModels()); }
              catch { setMessage("Browser storage is unavailable."); }
            }}>
            <ChevronDown size={18} />
          </button>
          {list && !disabled && (
            <section className="model-list" aria-label="Saved models">
              <h3>Saved models</h3>
              {!list.length && <p>No saved models yet.</p>}
              {list.map(m => (
                <button key={m.id} aria-current={m.id === id} title={m.name}
                  onClick={() => {
                    if (m.id === id) { setList(null); arrow.current?.focus(); }
                    else switchTo(() => openModel(m.id));
                  }}>
                  <span className="model-thumbnail">
                    <ModelThumbnail id={m.id} thumbnailKey={m.thumbnailKey} fallback={<Box size={18} />}
                      src={m.id === id ? thumbnail : undefined} />
                  </span>
                  <span>{m.name}</span>
                  {m.id === id && <Check size={15} />}
                </button>
              ))}
            </section>
          )}
        </div>
      </div>
      <div className="model-actions" role="group" aria-label="Model actions">
        <button disabled={disabled} aria-label="New model" title="New model"
          onClick={() => switchTo(() => newModel(undefined, { ...initialProject(), mode }))}><Plus />New</button>
        <button disabled={disabled} aria-label="Save model" title="Save model locally"
          onClick={() => { setMessage(""); setSaveCount(n => n + 1); }}>
          {confirmed ? <Check /> : <Save />}Save
        </button>
        <button disabled={disabled} title="Save a copy under a new name" onClick={showSaveAs}>
          <SaveAll />Save As
        </button>
        <TagEditor tags={tags} onSave={setTags} disabled={disabled} />
        <button disabled={disabled} title="Open a JSON model or add STEP, STL or 3MF parts"
          onClick={() => file.current?.click()}><Upload />Import</button>
        <input ref={file} type="file" hidden accept={importTypes} onChange={e => {
          const selected = e.target.files?.[0];
          e.target.value = "";
          if (selected && partFile(selected)) onImportPart(selected);
          else if (selected) switchTo(() => importModel(selected));
        }} />
        <button disabled={disabled || blank} aria-label="Delete model" title="Delete model"
          onClick={remove}><Trash2 />Delete</button>
      </div>
      {failed && <p role="alert">Couldn’t save locally. Choose Export → JSON to keep your changes.</p>}
      {message && <p role="alert">{message}<button aria-label="Dismiss error" onClick={() => setMessage("")}>×</button></p>}
    </div>
    <dialog ref={dialog} className="small-dialog save-as-dialog" aria-labelledby="save-as-title"
      onKeyDown={event => event.stopPropagation()}>
      <form onSubmit={event => { event.preventDefault(); saveAs(); }}>
        <header><h2 id="save-as-title">Save as</h2></header>
        <label>
          New model name
          <input ref={copyName} onChange={() => setCopyError("")} required />
        </label>
        {copyError ? <p role="alert">{copyError}</p> : <p>You’ll edit the copy. The original stays unchanged.</p>}
        <div className="dialog-actions">
          <button className="secondary" type="button" onClick={() => dialog.current!.close()}>Cancel</button>
          <button className="action" type="submit">Save copy</button>
        </div>
      </form>
    </dialog>
    </>
  );
}

function TagEditor({ tags, onSave, disabled }: {
  tags: string[];
  onSave: (tags: string[]) => void;
  disabled: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<string[]>([]);
  const [text, setText] = useState("");
  const duplicate = draft.some(tag => tag.toLowerCase() === text.trim().toLowerCase());

  function save() {
    // Include a pending entry when the user goes straight to Save.
    const next = normalizeTags([...draft, text]);
    if (next.length !== tags.length || next.some((tag, i) => tag !== tags[i])) onSave(next);
    dialog.current!.close();
  }

  return <>
    <button disabled={disabled} aria-label="Edit tags" aria-haspopup="dialog"
      title={tags.length ? tags.join(" · ") : "Add tags"}
      onClick={() => {
        setDraft(tags);
        setText("");
        dialog.current!.showModal();
        input.current!.focus();
      }}>
      <Tags />Tags{tags.length ? " " + tags.length : ""}
    </button>
    {createPortal(<dialog ref={dialog} className="small-dialog save-as-dialog tag-editor" aria-labelledby="tags-title"
      onKeyDown={event => event.stopPropagation()}>
      <header><h2 id="tags-title">Model tags</h2></header>
      <form onSubmit={event => {
        event.preventDefault();
        setDraft(normalizeTags([...draft, text]));
        setText("");
        input.current!.focus();
      }}>
        <input ref={input} aria-label="New tag" placeholder="Enter a tag" value={text}
          onChange={event => setText(event.target.value)} />
        <button className="secondary" disabled={!text.trim() || duplicate}><Plus size={15} />Add</button>
      </form>
      <p role="status">{duplicate ? "This tag is already on the model." : "Press Enter to add each tag. Spaces are allowed."}</p>
      {draft.length > 0 && <div className="tag-list">
        {draft.map(tag => (
          <button key={tag} aria-label={"Remove tag " + tag} onClick={() => setDraft(draft.filter(t => t !== tag))}>
            <span>{tag}</span><X size={14} />
          </button>
        ))}
      </div>}
      <div className="dialog-actions">
        <button className="secondary" onClick={() => dialog.current!.close()}>Cancel</button>
        <button className="action" onClick={save}>Save tags</button>
      </div>
    </dialog>, document.body)}
  </>;
}
