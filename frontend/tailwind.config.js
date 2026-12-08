/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'ui-sans-serif', 'system-ui', '-apple-system', '"Segoe UI"', 'Roboto', 'sans-serif'],
      },
      colors: {
        // Deep pine teal: calm, trustworthy primary
        brand: {
          50: '#effaf7',
          100: '#d7f2ea',
          200: '#b0e4d5',
          300: '#7fcfbb',
          400: '#4db39e',
          500: '#2b9784',
          600: '#1e7a6b',
          700: '#1a6258',
          800: '#184f48',
          900: '#16423c',
          950: '#0b2724',
        },
        // Warm coral: friendly highlights and calls for attention
        accent: {
          50: '#fff5f0',
          100: '#ffe6da',
          200: '#ffc9b1',
          300: '#ffa47f',
          400: '#fb7f52',
          500: '#f2643a',
          600: '#dc4a24',
          700: '#b6391c',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgba(41, 37, 36, 0.04), 0 1px 3px rgba(41, 37, 36, 0.06)',
        lift: '0 4px 12px -2px rgba(41, 37, 36, 0.08), 0 2px 4px -2px rgba(41, 37, 36, 0.05)',
      },
    },
  },
  plugins: [],
}
