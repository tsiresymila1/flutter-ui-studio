/** The studio's mark: a phone with blocks being laid out, and the cursor that places them (also `src/app/icon.svg`, the favicon). */
export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg role="img" aria-label="Flutter UI Studio" width={size} height={size} viewBox="0 0 64 64">
      <defs>
        <linearGradient id="studio-logo-bg" x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#42A5F5" />
          <stop offset="1" stopColor="#1565C0" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill="url(#studio-logo-bg)" />
      <rect x="19" y="8" width="26" height="48" rx="6" fill="#FFFFFF" />
      <rect x="26" y="11.5" width="12" height="2.6" rx="1.3" fill="#1565C0" opacity=".28" />
      <rect x="23" y="19" width="18" height="7" rx="2" fill="#2196F3" />
      <rect x="23" y="29" width="8" height="8" rx="2" fill="#90CAF9" />
      <rect x="33" y="29" width="8" height="8" rx="2" fill="#90CAF9" />
      <rect x="23" y="40" width="12" height="3.2" rx="1.6" fill="#1565C0" opacity=".55" />
      <rect x="23" y="46" width="18" height="4" rx="2" fill="#1565C0" />
      <path d="M42.5 36.5v14.2l3.6-3.5 2.7 5.7 2.7-1.3-2.7-5.6h5z" fill="#FFFFFF" stroke="#0D47A1" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}
