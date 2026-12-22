// Genera assets/site.css y assets/icons.js con solo lo que usa index.html.
// Ejecutar después de agregar clases de Tailwind o íconos nuevos a index.html:
//   cd tools && npm install && npm run build
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as lucide from 'lucide';
import { build } from 'esbuild';

const TOOLS = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(TOOLS, '..');
const INDEX = path.join(ROOT, 'index.html');
const ASSETS = path.join(ROOT, 'assets');
let html = readFileSync(INDEX, 'utf8');
mkdirSync(ASSETS, { recursive: true });

// Estilos
const tailwind = createRequire(import.meta.url).resolve('tailwindcss/lib/cli.js');
execFileSync(process.execPath, [tailwind, '-c', 'tailwind.config.cjs', '-i', 'site.css', '-o', path.join(ASSETS, 'site.css'), '--minify'], { cwd: TOOLS, stdio: 'inherit' });

// Íconos: los escritos directamente y los que se eligen dentro de ${...}
const toPascal = name => name.replace(/(^|-)([a-z0-9])/g, (_, __, c) => c.toUpperCase());
const direct = [...html.matchAll(/data-lucide="([a-z0-9-]+)"/g)].map(m => m[1]);
const quoted = [...html.matchAll(/'([a-z][a-z0-9-]*)'/g)].map(m => m[1]);
const missing = [...new Set(direct)].filter(n => !lucide[toPascal(n)]);
if (missing.length) throw new Error('Íconos que no existen en lucide: ' + missing.join(', '));
const names = [...new Set([...direct, ...quoted])].map(toPascal).filter(n => Array.isArray(lucide[n])).sort();
await build({
  stdin: {
    contents: `import { createIcons, ${names.join(', ')} } from 'lucide';
      const icons = { ${names.join(', ')} };
      window.lucide = { createIcons: (options = {}) => createIcons({ icons, ...options }) };`,
    resolveDir: TOOLS
  },
  bundle: true, minify: true, format: 'iife', legalComments: 'inline', outfile: path.join(ASSETS, 'icons.js')
});

// La versión en la dirección obliga al navegador a bajar el archivo cuando cambia
for (const file of ['site.css', 'icons.js']) {
  const hash = createHash('sha256').update(readFileSync(path.join(ASSETS, file))).digest('hex').slice(0, 10);
  const ref = new RegExp(`/assets/${file.replace('.', '\\.')}(\\?v=[a-f0-9]+)?`, 'g');
  if (!ref.test(html)) throw new Error(`index.html no usa /assets/${file}`);
  html = html.replace(ref, `/assets/${file}?v=${hash}`);
}
writeFileSync(INDEX, html);
console.log(`Listo: ${names.length} íconos.`);
