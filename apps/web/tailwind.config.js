/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './lib/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        background: '#ffffff',
        border: '#e2e8f0',
        foreground: '#0f172a',
        primary: {
          DEFAULT: '#2563eb', // Blue-600 (functional element accent: primary buttons, active links)
          hover: '#1d4ed8',   // Blue-700
          light: '#eff6ff',   // Blue-50
          dark: '#1e40af',    // Blue-800
        },
        status: {
          valid: '#16a34a',        // Green-600 (valid)
          validBg: '#f0fdf4',      // Green-50
          validBorder: '#bbf7d0',  // Green-200
          invalid: '#dc2626',      // Red-600 (invalid)
          invalidBg: '#fef2f2',    // Red-50
          invalidBorder: '#fecaca',// Red-200
          conflict: '#dc2626',     // Red-600 (conflicts)
          conflictBg: '#fef2f2',   // Red-50
          conflictBorder: '#fecaca',
          suspicious: '#d97706',   // Amber-600 (suspicious)
          suspiciousBg: '#fffbeb', // Amber-50
          suspiciousBorder: '#fde68a',
        },
      },
      fontFamily: {
        mono: [
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Monaco',
          'Consolas',
          '"Liberation Mono"',
          '"Courier New"',
          'monospace',
        ],
      },
    },
  },
  plugins: [],
};
