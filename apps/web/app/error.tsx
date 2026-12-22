'use client';

export default function PageError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div role="alert" className="sheet p-8 text-center">
      <h1>Something broke on this screen</h1>
      <p className="mt-2 text-muted">Any report you were writing is saved on this phone.</p>
      <button type="button" onClick={reset} className="btn-primary mt-4">
        Try again
      </button>
    </div>
  );
}
