// A row of text options. The chosen one gets a blue underline (no pills).
// options: [{ value, label }]
export default function Choice({ label, options, value, onChange, size = 'base', className = '' }) {
  const text = size === 'lead' ? 'text-lead h-10' : 'text-base h-[38px]';
  return (
    <div role="radiogroup" aria-label={label} className={'flex flex-wrap justify-center gap-x-5 ' + className}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={
              text + ' border-b-2 px-0.5 ' +
              (on ? 'border-brand font-semibold text-ink' : 'border-transparent text-muted hover:text-ink')
            }
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
