'use client';

import { useContext } from 'react';
import { CurrentUserContext } from '@/components/layout/CurrentUserProvider';

/** Usuario autenticado, su rol y su organización (desde el layout privado). */
export function useCurrentUser() {
  const user = useContext(CurrentUserContext);
  if (!user) throw new Error('useCurrentUser debe usarse dentro de CurrentUserProvider');
  return user;
}
