import tailwindcssAnimate from 'tailwindcss-animate';

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        magizh: {
          50: '#F0FDF4',
          100: '#DCFCE7',
          200: '#BBF7D0',
          300: '#86EFAC',
          400: '#4ADE80',
          500: '#22C55E',
          600: '#16A34A',
          700: '#15803D',
          800: '#166534',
          900: '#14532D',
          950: '#052E16',
        },
        mgcoin: {
          50: '#FFF7ED',
          100: '#FFEDD5',
          200: '#FED7AA',
          300: '#FDBA74',
          400: '#FB923C',
          500: '#F97316',
          600: '#EA580C',
          700: '#C2410C',
          800: '#9A3412',
          900: '#7C2D12',
          950: '#431407',
        },
        cream: {
          50: '#FFFFFA',
          100: '#FDFBF7',
          200: '#FAF5EE',
          300: '#F3ECE0',
          400: '#E7DEC8',
        },
        darkbrown: {
          500: '#78350F',
          700: '#5A2508',
          800: '#451A03',
          900: '#38220F',
          950: '#241205',
        }
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        'soft': '0 2px 15px -3px rgba(0, 0, 0, 0.06), 0 4px 6px -2px rgba(0, 0, 0, 0.04)',
        'card': '0 4px 20px -2px rgba(22, 101, 52, 0.08)',
        'card-hover': '0 14px 32px -8px rgba(22, 101, 52, 0.16), 0 4px 12px -2px rgba(0, 0, 0, 0.05)',
        'fintech': '0 12px 28px -8px rgba(5, 46, 22, 0.24), inset 0 1px 0 0 rgba(255, 255, 255, 0.16)',
        'fintech-orange': '0 12px 28px -8px rgba(154, 52, 18, 0.30), inset 0 1px 0 0 rgba(255, 255, 255, 0.20)',
        'orange-glow': '0 4px 20px -2px rgba(194, 65, 12, 0.25)',
        'nav-glass': '0 8px 30px -12px rgba(56, 34, 15, 0.14)',
      },
      keyframes: {
        'shimmer-slide': {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(200%)' },
        },
        'float-slow': {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-4px)' },
        },
      },
      animation: {
        'shimmer-slide': 'shimmer-slide 2.8s ease-in-out infinite',
        'float-slow': 'float-slow 4s ease-in-out infinite',
      },
    },
  },
  plugins: [tailwindcssAnimate],
}
