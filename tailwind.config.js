import colors from 'tailwindcss/colors';
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Markenfarbe Lila. Kräftig (600) nur für Aktionen und Eigenes.
        indigo: {
          50: '#F1F0FC', 100: '#E3E1F9', 200: '#CBC7F3', 300: '#B3ADEC', 400: '#9C94E4', 500: '#5A50D0',
          600: '#3A32A0', 700: '#2F2886', 800: '#251F6B', 900: '#1F1B57', 950: '#141138'
        },
        // Beerenton für Löschen, Stornieren und Fehler
        red: {
          50: '#FDF2F5', 100: '#F9DEE7', 200: '#F2BFCE', 300: '#E796AF', 400: '#E07F9D', 500: '#C4456F',
          600: '#A62E58', 700: '#8A2448', 800: '#6E1C3A', 900: '#52152B', 950: '#330C1A'
        },
        // Warten und Warnen überall im selben Bernstein, Hinweise im Lila der App
        yellow: colors.amber,
        orange: colors.amber,
        // Neutrale Töne mit einem Hauch Lila, passend zur Markenfarbe
        gray: {
          50: '#F9F9FC', 100: '#F4F4F8', 200: '#DFDEEA', 300: '#C9C8D8', 400: '#A3A2B8', 500: '#69687F',
          600: '#5A5972', 700: '#35344C', 800: '#1F1E33', 900: '#131224', 950: '#0C0B18'
        }
      },
      fontFamily: {
        heading: ['"Schibsted Grotesk Variable"', 'ui-sans-serif', 'system-ui', 'sans-serif']
      },
      borderRadius: { md: '0.75rem', lg: '1rem', xl: '1.25rem', '2xl': '1.5rem' },
      spacing: {
        // Höhe der unteren Navigation auf dem Handy, für alles, was darüber schweben muss
        nav: '5rem'
      },
      typography: {
        DEFAULT: {
          css: {
            maxWidth: 'none',
            code: {
              backgroundColor: 'rgb(var(--tw-prose-pre-bg))',
              padding: '0.25rem',
              borderRadius: '0.25rem',
              fontSize: '0.875em',
            },
            'code::before': {
              content: '""'
            },
            'code::after': {
              content: '""'
            },
            hr: {
              borderColor: 'rgb(var(--tw-prose-hr))',
              marginTop: '2em',
              marginBottom: '2em'
            }
          }
        }
      }
    }
  },
  plugins: [
    require('@tailwindcss/forms'),
    require('@tailwindcss/typography'),
  ],
};