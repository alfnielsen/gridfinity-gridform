import { House, Library, Plus } from "lucide-react";
import { otherVersion, versions } from "./channel";

export type StartView = "home" | "library";

type Props = {
  current?: StartView;
  onNavigate: (view: StartView) => void;
  onNew?: () => void;
};

export function VersionSwitch({ canSwitchVersion }: { canSwitchVersion?: () => boolean }) {
  if (!otherVersion) return null;

  return (
    <nav className="version-switch" aria-label="Gridform version">
      {versions.map(version => version === otherVersion
        ? <a key={version.name} href={version.href} title={`Switch to ${version.name}`} onClick={event => {
            if (event.metaKey || event.ctrlKey || event.shiftKey) return;
            if (canSwitchVersion && !canSwitchVersion()) event.preventDefault();
          }}>{version.name}</a>
        : <span key={version.name} aria-current="true">{version.name}</span>
      )}
    </nav>
  );
}

export function MainNavigation({ current, onNavigate, onNew }: Props) {
  return (
    <>
      <button className="brand" onClick={() => onNavigate("home")} aria-label="Gridform home" title="Home">
        <img src="./gridform.svg" alt="" />
        <span>Gridform</span>
      </button>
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
