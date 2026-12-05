import { useEffect, useRef } from 'react';

// The one pop-up used across the app. It is open for as long as it is rendered.
// Closes with the Close button, the Esc key or a click outside.
// `width` is a Tailwind max-width class, for pop-ups that need more room.
export default function Modal({ title, onClose, width = 'max-w-[640px]', children }) {
  const ref = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={() => { if (!ref.current?.open) onClose(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
      className={'sheet m-auto max-h-[90vh] w-[calc(100%-32px)] overflow-y-auto text-ink backdrop:bg-ink/40 ' + width}
    >
      <div className="px-6 pt-5 pb-7 md:px-9">
        <div className="flex items-center justify-between gap-4 border-b border-line pb-3">
          <h2 className="text-lead font-semibold">{title}</h2>
          <button type="button" className="link" onClick={onClose}>Close</button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
