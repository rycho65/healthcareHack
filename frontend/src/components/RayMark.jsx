/*
 * FILE DESCRIPTION
 * RayMark is the animated face of Ray, the Relay assistant. Ray is a
 * small character: a blue heart with two white eyes. The heart beats,
 * and how it beats shows what Ray is doing. The component is one SVG
 * with no dependencies besides React and its own stylesheet, so it can
 * be dropped into any chat header, launcher button or message row.
 *
 * FUNCTION DICTIONARY
 * RayMark({ state, size, className })
 *   state: 'idle' | 'listening' | 'responding'  (default 'idle')
 *     idle        a slow, calm heartbeat and a blink now and then
 *     listening   the eyes widen and heart-shaped rings pulse outward
 *                 (use while the person is typing)
 *     responding  a quicker heartbeat, the eyes glance side to side and
 *                 an orange heartbeat trace runs across the heart
 *                 (use while waiting for the model's answer)
 *   size: width and height in pixels (default 32)
 *   className: extra classes for the <svg>
 * RAY_NAME
 *   The assistant's display name, kept in one place.
 *
 * USAGE
 *   import RayMark, { RAY_NAME } from '../components/RayMark.jsx';
 *   <RayMark state={loading ? 'responding' : input ? 'listening' : 'idle'} />
 */
import './RayMark.css';

export const RAY_NAME = 'Ray';

const STATES = ['idle', 'listening', 'responding'];

// The outline of the heart, used for the body and for the two rings.
const HEART = 'M32 55 C10 41 6 27 13 18 C19 11 28 13 32 21 C36 13 45 11 51 18 C58 27 54 41 32 55 Z';
// The heartbeat trace under the eyes.
const TRACE = 'M21.5 43.5 H27 L29.5 40 L32 47.5 L34.5 40.5 L36 43.5 H42.5';

export default function RayMark({ state = 'idle', size = 32, className = '' }) {
  // Fall back to idle so a typo in the caller never leaves the icon frozen.
  const mode = STATES.includes(state) ? state : 'idle';

  return (
    <svg
      width={size}
      height={size}
      viewBox="3 4 58 58"
      role="img"
      aria-label={RAY_NAME + ', ' + mode}
      className={'ray-mark ray-' + mode + ' ' + className}
    >
      {/* Two rings that pulse outward while listening. Hidden otherwise. */}
      <path className="ray-ring" d={HEART} fill="none" stroke="#E8590C" strokeWidth="1.8" />
      <path className="ray-ring ray-ring-2" d={HEART} fill="none" stroke="#E8590C" strokeWidth="1.8" />
      {/* The heart. */}
      <path className="ray-heart" d={HEART} fill="#1B4DE4" />
      {/* The eyes. One group so both move together. */}
      <g className="ray-eyes">
        <rect x="25" y="26" width="4.5" height="10.5" rx="2.25" fill="#FFFFFF" />
        <rect x="34.5" y="26" width="4.5" height="10.5" rx="2.25" fill="#FFFFFF" />
      </g>
      {/* The heartbeat trace: a faint line with an orange pulse running
          along it. Shown only while responding. */}
      <path className="ray-trace-base" d={TRACE} fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <path className="ray-trace" d={TRACE} fill="none" stroke="#E8590C" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
