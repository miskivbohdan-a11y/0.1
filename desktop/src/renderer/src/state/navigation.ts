import { createContext, useContext } from 'react';
import type { LiveMode } from '@/features/live/live-page';

export type PageId =
  | 'dashboard'
  | 'live'
  | 'conversation'
  | 'languages'
  | 'history'
  | 'settings'
  | 'recording'
  | 'training';

export type Navigate = (page: PageId, options?: { liveMode?: LiveMode }) => void;

export const NavigationContext = createContext<Navigate>(() => {});
export const useNavigate = () => useContext(NavigationContext);
