// Five-star rating. Click a star to choose it. With `halves` on (the
// default), clicking the same star again drops it to a half (4 -> 3.5), and
// once more brings it back. Pass halves={false} for whole stars only.
// `min` is the lowest rating allowed: with min={1}, a second click on the
// first star leaves it at 1 instead of going to a half star.
const STAR = 'M12 2.5l2.94 5.96 6.58.96-4.76 4.64 1.12 6.55L12 17.52l-5.88 3.09 1.12-6.55L2.48 9.42l6.58-.96z';

function Star({ fill }) {
  const size = 36;
  return (
    <span className="relative block" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <path d={STAR} fill="#fff" stroke="#B9BEC6" strokeWidth="1.2" strokeLinejoin="round" />
      </svg>
      <span className="absolute top-0 left-0 overflow-hidden" style={{ width: size * fill, height: size }}>
        <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
          <path d={STAR} fill="#E8590C" stroke="#E8590C" strokeWidth="1.2" strokeLinejoin="round" />
        </svg>
      </span>
    </span>
  );
}

export default function Stars({ value, onChange, label = 'Rating', halves = true, min = 0.5 }) {
  const canHalve = (k) => halves && value === k && k - 0.5 >= min;
  const pick = (k) => onChange(canHalve(k) ? k - 0.5 : k);
  return (
    <div className="flex items-center justify-between">
      <div role="group" aria-label={label + ', 1 to 5 stars'} className="flex gap-0.5">
        {[1, 2, 3, 4, 5].map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => pick(k)}
            aria-label={k + (k === 1 ? ' star' : ' stars') + (canHalve(k) ? ', press again for ' + (k - 0.5) : '')}
            aria-pressed={value === k}
            className="flex size-11 items-center justify-center rounded-lg"
          >
            <Star fill={value == null ? 0 : value >= k ? 1 : value >= k - 0.5 ? 0.5 : 0} />
          </button>
        ))}
      </div>
      <div className="wide text-h3 leading-none font-book" aria-live="polite">
        {value != null && (
          <>
            {value}
            <span className="text-small tracking-normal text-muted" style={{ fontStretch: '100%' }}> of 5</span>
          </>
        )}
      </div>
    </div>
  );
}
