import type { DeepBio } from './deepBio';

export interface MatchBioPreview {
  snippet: {
    childhood: string;
    careerHighlights: string;
    failures: string;
    knownFor: string;
    quotes: string;
  };
  blurbKo: string;
}

type MatchBio = DeepBio & {
  capitalOrigin?: { descriptionKo?: string; explanationKo?: string };
  childhood: (NonNullable<DeepBio['childhood']> & {
    summaryKo?: string;
    capitalTypeKo?: string;
  }) | null;
};

function clipBlurb(text: string): string {
  return text.length > 320 ? `${text.slice(0, 318).trimEnd()}…` : text;
}

function withEndPunctuation(text: string): string {
  return /[.!?。]$/.test(text) ? text : `${text}.`;
}

function buildBlurbKo(bio: MatchBio): string {
  const capital = (bio.capitalOrigin?.descriptionKo ?? bio.capitalOrigin?.explanationKo)?.trim() ?? '';
  if (capital.length >= 50) return clipBlurb(capital);

  const childhood = bio.childhood?.summaryKo?.trim() ?? '';
  if (childhood.length >= 50) return clipBlurb(childhood);

  const events = (bio.careerTimeline ?? []).slice(0, 4).flatMap(({ year, eventKo }) => {
    const text = eventKo?.trim();
    if (!text) return [];
    const yearLabel = typeof year === 'number' ? `${year}년 ` : '';
    return [`${yearLabel}${withEndPunctuation(text)}`];
  });
  if (events.length >= 2) {
    const lead = capital ? `${withEndPunctuation(capital)} ` : '';
    return clipBlurb(lead + events.join(' '));
  }

  return clipBlurb(capital || bio.childhood?.earlyLifeKo?.trim() || bio.childhood?.capitalTypeKo?.trim() || '');
}

/** Project only the blurb and supporting facts consumed by the Match results. */
export function buildMatchBioPreview(raw: string, isV2: boolean): MatchBioPreview {
  const bio = JSON.parse(raw) as MatchBio;
  const firstQuote = bio.quotes?.[0];
  const quote = firstQuote?.textKo || firstQuote?.text || '';
  return {
    snippet: {
      childhood: bio.childhood?.earlyLifeKo || bio.childhood?.earlyLife || '',
      careerHighlights: (bio.careerTimeline ?? [])
        .filter(({ eventKo, event }) => eventKo || event)
        .slice(0, 3)
        .map(({ year, eventKo, event }) => `${year}: ${eventKo || event}`)
        .join('. '),
      failures: (bio.failures ?? [])
        .slice(0, 2)
        .map(({ descriptionKo, description }) => descriptionKo || description || '')
        .join('. '),
      knownFor: bio.personalTraits?.knownForKo || bio.personalTraits?.knownFor || '',
      quotes: quote ? `"${quote}"` : '',
    },
    blurbKo: isV2 ? buildBlurbKo(bio) : '',
  };
}

const previews = new Map<string, Promise<MatchBioPreview | null>>();

export function fetchMatchBioPreview(personId: string): Promise<MatchBioPreview | null> {
  const existing = previews.get(personId);
  if (existing) return existing;

  const request = fetch(`/api/deep-bio/${encodeURIComponent(personId)}?preview=match`)
    .then((response) => (response.ok ? response.json() as Promise<MatchBioPreview> : null))
    .catch(() => null)
    .then((preview) => {
      if (!preview) previews.delete(personId);
      return preview;
    });
  previews.set(personId, request);
  return request;
}
