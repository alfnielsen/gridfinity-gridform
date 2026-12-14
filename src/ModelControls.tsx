import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Box, Check, ChevronDown, Download, Plus, Save, SaveAll, Trash2, Upload } from "lucide-react";
import { initialProject } from "./model";
import { downloadModel } from "./modelFile";
import {
  copyModel, defaultModelName, deleteModel, newModel, openModel, savedModels, saveModel, uniqueName, type Model,
} from "./projectStorage";

type Props = {
  model: Model;
  history: Model["history"];
  onOpen: (model: Model) => void;
  onStatus: (status: string) => void;
  onSwitching: (switching: boolean) => void;
  hidden: boolean;
  disabled: boolean;
};

export function ModelControls({
  model, history, onOpen, onStatus, onSwitching, hidden, disabled,
}: Props) {
  const { id } = model;
  const mode = history.entries[history.index].value.mode;
  const [customName, setCustomName] = useState(model.autoName ? null : model.name);
  const name = useMemo(() => {
    if (customName !== null) return customName;
    const originalMode = model.history.entries[model.history.index].value.mode;
    return mode === originalMode ? model.name : defaultModelName(mode, id);
  }, [customName, mode, model, id]);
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
  const blank = model.blank && customName === null && history === model.history && !saveCount;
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
    saveModel({ id, name, history, autoName: customName === null }).then(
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
  }, [blank, id, name, customName, history, saveCount, onStatus]);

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
      const copy = copyModel(copyName.current!.value, history);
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
      onOpen(await load());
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
        <button disabled={disabled} aria-label="Import JSON" title="Import model from JSON"
          onClick={() => file.current?.click()}><Upload />Import</button>
        <input ref={file} type="file" hidden accept=".json,application/json" onChange={e => {
          const selected = e.target.files?.[0];
          e.target.value = "";
          if (selected) switchTo(async () => {
            const { parseModel } = await import("./importModel");
            const imported = parseModel(await selected.text());
            return newModel(imported.name, imported.project);
          });
        }} />
        <button disabled={disabled} aria-label="Export JSON" title="Export model as JSON"
          onClick={() => downloadModel(name, history.entries[history.index].value)}><Download />Export</button>
        <button disabled={disabled || blank} aria-label="Delete model" title="Delete model"
          onClick={remove}><Trash2 />Delete</button>
      </div>
      {failed && <p role="alert">Couldn’t save locally. Export JSON to keep your changes.</p>}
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
