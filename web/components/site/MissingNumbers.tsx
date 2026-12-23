/** Shown in place of a chart when the snapshot could not be loaded. */
export function MissingNumbers({ retry }: { retry: () => void }) {
  return (
    <div className="missing" role="alert">
      <p>Today’s numbers could not be loaded.</p>
      <button type="button" className="btn" onClick={retry}>
        Try again
      </button>
    </div>
  );
}
