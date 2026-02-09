import resolve from '@rollup/plugin-node-resolve';
import terser from '@rollup/plugin-terser';

const production = !process.env.ROLLUP_WATCH;

export default [
  {
    input: 'src/content.js',
    output: {
      file: 'content.js',
      format: 'iife',
      sourcemap: production ? false : 'inline',
    },
    plugins: [
      resolve(),
      production && terser(),
    ],
  },
  {
    input: 'src/background.js',
    output: {
      file: 'background.js',
      format: 'iife',
      sourcemap: production ? false : 'inline',
    },
    plugins: [
      resolve(),
      production && terser(),
    ],
  },
];
