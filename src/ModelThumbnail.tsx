import { useEffect, useState, type ReactNode } from "react";
import { loadThumbnail } from "./projectStorage";

type Props = {
  id: string;
  thumbnailKey?: string;
  src?: string;
  fallback: ReactNode;
};

export function ModelThumbnail({ id, thumbnailKey, src, fallback }: Props) {
  const [stored, setStored] = useState<string>();
  useEffect(() => {
    setStored(undefined);
    if (src || !thumbnailKey) return;
    let active = true;
    loadThumbnail(id, thumbnailKey).then(image => {
      if (active) setStored(image);
    });
    return () => { active = false; };
  }, [id, thumbnailKey, src]);

  const image = src ?? stored;
  return image ? <img src={image} alt="" loading="lazy" onError={() => setStored(undefined)} /> : fallback;
}
