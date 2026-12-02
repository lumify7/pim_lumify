'use client';

import Link from 'next/link';
import { useState } from 'react';
import { GROUP_URL, formatLimit, formatPrice, formatStorage, type PublicPlan } from '@/lib/publicSite';

/** Límites de un plan, en el orden en que se muestran. */
function Limits({ p }: { p: PublicPlan }) {
  return (
    <>
      <li>{formatLimit(p.max_users, 'usuario', 'usuarios')}</li>
      <li>{formatLimit(p.max_products, 'producto', 'productos')}</li>
      <li>{formatLimit(p.max_assets, 'asset', 'assets')} (imágenes, vídeos y documentos)</li>
      <li>{formatStorage(p.max_storage_mb)}</li>
    </>
  );
}

/**
 * Tarjetas de la página de precios.
 * · Planes de pago online: se eligen por periodicidad (mensual/anual).
 * · Planes a medida (contact_sales): muestran sus límites y llevan a hablar con ventas.
 */
export function PlansGrid({ plans }: { plans: PublicPlan[] }) {
  const paid = plans.filter((p) => p.price_cents > 0 && !p.contact_sales);
  const custom = plans.filter((p) => p.contact_sales);
  const trial = plans.find((p) => p.is_default && p.price_cents === 0 && !p.contact_sales);
  const intervals = Array.from(new Set(paid.map((p) => p.interval)));
  const [period, setPeriod] = useState(intervals.includes('month') ? 'month' : intervals[0] ?? 'month');
  const visible = paid.filter((p) => p.interval === period);
  const monthlyOf = (p: PublicPlan) => paid.find((m) => m.interval === 'month' && m.name === p.name);

  return (
    <>
      {intervals.length > 1 && (
        <div className="lp-toggle" role="group" aria-label="Periodicidad">
          <button type="button" aria-pressed={period === 'month'} onClick={() => setPeriod('month')}>Mensual</button>
          <button type="button" aria-pressed={period === 'year'} onClick={() => setPeriod('year')}>Anual</button>
        </div>
      )}
      <div className="lp-plans" style={{ textAlign: 'left' }}>
        {visible.map((p) => {
          const monthly = p.interval === 'year' ? monthlyOf(p) : null;
          const saving = monthly ? monthly.price_cents * 12 - p.price_cents : 0;
          return (
            <div className="lp-plan lp-plan-featured" key={p.code}>
              <span className="lp-plan-tag">Contratación online</span>
              <div className="lp-plan-name">{p.name}</div>
              <div className="lp-plan-desc">{p.description ?? ''}</div>
              <div className="lp-plan-price">
                <strong>{formatPrice(p.price_cents, p.currency)}</strong>
                <span>/{p.interval === 'year' ? 'año' : 'mes'} + IVA</span>
              </div>
              {saving > 0 && <div className="lp-plan-save">Ahorras {formatPrice(saving, p.currency)} al año</div>}
              <ul className="lp-checks">
                <Limits p={p} />
                <li>Todas las funciones del PIM</li>
                {trial?.trial_days ? <li>{trial.trial_days} días gratis: no se cobra nada hasta que termina</li> : null}
              </ul>
              <Link href={`/registro?plan=${encodeURIComponent(p.code)}`} className="lp-btn lp-btn-primary">
                {trial?.trial_days ? 'Empezar prueba gratis' : `Contratar ${p.name}`}
              </Link>
            </div>
          );
        })}

        {custom.map((p) => (
          <div className="lp-plan" key={p.code}>
            <span className="lp-plan-tag lp-plan-tag-muted">A medida</span>
            <div className="lp-plan-name">{p.name}</div>
            <div className="lp-plan-desc">{p.description ?? ''}</div>
            <div className="lp-plan-price"><strong className="lp-plan-price-custom">Consúltanos</strong></div>
            <ul className="lp-checks">
              <Limits p={p} />
              <li>Arquitectura y acompañamiento adaptados a tu volumen</li>
            </ul>
            <a href={`${GROUP_URL}/book`} className="lp-btn lp-btn-dark">Hablar con nosotros</a>
          </div>
        ))}

        {!paid.length && !custom.length && trial && (
          <div className="lp-plan">
            <div className="lp-plan-name">{trial.name}</div>
            <div className="lp-plan-desc">{trial.description ?? 'Prueba gratuita'}</div>
            <div className="lp-plan-price"><strong>0 €</strong><span>{trial.trial_days ? `durante ${trial.trial_days} días` : ''}</span></div>
            <ul className="lp-checks"><Limits p={trial} /></ul>
            <Link href="/registro" className="lp-btn lp-btn-primary">Empezar prueba gratis</Link>
          </div>
        )}
      </div>
    </>
  );
}
