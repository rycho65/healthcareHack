// Round portrait. Portraits in this project are illustrated stand-ins.
export default function Avatar({ src, alt = '', size = 40, className = '', style }) {
  return (
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      className={'flex-none rounded-full ' + className}
      style={{ width: size, height: size, ...style }}
    />
  );
}

// Patients have no photo on file, so they show as initials.
export function Initials({ text, size = 28, className = '' }) {
  return (
    <span
      className={'flex flex-none items-center justify-center rounded-full bg-[#d9dce1] font-semibold ' + className}
      style={{ width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.4)) }}
    >
      {text}
    </span>
  );
}
