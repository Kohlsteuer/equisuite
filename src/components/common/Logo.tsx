/** Logo der App. Gleiche Form in index.html (Ladebildschirm) und public/icons/logo.svg (Vorlage der App-Symbole). */
export const Logo = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 100 100" className={className} data-testid="logo" aria-hidden="true">
    <path fill="currentColor" fillRule="evenodd" d="M35 92C29 71 33 45 50 28L51 10C57 13 61 18 63 24C71 30 77 41 87 55C91 61 89 69 82 71C77 72.5 73 70 70 67C66 64 62 64 58 65C59 75 64 84 71 92ZM61.2 39a2.8 2.8 0 1 0 5.6 0a2.8 2.8 0 1 0-5.6 0Z" />
    <path fill="none" stroke="currentColor" strokeWidth="6.5" strokeLinecap="round" d="M41 23C25 39 19 63 24 89M28 24C14 39 8 60 12 80" />
  </svg>
);
