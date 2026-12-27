/** Two open curves, one for each side of a conversation, that make room for each other. */
export function Logo() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden>
      <rect width="64" height="64" rx="15" fill="#0d1b2e" />
      <path
        d="M44 17.5A18 18 0 1 0 44 46.5"
        fill="none"
        stroke="#5bd8d5"
        strokeWidth="7"
        strokeLinecap="round"
      />
      <path
        d="M31 25a8.6 8.6 0 1 1 0 14"
        fill="none"
        stroke="#ffc55c"
        strokeWidth="7"
        strokeLinecap="round"
      />
    </svg>
  );
}
