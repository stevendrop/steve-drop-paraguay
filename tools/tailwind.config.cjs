const path = require('path');

module.exports = {
  content: [path.join(__dirname, '..', 'index.html')],
  // La cantidad de columnas se arma en el código según los planes activos
  safelist: ['md:grid-cols-1', 'md:grid-cols-2', 'md:grid-cols-3'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: { brand: { DEFAULT: '#38bdf8', light: '#60a5fa', dark: '#0284c7' } },
      fontFamily: {
        sans: ['Plus Jakarta Sans', 'sans-serif'],
        heading: ['Plus Jakarta Sans', 'sans-serif'],
        serif: ['Playfair Display', 'serif']
      }
    }
  }
};
