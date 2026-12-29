/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        th: {
          bg: '#111214',
          surface: '#18191D',
          card: '#1D1E23',
          elevated: '#24262C',
          border: 'rgba(255, 255, 255, 0.08)',
          borderStrong: 'rgba(255, 255, 255, 0.14)',
          accent: '#EC4F28',
          pink: '#F04E6E',
          orange: '#F58529',
          teal: '#2DD4BF',
          gold: '#F5B841',
          muted: '#9CA3AF',
        },
      },
      backgroundImage: {
        'th-gradient': 'linear-gradient(95deg, #F04E6E 0%, #EC4F28 52%, #F58529 100%)',
        'th-gradient-hover': 'linear-gradient(95deg, #F45D7B 0%, #F25C36 52%, #F89640 100%)',
      },
      fontFamily: {
        sans: ['Inter', '"Noto Sans TC"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
    },
  },
  plugins: [],
};
