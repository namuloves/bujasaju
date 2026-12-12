import { validateBirthDate, type DailyBirthdayResponse } from '@bujasaju/saju';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { API_BASE } from './mobile-api';

type DailyState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; response: DailyBirthdayResponse };

const DailyContext = createContext<{ state: DailyState; refresh: () => Promise<void> } | null>(null);

export function todayInKorea(): string {
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function koreanDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return `${year}년 ${month}월 ${day}일`;
}

export function DailyBirthdayProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DailyState>({ status: 'loading' });
  const activeRequest = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    if (activeRequest.current) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setState({ status: 'loading' });
    const timeout = setTimeout(() => controller.abort(), 12_000);

    try {
      const response = await fetch(`${API_BASE}/api/mobile/today`, { signal: controller.signal });
      if (!response.ok) throw new Error('Daily birthday request failed');
      const daily = (await response.json()) as DailyBirthdayResponse;
      const expiresAt = Date.parse(daily?.refreshAt);
      if (
        !daily || !validateBirthDate(daily.date) || daily.person === undefined
        || !Number.isFinite(expiresAt) || expiresAt <= Date.now()
      ) {
        throw new Error('Invalid daily birthday response');
      }
      if (activeRequest.current === controller) setState({ status: 'ready', response: daily });
    } catch {
      if (activeRequest.current === controller) setState({ status: 'error' });
    } finally {
      clearTimeout(timeout);
      if (activeRequest.current === controller) activeRequest.current = null;
    }
  }, []);

  useEffect(() => {
    void refresh();
    return () => {
      activeRequest.current?.abort();
      activeRequest.current = null;
    };
  }, [refresh]);

  const expiresAt = state.status === 'ready' ? Date.parse(state.response.refreshAt) : null;
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active' && (expiresAt === null || expiresAt <= Date.now())) {
        void refresh();
      }
    });

    const timer = expiresAt === null ? undefined : setTimeout(() => {
      if (AppState.currentState === 'active' || AppState.currentState === null) void refresh();
    }, Math.max(250, expiresAt - Date.now() + 250));

    return () => {
      subscription.remove();
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [expiresAt, refresh]);

  return <DailyContext.Provider value={{ state, refresh }}>{children}</DailyContext.Provider>;
}

export function useDailyBirthday() {
  const context = useContext(DailyContext);
  if (!context) throw new Error('DailyBirthdayProvider is required');
  return context;
}
