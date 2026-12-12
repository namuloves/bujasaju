import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import CleanNav from '@/components/browse-clean/CleanNav';
import { ArrowRightIcon, ChevronRightIcon } from '@/components/browse-clean/NavigationIcons';
import { getAllEnrichedPeople } from '@/lib/data/enriched-server';

const DIRECTORY_PATH = '/browse-clean/all';
const PAGE_SIZE = 50;
const nameOrder = new Intl.Collator('ko-KR', { numeric: true });

type Props = {
  params: Promise<{ page?: string[] }>;
};

function getPageCount(peopleCount: number) {
  return Math.max(1, Math.ceil(peopleCount / PAGE_SIZE));
}

function getPageNumber(segments: string[] | undefined, pageCount: number) {
  if (!segments?.length) return 1;

  const [segment] = segments;
  const page = Number(segment);
  if (
    segments.length !== 1 ||
    !Number.isInteger(page) ||
    page < 2 ||
    page > pageCount ||
    String(page) !== segment
  ) {
    notFound();
  }

  return page;
}

function pageHref(page: number) {
  return page === 1 ? DIRECTORY_PATH : `${DIRECTORY_PATH}/${page}`;
}

export const dynamicParams = false;

export function generateStaticParams() {
  const pageCount = getPageCount(getAllEnrichedPeople().length);
  return Array.from({ length: pageCount }, (_, index) => ({
    page: index === 0 ? [] : [String(index + 1)],
  }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = getPageNumber((await params).page, getPageCount(getAllEnrichedPeople().length));

  return {
    title: page === 1 ? '전체 인물 목록 | 부자사주' : `전체 인물 목록 ${page}페이지 | 부자사주`,
    description: '부자사주에 등록된 인물의 프로필을 이름순으로 둘러보세요.',
    alternates: { canonical: pageHref(page) },
  };
}

export default async function PeopleDirectoryPage({ params }: Props) {
  const people = getAllEnrichedPeople();
  const pageCount = getPageCount(people.length);
  const page = getPageNumber((await params).page, pageCount);
  const start = (page - 1) * PAGE_SIZE;
  const pagePeople = people
    .map((person) => ({
      id: person.id,
      name: person.commonNameKo || person.nameKo || person.name,
      ilju: person.saju?.ilju,
    }))
    .sort((a, b) => nameOrder.compare(a.name, b.name) || nameOrder.compare(a.id, b.id))
    .slice(start, start + PAGE_SIZE);
  const pageNumbers = Array.from({ length: pageCount }, (_, index) => index + 1).filter(
    (number) => page === 1 || number === 1 || number === pageCount || Math.abs(number - page) <= 2,
  );

  return (
    <>
      <CleanNav />
      <main className="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
        <header className="border-b border-gray-200 pb-6">
          <Link href="/browse-clean" className="inline-flex items-center gap-2 py-1 text-sm text-gray-600 hover:text-gray-950">
            <ArrowRightIcon className="shrink-0 rotate-180" />
            둘러보기
          </Link>
          <h1 className="mt-3 text-3xl font-medium tracking-tight text-gray-950 sm:text-4xl">전체 인물 목록</h1>
          <p className="mt-2 text-sm tabular-nums text-gray-600">
            {people.length.toLocaleString('ko-KR')}명 · 이름순
          </p>
        </header>

        {pageCount > 1 && (
          <nav aria-label="인물 목록 페이지 이동" className="grid grid-cols-[1fr_auto_1fr] items-center border-b border-gray-200 py-1 text-sm">
            {page > 1 && (
              <Link href={pageHref(page - 1)} className="col-start-1 row-start-1 justify-self-start py-3 text-gray-700 hover:text-gray-950 hover:underline">
                이전 페이지
              </Link>
            )}
            <p className="col-start-2 row-start-1 py-3 tabular-nums text-gray-600">{page} / {pageCount} 페이지</p>
            {page < pageCount && (
              <Link href={pageHref(page + 1)} className="col-start-3 row-start-1 justify-self-end py-3 text-gray-700 hover:text-gray-950 hover:underline">
                다음 페이지
              </Link>
            )}
          </nav>
        )}

        <ul className="grid gap-x-8 sm:grid-cols-2">
          {pagePeople.map((person) => (
            <li key={person.id} className="min-w-0 border-b border-gray-100">
              <Link
                href={`/profile/${person.id}`}
                prefetch={false}
                className="group flex min-h-12 items-center gap-3 px-1 py-2 text-gray-900 hover:text-gray-950 focus-visible:outline-offset-2"
              >
                <span className="min-w-0 flex-1 break-words text-[15px] font-medium group-hover:underline group-focus-visible:underline">
                  {person.name}
                </span>
                {person.ilju && <span className="shrink-0 text-xs text-gray-600">{person.ilju} 일주</span>}
                <ChevronRightIcon className="shrink-0 text-gray-500 group-hover:text-gray-900 group-focus-visible:text-gray-900" />
              </Link>
            </li>
          ))}
        </ul>

        {pageCount > 1 && (
          <nav aria-label="인물 목록 페이지 번호" className="mt-8">
            <ul className="flex flex-wrap gap-1.5">
              {pageNumbers.map((number) => (
                <li key={number}>
                  {number === page ? (
                    <span aria-current="page" className="flex h-10 min-w-10 items-center justify-center rounded-md bg-gray-900 px-2 text-sm tabular-nums text-white">
                      {number}
                    </span>
                  ) : (
                    <Link
                      href={pageHref(number)}
                      prefetch={false}
                      aria-label={`${number}페이지`}
                      className="flex h-10 min-w-10 items-center justify-center rounded-md border border-gray-200 px-2 text-sm tabular-nums text-gray-700 hover:border-gray-400 hover:text-gray-950"
                    >
                      {number}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </nav>
        )}
      </main>
    </>
  );
}
