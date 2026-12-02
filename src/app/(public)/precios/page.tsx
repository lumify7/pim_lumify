import type { Metadata } from 'next';
import Link from 'next/link';
import { PlansGrid } from '@/components/public/PlansGrid';
import { FAQ, GROUP_URL, SITE_URL, getPublicPlans, trialDays } from '@/lib/publicSite';

export const revalidate = 300;

const TITLE = 'Precios de Lumify PIM · Planes de software PIM';
const DESCRIPTION =
  'Planes y precios de Lumify PIM, el software PIM para centralizar, enriquecer y publicar tu catálogo de producto. Empieza con una prueba gratuita: no se cobra nada hasta que termina.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: '/precios' },
  openGraph: { title: TITLE, description: DESCRIPTION, url: `${SITE_URL}/precios`, type: 'website' },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
};

export default async function PricingPage() {
  const plans = await getPublicPlans();
  const paid = plans.filter((p) => p.price_cents > 0 && !p.contact_sales);
  const days = trialDays(plans);

  const jsonLd = paid.length
    ? {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: 'Lumify PIM',
        description: DESCRIPTION,
        brand: { '@type': 'Brand', name: 'Lumify' },
        url: `${SITE_URL}/precios`,
        offers: paid.map((p) => ({
          '@type': 'Offer',
          name: `${p.name} ${p.interval === 'year' ? 'anual' : 'mensual'}`,
          price: (p.price_cents / 100).toFixed(2),
          valueAddedTaxIncluded: false,
          priceCurrency: p.currency,
          url: `${SITE_URL}/registro?plan=${encodeURIComponent(p.code)}`,
          availability: 'https://schema.org/InStock',
        })),
      }
    : null;
  const faq = FAQ.filter((f) => /probarlo|importar|canales/.test(f.q));

  return (
    <>
      {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />}

      <section className="lp-hero" style={{ paddingBottom: 72 }}>
        <div className="lp-wrap lp-center" style={{ position: 'relative' }}>
          <span className="lp-eyebrow">Precios</span>
          <h1>Un plan para cada tamaño de catálogo</h1>
          <p className="lp-lead">
            {days > 0
              ? `Empieza con ${days} días de prueba gratis y todas las funciones. No se cobra nada hasta que termina la prueba y puedes cancelar cuando quieras.`
              : 'Elige el plan que necesites y cámbialo cuando tu catálogo crezca.'}
          </p>
          <PlansGrid plans={plans} />
          <p className="lp-note">
            ¿Necesitas más usuarios, más productos o ayuda con la implantación?{' '}
            <a href={`${GROUP_URL}/book`} style={{ color: 'var(--lp-deep)', fontWeight: 600 }}>Habla con nosotros</a>.
          </p>
        </div>
      </section>

      <section className="lp-section lp-section-alt">
        <div className="lp-wrap lp-center">
          <h2>Todos los planes incluyen</h2>
          <div className="lp-grid lp-grid-3" style={{ textAlign: 'left' }}>
            <div className="lp-card"><div className="lp-icon">◈</div><h3>PIM completo</h3><p>Atributos, familias, variantes, categorías, DAM, workflows e importación y exportación.</p></div>
            <div className="lp-card"><div className="lp-icon">⚖</div><h3>Compliance UE</h3><p>Comprobación automática de DPP, etiquetado textil, Omnibus, accesibilidad, green claims y cosméticos.</p></div>
            <div className="lp-card"><div className="lp-icon">⊕</div><h3>Canales y soporte</h3><p>Shopify, WooCommerce, PrestaShop, feeds para marketplaces, centro de ayuda y soporte por tickets.</p></div>
          </div>
        </div>
      </section>

      <section className="lp-section">
        <div className="lp-wrap lp-center">
          <h2>Preguntas frecuentes</h2>
          <div className="lp-faq" style={{ textAlign: 'left' }}>
            {faq.map((f) => (
              <details key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>
            ))}
          </div>
          <div className="lp-hero-cta" style={{ justifyContent: 'center' }}>
            <Link href="/registro" className="lp-btn lp-btn-primary lp-btn-lg">{days > 0 ? `Prueba gratis ${days} días` : 'Crear cuenta'}</Link>
          </div>
        </div>
      </section>
    </>
  );
}
