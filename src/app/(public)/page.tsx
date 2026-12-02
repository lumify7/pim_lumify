import type { Metadata } from 'next';
import Link from 'next/link';
import { FAQ, GROUP_URL, SITE_URL, getPublicPlans, trialDays } from '@/lib/publicSite';

export const revalidate = 300;

const TITLE = 'Lumify PIM · Software PIM para centralizar y publicar tu catálogo de producto';
const DESCRIPTION =
  'Software PIM (Product Information Management) para marcas y retailers: centraliza atributos, imágenes y traducciones, cumple la normativa europea de producto (DPP, textil, Omnibus) y publica en Shopify, WooCommerce, PrestaShop y marketplaces.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: '/' },
  openGraph: { title: TITLE, description: DESCRIPTION, url: SITE_URL, type: 'website' },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
};

const FEATURES = [
  { icon: '◈', title: 'Atributos y familias', text: 'Define los atributos de tu catálogo y agrúpalos por familias de producto, con campos obligatorios, listas de opciones y valores por idioma.' },
  { icon: '◉', title: 'Fichas y variantes', text: 'Productos padre con sus variantes por talla, color o formato. Las variantes heredan la información común y solo editas lo que cambia.' },
  { icon: '◫', title: 'Categorías y taxonomías', text: 'Jerarquías de categorías ilimitadas. Cada categoría puede asignar una familia para que los productos nuevos nazcan con la estructura correcta.' },
  { icon: '⊡', title: 'DAM integrado', text: 'Imágenes, vídeos y documentos guardados junto a cada producto y enviados a los canales con él. Sin carpetas compartidas ni enlaces perdidos.' },
  { icon: '⇌', title: 'Mapping y readiness', text: 'Adapta los datos a lo que pide cada canal con reglas, tablas de equivalencias y fórmulas, y comprueba qué productos están listos para publicar.' },
  { icon: '⇅', title: 'Importación y exportación', text: 'Carga tu catálogo actual desde CSV con perfiles reutilizables, incluidos variantes e imágenes, y expórtalo cuando quieras.' },
  { icon: '⊹', title: 'Workflows de aprobación', text: 'Etapas de revisión con responsables y reglas: marketing enriquece, calidad valida y el producto avanza solo cuando está listo.' },
  { icon: '◑', title: 'Usuarios, roles y permisos', text: 'Controla quién ve y quién edita cada módulo. Todo cambio queda registrado en el historial del producto.' },
  { icon: '🌐', title: 'Multi-idioma', text: 'Descripciones y atributos en todos los idiomas de tus mercados, y cada canal recibe los suyos.' },
];

const COMPLIANCE = [
  { name: 'Pasaporte digital de producto', note: 'DPP · ESPR' },
  { name: 'Etiquetado textil', note: 'Reglamento (UE) 1007/2011' },
  { name: 'Precio de referencia', note: 'Directiva Omnibus' },
  { name: 'Accesibilidad', note: 'European Accessibility Act' },
  { name: 'Alegaciones ecológicas', note: 'Green claims' },
  { name: 'Cosméticos', note: 'Reglamento (CE) 1223/2009' },
];

const CHANNELS = [
  { name: 'Shopify', note: 'Conexión directa' },
  { name: 'WooCommerce', note: 'Conexión directa' },
  { name: 'PrestaShop', note: 'Conexión directa' },
  { name: 'Google Merchant Center', note: 'Feed' },
  { name: 'Meta (Facebook e Instagram)', note: 'Feed' },
  { name: 'Amazon', note: 'Plantilla' },
  { name: 'Canal propio', note: 'Campos a medida' },
];

export default async function HomePage() {
  const plans = await getPublicPlans();
  const days = trialDays(plans);
  const trialText = days > 0 ? `Prueba gratis ${days} días` : 'Crear cuenta';

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Lumify PIM',
      applicationCategory: 'BusinessApplication',
      applicationSubCategory: 'Product Information Management (PIM)',
      operatingSystem: 'Web',
      url: SITE_URL,
      description: DESCRIPTION,
      inLanguage: 'es',
      publisher: { '@type': 'Organization', name: 'Lumify Group SL', url: GROUP_URL },
      featureList: FEATURES.map((f) => f.title).join(', '),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: FAQ.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
    },
  ];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <section className="lp-hero">
        <div className="lp-wrap lp-hero-in">
          <div>
            <span className="lp-eyebrow">Software PIM · Product Information Management</span>
            <h1>Tu catálogo de producto, <span>completo, conforme y listo</span> para vender en cada canal</h1>
            <p className="lp-lead">
              Lumify PIM centraliza atributos, imágenes y traducciones en un solo lugar, comprueba la normativa europea de cada
              producto y lo publica en tu tienda online y en los marketplaces.
            </p>
            <div className="lp-hero-cta">
              <Link href="/registro" className="lp-btn lp-btn-primary lp-btn-lg">{trialText}</Link>
              <Link href="/precios" className="lp-btn lp-btn-ghost lp-btn-lg">Ver precios</Link>
            </div>
            {days > 0 && <p className="lp-hero-note">Hoy no se cobra nada. Cancela cuando quieras durante la prueba.</p>}
            <div className="lp-badges" aria-label="Sectores">
              <span className="lp-badge">Belleza y cosmética</span>
              <span className="lp-badge">Moda y textil</span>
              <span className="lp-badge">Gran consumo</span>
            </div>
          </div>

          <div className="lp-mock" role="img" aria-label="Ilustración de una ficha de producto con su estado de compliance y canales">
            <div className="lp-mock-bar"><i /><i /><i /></div>
            <div className="lp-mock-grid">
              <div className="lp-mock-card">
                <div className="lp-mock-title">Ficha de producto</div>
                <div className="lp-mock-img" />
                <div className="lp-mock-line" style={{ width: '85%' }} />
                <div className="lp-mock-line" style={{ width: '60%' }} />
                <div className="lp-mock-line" style={{ width: '72%' }} />
              </div>
              <div className="lp-mock-card">
                <div className="lp-mock-title">Compliance y readiness</div>
                <div className="lp-mock-row">Atributos obligatorios <span className="lp-ok">✓ Completo</span></div>
                <div className="lp-mock-row">Traducciones <span className="lp-ok">✓ Completo</span></div>
                <div className="lp-mock-row">Etiquetado textil <span className="lp-ok">✓ Cumple</span></div>
                <div className="lp-mock-row">Precio de referencia <span className="lp-warn">● Revisar</span></div>
                <div className="lp-mock-channels"><span>Shopify</span><span>WooCommerce</span><span>Google</span></div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="lp-section">
        <div className="lp-wrap lp-center">
          <span className="lp-eyebrow">Por qué un PIM</span>
          <h2>Deja de perseguir hojas de cálculo</h2>
          <p className="lp-lead">
            Cuando la información de producto vive en Excel, correos y carpetas, cada lanzamiento es lento y cada canal muestra datos
            distintos. Un PIM convierte tu catálogo en una única fuente de verdad.
          </p>
          <div className="lp-grid lp-grid-3" style={{ textAlign: 'left' }}>
            <div className="lp-card">
              <div className="lp-icon">⚡</div>
              <h3>Lanza antes</h3>
              <p>Crea y enriquece productos una sola vez y publícalos en todos tus canales a la vez.</p>
            </div>
            <div className="lp-card">
              <div className="lp-icon">✓</div>
              <h3>Datos fiables</h3>
              <p>Campos obligatorios, validaciones y aprobaciones evitan que salga a la venta una ficha incompleta.</p>
            </div>
            <div className="lp-card">
              <div className="lp-icon">⚖</div>
              <h3>Normativa bajo control</h3>
              <p>Cada producto se revisa frente a los requisitos europeos que le aplican antes de publicarse.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="lp-section lp-section-alt" id="funciones">
        <div className="lp-wrap">
          <span className="lp-eyebrow">Funciones</span>
          <h2>Todo lo que necesitas para gestionar tu información de producto</h2>
          <p className="lp-lead">Un PIM completo, pensado para equipos de ecommerce, marketing y producto, sin implantaciones de meses.</p>
          <div className="lp-grid lp-grid-3">
            {FEATURES.map((f) => (
              <div className="lp-card" key={f.title}>
                <div className="lp-icon" aria-hidden>{f.icon}</div>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-section" id="compliance">
        <div className="lp-wrap lp-split">
          <div>
            <span className="lp-eyebrow">Compliance UE</span>
            <h2>Cumple la normativa europea de producto desde el PIM</h2>
            <p className="lp-lead">
              Lumify PIM sabe qué regulaciones aplican a cada producto según su familia y te dice exactamente qué falta. Así no
              publicas nada que no cumpla.
            </p>
            <ul className="lp-checks">
              <li><span><strong>Comprobación automática</strong> de cada producto al guardar, con los campos que faltan señalados.</span></li>
              <li><span><strong>Bloqueo de publicación</strong> de los productos que no cumplen, en todos los canales.</span></li>
              <li><span><strong>Excepciones controladas:</strong> un responsable puede forzar la publicación indicando el motivo, y queda registrado.</span></li>
            </ul>
          </div>
          <div className="lp-panel">
            <h3>Regulaciones incluidas</h3>
            <div className="lp-panel-list">
              {COMPLIANCE.map((c) => (
                <div className="lp-panel-item" key={c.name}><span>{c.name}</span><small>{c.note}</small></div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="lp-section lp-section-alt" id="canales">
        <div className="lp-wrap lp-center">
          <span className="lp-eyebrow">Canales</span>
          <h2>Publica en tu tienda online y en los marketplaces</h2>
          <p className="lp-lead">
            Conecta tu ecommerce y sincroniza productos, variantes, precios e imágenes. Para cada canal, el PIM adapta los datos a su
            formato y te avisa de lo que falta.
          </p>
          <div className="lp-channels">
            {CHANNELS.map((c) => (
              <div className="lp-channel" key={c.name}>{c.name} <small>{c.note}</small></div>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-section">
        <div className="lp-wrap">
          <span className="lp-eyebrow">Sectores</span>
          <h2>Hecho por especialistas en datos de producto</h2>
          <p className="lp-lead">
            Lumify PIM lo crea el equipo de <a href={`${GROUP_URL}/tech`}>Lumify Tech</a>, consultores con años de experiencia
            implantando PIM en marcas y retailers. Hemos llevado lo aprendido a un producto sencillo de usar.
          </p>
          <div className="lp-grid lp-grid-3">
            <div className="lp-sector"><h3>Belleza y cosmética</h3><p>Ingredientes INCI, contenido nominal, persona responsable y precauciones de uso, siempre completos.</p></div>
            <div className="lp-sector"><h3>Moda y textil</h3><p>Composición, tallas y colores como variantes, y etiquetado textil conforme a la normativa.</p></div>
            <div className="lp-sector"><h3>Gran consumo</h3><p>Catálogos amplios con atributos a medida, formatos y variantes, ordenados para cada canal de venta.</p></div>
          </div>
        </div>
      </section>

      <section className="lp-section lp-section-alt" id="preguntas">
        <div className="lp-wrap lp-center">
          <span className="lp-eyebrow">Preguntas frecuentes</span>
          <h2>Lo que suelen preguntarnos</h2>
          <div className="lp-faq" style={{ textAlign: 'left' }}>
            {FAQ.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-section">
        <div className="lp-wrap">
          <div className="lp-cta">
            <h2>Ordena tu catálogo esta semana</h2>
            <p>Crea tu cuenta, importa tus productos y comprueba qué les falta para cada canal.</p>
            <div className="lp-hero-cta">
              <Link href="/registro" className="lp-btn lp-btn-light lp-btn-lg">{trialText}</Link>
              <a href={`${GROUP_URL}/book`} className="lp-btn lp-btn-outline-light lp-btn-lg">Solicitar una demo</a>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
