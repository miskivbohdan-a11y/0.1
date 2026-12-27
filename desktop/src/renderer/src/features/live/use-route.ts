import { useEffect, useState } from 'react';
import type { Capability, CapabilityView, Mode, Route } from '@/lib/engine-types';
import { useApp } from '@/state/app-state';

/** Asks the engine which steps a language pair needs and whether each can run. */
export function useRoute(mode: Mode, spoken: string, sign: string | null) {
  const { api, models, languages } = useApp();
  const [route, setRoute] = useState<Route | null>(null);
  const installed = models.filter((m) => m.state === 'installed').length;

  // biome-ignore lint/correctness/useExhaustiveDependencies: new models or packs change the answer
  useEffect(() => {
    let current = true;
    api
      ?.route(mode, spoken, sign)
      .then((result) => current && setRoute(result))
      .catch(() => current && setRoute(null));
    return () => {
      current = false;
    };
  }, [api, mode, spoken, sign, installed, languages]);

  const stage = (capability: Capability): CapabilityView | undefined =>
    route?.stages.find((s) => s.capability === capability);
  return { route, stage };
}
