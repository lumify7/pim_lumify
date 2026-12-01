import Link from 'next/link';
import { cn } from '@/lib/utils';

/** Pestañas compartidas por Atributos y Familias. */
export function AttributesNav({ active }: { active: 'atributos' | 'familias' }) {
  return (
    <div className="ie-tabs" style={{ marginBottom: 16 }}>
      <Link className={cn('ie-tab', active === 'atributos' && 'active')} href="/atributos">◈ Atributos</Link>
      <Link className={cn('ie-tab', active === 'familias' && 'active')} href="/atributos/familias">◆ Familias de producto</Link>
    </div>
  );
}
