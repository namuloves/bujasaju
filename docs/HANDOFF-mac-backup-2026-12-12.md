# 맥 미커밋 작업 백업 (2026-12-12)

맥(`/Volumes/moona cloud/CODE/sajubuja`)에서 커밋하지 않은 작업을 그대로 옮긴 백업 브랜치예요.

- 기준 커밋: `8a689a6` (맥의 `quiz-gender-content-feedback` 브랜치, 2026-11-27)
- 이 브랜치는 main보다 51커밋 뒤에서 갈라져 있어요. main에 바로 합치지 말고, 필요한 부분만 골라서 옮겨야 해요.

## 들어 있는 것

- 모바일 앱: `apps/mobile/`, `packages/saju/`, `src/app/api/mobile/`, `src/lib/data/mobile-*.ts`, `scripts/build-mobile-ilju.mjs`
- 맥에서 고친 웹 코드 (프로필, browse-clean, 매치 결과 v2, 사주 라이브러리 등)
- `research-reports/profile-photo-rights.md`, `public/avatars/bernard-fraisse.jpg`, `public/avatars/profile-placeholder.png`, `public/fonts/NotoSansKR-Medium.ttf`

## 일부러 뺀 것

- `private-data/` 전체
  - 생일 52명 수정과 12/12 부자 수정은 이미 main에 있어요 (`84a5a42`, `e215c95`).
  - 맥의 사진 데이터는 3002~3013번이 다른 사람 사진(이수만, 유재석, 전지현, BTS 멤버)으로 잘못 들어가 있어서 넣지 않았어요.
  - 맥의 기본 아바타(`profile-placeholder.png`) 34명은 main의 일러스트 아바타(`public/avatars/b/`)가 더 최신이에요.
- `bujasaju-avatars/` (일러스트 원본 PNG 36장, 31MB): 맥에만 있어요. main에 안 올라간 4명(437, 2109, 2111, 3283)은 성별이 안 맞아서 보류한 거예요.
- `outputs_testdel_2`: 테스트용 빈 파일

## 맥에만 있던 새 사진 3명

main에는 사진이 없어요. 올릴 때 `private-data/billionaires.json`과 `enriched-billionaires.json`의 `photoUrl`에 넣으면 돼요.

| id | 이름 | photoUrl | 비고 |
|---|---|---|---|
| 940 | Bernard Fraisse | `/avatars/bernard-fraisse.jpg` | CC BY 라이선스라 화면에 출처 표시가 필요해요 |
| 1925 | Andy Konwinski | `https://upload.wikimedia.org/wikipedia/commons/thumb/e/e5/Andy_Konwinski.jpg/330px-Andy_Konwinski.jpg` | |
| 2263 | Luis Riu | `https://upload.wikimedia.org/wikipedia/commons/thumb/8/86/Luis_Riu_Guell.jpg/500px-Luis_Riu_Guell.jpg` | |
