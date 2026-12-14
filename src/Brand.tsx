import { House, Library, Plus } from "lucide-react";

export type StartView = "home" | "library";

type Props = {
  current?: StartView;
  onNavigate: (view: StartView) => void;
  onNew?: () => void;
};

export function MainNavigation({ current, onNavigate, onNew }: Props) {
  return (
    <>
      <button className="brand" onClick={() => onNavigate("home")} aria-label="Gridform home" title="Home">
        <img src="./gridform.svg" alt="" />
        <span>Gridform</span>
      </button>
      <div className="brand-divider" />
      <span className="product">Gridfinity Designer</span>
      <nav className="main-nav" aria-label="Main">
        <button aria-current={current === "home" ? "page" : undefined} onClick={() => onNavigate("home")}>
          <House size={16} />Home
        </button>
        <button aria-current={current === "library" ? "page" : undefined} onClick={() => onNavigate("library")}>
          <Library size={17} />Library
        </button>
        {onNew && <button title="New model" onClick={onNew}><Plus size={17} />New</button>}
      </nav>
    </>
  );
}
