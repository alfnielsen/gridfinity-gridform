export function Brand({ onHome }: { onHome: () => void }) {
  return (
    <>
      <button className="brand" onClick={onHome} aria-label="Gridform home" title="Home">
        <img src="./gridform.svg" alt="" />
        <span>Gridform</span>
      </button>
      <div className="brand-divider" />
      <span className="product">Gridfinity Designer</span>
    </>
  );
}
