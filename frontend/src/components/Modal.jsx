import { useEffect, useRef } from 'react';

// A pop-up window over the page. Built on the browser's <dialog> element, which
// keeps keyboard focus inside while open and closes on Escape.
//
//   open      show or hide it
//   onClose   called when the person closes it (X, Escape, or a click outside)
//   title     heading in the top bar; label is the small line above it
//   aside     optional content at the right of the top bar (e.g. step list)
//   width     a Tailwind max-width class
//
// The content is only rendered while open, so each opening starts fresh.
export default function Modal({ open, onClose, title, label, aside, width = 'max-w-[1200px]', children }) {
  const ref = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      // Escape fires "cancel"; let React state decide instead of the browser.
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      // A click whose target is the dialog itself landed on the dimmed backdrop.
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
      className={
        'm-auto max-h-[calc(100vh-2rem)] w-[calc(100%-2rem)] overflow-y-auto rounded-md bg-ground p-0 text-ink shadow-sheet backdrop:bg-ink/45 ' +
        width
      }
    >
      {open && (
        <>
          <div className="sticky top-0 z-10 flex items-center justify-between gap-6 border-b border-line bg-white px-6 py-4">
            <div className="min-w-0">
              {label && <div className="label">{label}</div>}
              <h2 className="text-lead font-semibold">{title}</h2>
            </div>
            <div className="flex items-center gap-6">
              {aside}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="flex size-10 items-center justify-center rounded-full text-muted hover:bg-ground hover:text-ink"
              >
                <svg width="14" height="14" viewBox="0 0 14 14" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
                  <path d="M1 1l12 12M13 1L1 13" />
                </svg>
              </button>
            </div>
          </div>
          <div className="py-6">{children}</div>
        </>
      )}
    </dialog>
  );
}
