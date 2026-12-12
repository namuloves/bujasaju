import type { CheonGan, JiJi, OHaeng } from '@bujasaju/saju/types';

export const STEM_HANJA: Record<CheonGan, string> = {
  갑: '甲', 을: '乙', 병: '丙', 정: '丁', 무: '戊',
  기: '己', 경: '庚', 신: '辛', 임: '壬', 계: '癸',
};

export const BRANCH_HANJA: Record<JiJi, string> = {
  자: '子', 축: '丑', 인: '寅', 묘: '卯', 진: '辰', 사: '巳',
  오: '午', 미: '未', 신: '申', 유: '酉', 술: '戌', 해: '亥',
};

// Leading swatches from the website's ColorPicker.DEFAULT_PALETTE.
export const ELEMENT_COLOR: Record<OHaeng, string> = {
  목: '#56BD7E',
  화: '#F88681',
  토: '#EEB059',
  금: '#B8B8B8',
  수: '#0087DB',
};
