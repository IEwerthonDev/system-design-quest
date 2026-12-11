// AD-144: escreve client/src/theme/palettes.css a partir de client/src/theme/palettes.ts.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { paletteCss } from '../client/src/theme/palettes';

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../client/src/theme/palettes.css');
writeFileSync(out, paletteCss());
console.log(`palettes.css: ${path.relative(process.cwd(), out)}`);
