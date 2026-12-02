/**
 * Flutter UI Studio — new brand mark.
 * An abstract, interlocking "S" built from connected nodes: the visual editor's layers assembled into one shape.
 * Indigo → violet gradient on a deep ink tile. Same artwork is used for the favicon (src/app/icon.svg).
 */
export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg role="img" aria-label="Flutter UI Studio" width={size} height={size} viewBox="0 0 64 64" fill="none">
      <defs>
        <linearGradient id="studio-tile" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop stopColor="#3E32B8" />
          <stop offset="1" stopColor="#5B4AF7" />
        </linearGradient>
        <linearGradient id="studio-mark" x1="18" y1="16" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#C7BCFF" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="17" fill="url(#studio-tile)" />
      <path
        d="M44 18H27a9 9 0 0 0 0 18h10a9 9 0 0 1 0 18H20"
        stroke="url(#studio-mark)"
        strokeWidth="6.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="44" cy="18" r="4.5" fill="#FFFFFF" />
      <circle cx="20" cy="54" r="4.5" fill="#C7BCFF" />
      <circle cx="32" cy="27" r="3" fill="#A99BFF" />
    </svg>
  );
}
