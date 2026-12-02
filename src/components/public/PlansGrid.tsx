'use client';

import Link from 'next/link';
import { useState } from 'react';
import { formatLimit, formatPrice, formatStorage, type PublicPlan } from '@/lib/publicSite';

/** Tarjetas de planes de la página de precios, con selector mensual/anual si hay de los dos. */
export function PlansGrid({ plans }: { plans: PublicPlan[] }) {
  const paid = plans.filter((p) => p.price_cents > 0);
  const trial = plans.find((p) => p.is_default && p.price_cents === 0);
  const intervals = Array.from(new Set(paid.map((p) => p.interval)));
  const [interval, setPeriod] = useState(intervals.includes('month') ? 'month' : intervals[0] ?? 'month');
  const visible = paid.filter((p) => p.interval === interval);
  // Destaca el plan intermedio cuando hay tres o más
  const featured = visible.length >= 3 ? visible[Math.floor(visible.length / 2)]?.code : null;

  return (
    <>
      {intervals.length > 1 && (
        <div className="lp-toggle" role="group" aria-label="Periodicidad">
          <button type="button" aria-pressed={interval === 'month'} onClick={() => setPeriod('month')}>Mensual</button>
          <button type="button" aria-pressed={interval === 'year'} onClick={() => setPeriod('year')}>Anual</button>
        </div>
      )}
      <div className="lp-plans" style={{ textAlign: 'left' }}>
        {trial && (
          <div className="lp-plan">
            <div className="lp-plan-name">{trial.name}</div>
            <div className="lp-plan-desc">{trial.description ?? 'Prueba gratuita'}</div>
            <div className="lp-plan-price"><strong>0 €</strong><span>{trial.trial_days ? `durante ${trial.trial_days} días` : ''}</span></div>
            <ul className="lp-checks">
              <li>Todas las funciones del PIM</li>
              <li>Sin tarjeta</li>
              <li>Importa tu catálogo y conecta tus canales</li>
            </ul>
            <Link href="/registro" className={`lp-btn ${paid.length ? 'lp-btn-ghost' : 'lp-btn-primary'}`}>Empezar prueba gratis</Link>
          </div>
        )}
        {visible.map((p) => (
          <div className={`lp-plan${p.code === featured ? ' lp-plan-featured' : ''}`} key={p.code}>
            {p.code === featured && <span className="lp-plan-tag">Más elegido</span>}
            <div className="lp-plan-name">{p.name}</div>
            <div className="lp-plan-desc">{p.description ?? ''}</div>
            <div className="lp-plan-price">
              <strong>{formatPrice(p.price_cents, p.currency)}</strong>
              <span>/{p.interval === 'year' ? 'año' : 'mes'}</span>
            </div>
            <ul className="lp-checks">
              <li>{formatLimit(p.max_users, 'usuario', 'usuarios')}</li>
              <li>{formatLimit(p.max_products, 'producto', 'productos')}</li>
              <li>{formatStorage(p.max_storage_mb)}</li>
              {p.trial_days > 0 && <li>{p.trial_days} días de prueba gratis</li>}
            </ul>
            <Link href={`/registro?plan=${encodeURIComponent(p.code)}`} className={`lp-btn ${p.code === featured ? 'lp-btn-primary' : 'lp-btn-dark'}`}>
              Empezar con {p.name}
            </Link>
          </div>
        ))}
        {!paid.length && (
          <div className="lp-plan" style={{ background: 'var(--lp-surface)' }}>
            <div className="lp-plan-name">Planes de pago</div>
            <div className="lp-plan-desc">Estamos ultimando los planes y sus precios.</div>
            <ul className="lp-checks">
              <li>Planes según usuarios, productos y almacenamiento</li>
              <li>Pago mensual o anual con tarjeta</li>
              <li>Cambia de plan cuando quieras</li>
            </ul>
            <Link href="/registro" className="lp-btn lp-btn-ghost">Empieza con la prueba</Link>
          </div>
        )}
      </div>
    </>
  );
}
