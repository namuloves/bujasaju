'use client';

import { useEffect, useState } from 'react';
import { openDeepBio, type DeepBioAccess } from '@/lib/deepBio';

type ProfileBioState = DeepBioAccess | { status: 'loading' | 'error' };

/** Use from a profile keyed by personId so each reading has its own state. */
export function useProfileBio(personId: string) {
  const [state, setState] = useState<ProfileBioState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    openDeepBio(personId)
      .then((result) => {
        if (active) setState(result);
      })
      .catch(() => {
        if (active) setState({ status: 'error' });
      });
    return () => { active = false; };
  }, [personId, attempt]);

  function retry() {
    setState({ status: 'loading' });
    setAttempt((previous) => previous + 1);
  }

  async function loadUnlockedBio() {
    const result = await openDeepBio(personId);
    if (result.status !== 'full') throw new Error('Could not load unlocked profile');
    setState(result);
  }

  return { state, retry, loadUnlockedBio };
}
