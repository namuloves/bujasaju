import { mkdir, readFile, writeFile } from 'node:fs/promises';

const source = new URL('../public/saju-data/ilju-summary.json', import.meta.url);
const output = new URL('../apps/mobile/data/', import.meta.url);
const entries = Object.entries(JSON.parse(await readFile(source, 'utf8')));
const readings = Object.fromEntries(entries.map(([ilju, entry]) => [ilju, entry.한줄요약]));

if (entries.length !== 60 || Object.values(readings).some((line) => typeof line !== 'string' || !line.trim())) {
  throw new Error('Expected 60 nonempty 일주 summaries.');
}

await mkdir(output, { recursive: true });
await writeFile(new URL('ilju-one-lines.json', output), `${JSON.stringify(readings, null, 2)}\n`);
