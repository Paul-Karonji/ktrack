/** A signed tally sheet: ink on white, green for actions, colour otherwise only for status.
 *  Mint is the logo's green on dark backgrounds. */
module.exports = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#14213d',
        muted: '#4b5563',
        rule: '#d5d9e0',
        paper: '#f6f7f9',
        accent: { DEFAULT: '#0b5d4b', strong: '#084638', soft: '#e6f4ef' },
        mint: '#5fd0ae',
        danger: { DEFAULT: '#a1121f', soft: '#fdecee' },
        warn: { DEFAULT: '#7c4300', soft: '#fff3dc' },
        info: { DEFAULT: '#1e3a8a', soft: '#e9eefc' },
      },
      fontFamily: {
        sans: ['"Archivo Variable"', 'system-ui', '-apple-system', '"Segoe UI"', 'Roboto', 'Helvetica', 'Arial', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
