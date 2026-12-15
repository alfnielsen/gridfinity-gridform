import { useEffect, useRef, useState } from "react";
import type { DisplayMesh, Finish } from "./model";

type Result = { preview?: DisplayMesh; error?: string };

// Only one CAD operation runs at a time. While it runs, keep just the latest
// edit so a drag doesn't queue dozens of builds after the pointer stops.
export function useFinishPreview(worker: Worker | null, finish: Finish | null) {
  const request = useRef<(value: Finish | null) => void>(null);
  const [result, setResult] = useState<(Result & { finish: Finish }) | null>(null);
  useEffect(() => {
    if (!worker) return;
    let active: Finish | null = null;
    let latest: Finish | null = null;
    function submit(value: Finish | null) {
      latest = value;
      if (!value) setResult(null);
      if (active || !value) return;
      active = value;
      worker!.postMessage(value);
    }
    request.current = submit;
    worker.onmessage = ({ data }: MessageEvent<Result>) => {
      if (!active) return;
      const completed = active;
      active = null;
      if (latest && (latest === completed || (data.preview && latest.edge === completed.edge &&
          latest.additionalEdges === completed.additionalEdges))) {
        setResult({ ...data, finish: completed });
      }
      if (latest !== completed) submit(latest);
    };
    return () => {
      request.current = null;
      worker.onmessage = null;
      setResult(null);
    };
  }, [worker]);
  useEffect(() => request.current?.(finish), [worker, finish]);

  const current = result?.finish === finish;
  return {
    mesh: finish && worker ? result?.preview : undefined,
    busy: !!finish && !current,
    error: current ? result?.error : undefined,
  };
}
