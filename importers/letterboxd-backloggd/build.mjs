// Puts import.js inside page.html, so import.html opens with a double click.
import { readFile, writeFile } from 'node:fs/promises';
const at = (n) => new URL(n, import.meta.url);
const code = (await readFile(at('import.js'), 'utf8')).replace(/^export /gm, '');
await writeFile(at('import.html'), (await readFile(at('page.html'), 'utf8')).replace('/*IMPORT*/', () => code));
