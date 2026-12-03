// The Agastya mark: a drafting compass that reads as an "A". It takes the colour of the text around it, so on the accent-filled tile it
// follows the theme and the accent colour the administrator chose. The same drawing, on the default blue, is the favicon (index.html)
// and the Windows icon (packaging/assets/agastya.svg): change all three together.

export function BrandMark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="17 10 222 232" fill="currentColor" aria-hidden="true" focusable="false">
      <rect x="116" y="12" width="24" height="32" rx="10" />
      <path d="M128 34a34 34 0 1 1 0 68a34 34 0 1 1 0-68ZM128 55a13 13 0 1 0 0 26a13 13 0 1 0 0-26Z" />
      <path d="M101 84L128 90L155 84L208 188L211 237L172 205L128 110L84 205L45 237L48 188Z" />
      <path d="M82 150Q128 182 174 150" fill="none" stroke="currentColor" strokeWidth="18" strokeLinecap="round" />
    </svg>
  );
}
