import oneLines from '../../data/ilju-one-lines.json';

export function iljuSummary(ilju: string): string | undefined {
  return (oneLines as Readonly<Record<string, string>>)[ilju];
}
