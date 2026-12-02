// Placeholder mark in brand colours until the real logo file is supplied (drop it at public/logo.svg and swap here).
export function LogoMark({ size = 38 }: { size?: number }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true">
      <path d="M6 8h7v22h20v6H6z" fill="#7cc242" />
      <path d="M16 30c0-10 4-18 14-24-2 7-1 12-6 17-3 3-5 5-8 7z" fill="#e8641e" />
    </svg>
  );
}
