/** @type {import('postcss').Config} */
const config = {
  plugins: {
    '@tailwindcss/postcss': {},
    './lib/postcss-fix-generated-css.cjs': {},
  },
}
export default config
