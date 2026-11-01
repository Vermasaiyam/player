/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  /**
   * SOLID COLOURS AS PLAIN HEX, NOT `rgb(r g b / var(--tw-bg-opacity))`.
   *
   * With these on, Tailwind writes every solid colour through a CSS variable
   * inside a space-separated `rgb()` — modern syntax that a television
   * browser can be years behind on. A set that cannot parse it drops the
   * declaration, which takes the page's own background with it: the page
   * falls back to white, and every surface drawn as 6% white — the artist
   * row, the song rows, the mixes, the shelves, the button under the quote —
   * turns into white on white, with the buttons invisible. Reported from a
   * TV, and it is the one thing that would do all of that at once.
   *
   * Off, `bg-ink-900` is simply `#07070a`, which has worked everywhere since
   * CSS existed. Nothing is lost: the `*-opacity-*` utilities these plugins
   * provide are used nowhere in this codebase (checked), and `bg-white/[.06]`
   * still works — slash opacity is a different mechanism, and it already
   * compiles to `hsla()`.
   */
  corePlugins: {
    backgroundOpacity: false,
    textOpacity: false,
    borderOpacity: false,
    ringOpacity: false,
    divideOpacity: false,
    placeholderOpacity: false,
  },
  theme: {
    extend: {
      // The desktop APP only — the site installed as a PWA (its own window, no
      // browser around it). A wide browser tab keeps the ordinary page.
      screens: {
        desk: { raw: '(display-mode: standalone) and (min-width: 1024px)' },
        wide: { raw: '(display-mode: standalone) and (min-width: 1280px)' },
        wide2: { raw: '(display-mode: standalone) and (min-width: 1536px)' },
      },
      colors: {
        ink: {
          900: '#07070A',
          800: '#0B0C10',
          700: '#12141A',
          600: '#1A1D25',
        },
        cream: {
          50: '#F7F3EA',
          200: '#E4DCCB',
          400: '#A9A296',
          600: '#6B665D',
        },
        gold: {
          300: '#E7C982',
          400: '#D4AF61',
          500: '#C8A24A',
        },
      },
      fontFamily: {
        display: ['var(--font-display)', 'ui-serif', 'Georgia', 'serif'],
        sans: ['var(--font-sans)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        lift: '0 24px 80px -24px rgba(0,0,0,0.85)',
        art: '0 32px 90px -30px rgba(0,0,0,0.95)',
        halo: '0 0 0 1px rgba(255,255,255,0.06), 0 20px 60px -20px rgba(0,0,0,0.8)',
      },
      animation: {
        drift: 'drift 26s ease-in-out infinite alternate',
        'drift-slow': 'drift 38s ease-in-out infinite alternate-reverse',
        'fade-up': 'fadeUp 0.5s cubic-bezier(0.22,1,0.36,1) both',
        // Slower and softer than fade-up: this one runs every few seconds on
        // its own, and anything sharper turns into a twitch in the corner of
        // the eye. Reduced motion kills it in globals.css like everything else.
        'quote-in': 'quoteIn 0.9s cubic-bezier(0.22,1,0.36,1) both',
        spin_slow: 'spin 9s linear infinite',
      },
      keyframes: {
        drift: {
          '0%': { transform: 'translate3d(-6%, -4%, 0) scale(1)' },
          '100%': { transform: 'translate3d(6%, 5%, 0) scale(1.18)' },
        },
        fadeUp: {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        quoteIn: {
          '0%': { opacity: '0', transform: 'translateY(8px)', filter: 'blur(3px)' },
          '60%': { opacity: '1', filter: 'blur(0)' },
          '100%': { opacity: '1', transform: 'translateY(0)', filter: 'blur(0)' },
        },
      },
    },
  },
  plugins: [],
};
