export type CheonGan = '갑' | '을' | '병' | '정' | '무' | '기' | '경' | '신' | '임' | '계';
export type JiJi = '자' | '축' | '인' | '묘' | '진' | '사' | '오' | '미' | '신' | '유' | '술' | '해';
export type OHaeng = '목' | '화' | '토' | '금' | '수';
export type EumYang = '양' | '음';

export type SipSin =
  | '비견' | '겁재'
  | '식신' | '상관'
  | '편인' | '정인'
  | '편재' | '정재'
  | '편관' | '정관';

export type GyeokGuk =
  | '정관격' | '편관격'
  | '정재격' | '편재격'
  | '식신격' | '상관격'
  | '정인격' | '편인격'
  | '건록격' | '양인격';

export interface Ju {
  stem: CheonGan;
  branch: JiJi;
}

export interface Saju {
  year: Ju;
  month: Ju;
  day: Ju;
  hour: Ju | null;
}

export interface SajuResult {
  saju: Saju;
  gyeokguk: GyeokGuk;
  ilju: string;
  wolji: JiJi;
}

export interface MobilePersonListItem {
  id: string;
  name: string;
  company: string | null;
  photoUrl?: string | null;
  ilju: string;
}

export interface MobilePersonProfile extends MobilePersonListItem {
  birthday: string;
  birthplace?: string;
  photoCredit?: {
    text: string;
    url: string;
    license?: { text: string; url: string };
    cropped?: boolean;
  };
  bio: string;
  life?: string | null;
  timeline?: { year: string; event: string }[];
  daewoon?: {
    isForward: boolean;
    startAge: number;
    periods: { startAge: number; startYear: number; stem: CheonGan; branch: JiJi }[];
  };
  saju: Saju & { hour: null };
}

export interface MobilePeopleResponse {
  people: MobilePersonListItem[];
  nextPage: number | null;
  sectionTitle?: string;
  total?: number;
}

export type MobilePeopleFilterKey = 'nationality' | 'industry' | 'wealthOrigin' | 'gender' | 'ilgan' | 'ilju' | 'missingOhaeng';

export type MobilePeopleFilters = Partial<Record<MobilePeopleFilterKey, string>>;

export interface MobilePeopleFiltersResponse {
  groups: { key: MobilePeopleFilterKey; label: string; options: { value: string; label: string }[] }[];
}

export interface MobilePeopleSection {
  id: string;
  title: string;
  description: string;
  people: MobilePersonListItem[];
  total: number;
  hasMore: boolean;
}

export interface MobilePeopleSectionsResponse {
  sections: MobilePeopleSection[];
}

export interface MobilePersonResponse {
  date: string;
  person: MobilePersonProfile;
}

export interface DailyBirthdayResponse {
  date: string;
  refreshAt: string;
  person: MobilePersonProfile | null;
}

export type Gender = 'M' | 'F';

export interface Person {
  id: string;
  name: string;
  nameKo?: string;
  birthday: string; // YYYY-MM-DD
  netWorth: number; // in billions USD
  nationality: string;
  industry: string;
  photoUrl: string;
  gender: Gender;
  source?: string; // Forbes "source of wealth" — sometimes a company, often an industry tag.
  company?: string; // Best-guess primary company name, extracted from bio when source is industry-y.
  companyKo?: string; // Korean company name(s), comma-separated. Cleaner than `source`/`industry` for UI. Set for ~340 rows where `source` was a category word; absent otherwise (callers should fall back to `industry`).
  bio?: string; // One-sentence neutral summary of who they are and how they made their fortune
  bioKo?: string; // Korean translation of `bio`. Populated by scripts/translate-bios.ts.
  wealthOrigin?: 'self-made' | 'inherited' | 'mixed'; // mixed = inherited a business and substantially grew it
  deathDate?: string; // YYYY-MM-DD, for deceased persons
  /** True when netWorth is an unofficial press estimate (e.g. for celebrities not on Forbes). */
  netWorthEstimated?: boolean;
  /**
   * Other Korean spellings the person is searched under, e.g. the press
   * writes "아르테 모레노" while Forbes' transliteration is "아르투로 모레노".
   * Used for <title>/description/keywords, JSON-LD alternateName and site
   * search, so a news-driven query on the press spelling still lands here.
   */
  aliasesKo?: string[];
  /**
   * The name as Korean press and searchers write it — "테일러 스위프트",
   * not the full legal "테일러 앨리슨 스위프트" in `nameKo`. Set only where
   * the two differ (from private-data/common-names-ko.json, merged in by
   * enriched-server). Leads the profile <title> so it matches "[이름] 사주"
   * searches, and is also added to `aliasesKo` for site search.
   */
  commonNameKo?: string;
}

export interface EnrichedPerson extends Person {
  saju: SajuResult;
}
