/** Datos y utilidades de la web pública (portada y precios de pim.lumify.es). */

export const SITE_URL = 'https://pim.lumify.es';
export const GROUP_URL = 'https://www.lumify.es';

export type PublicPlan = {
  code: string; name: string; description: string | null; price_cents: number; currency: string; interval: string;
  max_users: number | null; max_products: number | null; max_assets: number | null; max_storage_mb: number | null; trial_days: number;
  features: unknown; is_default: boolean; contact_sales: boolean;
};

/** Planes activos, leídos sin sesión. Se cachean 5 minutos. */
export async function getPublicPlans(): Promise<PublicPlan[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return [];
  try {
    const res = await fetch(`${url}/rest/v1/rpc/public_plans`, {
      method: 'POST',
      headers: { apikey: key, 'Content-Type': 'application/json' },
      body: '{}',
      next: { revalidate: 300 },
    });
    if (!res.ok) return [];
    return (await res.json()) as PublicPlan[];
  } catch {
    return [];
  }
}

/** Días de prueba del plan por defecto (el que recibe una cuenta nueva). */
export function trialDays(plans: PublicPlan[]) {
  return plans.find((p) => p.is_default)?.trial_days ?? 0;
}

export function formatPrice(cents: number, currency = 'EUR') {
  return new Intl.NumberFormat('es-ES', {
    style: 'currency', currency, minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2,
  }).format(cents / 100);
}

/** Separa miles también en números de 4 cifras (2.000), que Intl no agrupa en español. */
export const groupNumber = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export function formatLimit(n: number | null, unit: string, plural: string) {
  if (n == null) return `${plural.charAt(0).toUpperCase()}${plural.slice(1)} ilimitados`;
  return `${groupNumber(n)} ${n === 1 ? unit : plural}`;
}

export function formatStorage(mb: number | null) {
  if (mb == null) return 'Almacenamiento ilimitado';
  return mb >= 1024 ? `${new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 }).format(mb / 1024)} GB de almacenamiento` : `${mb} MB de almacenamiento`;
}

/** Preguntas frecuentes: se muestran en la portada y se publican como datos estructurados. */
export const FAQ: { q: string; a: string }[] = [
  {
    q: '¿Qué es un PIM?',
    a: 'Un PIM (Product Information Management) es el sistema donde una empresa centraliza toda la información de sus productos: atributos, descripciones, traducciones, imágenes y documentos. Desde ahí se enriquece, se valida y se publica en la tienda online, los marketplaces y los catálogos, sin hojas de cálculo dispersas.',
  },
  {
    q: '¿Para qué empresas es Lumify PIM?',
    a: 'Para marcas, fabricantes y retailers que venden en varios canales y necesitan tener el catálogo ordenado, completo y conforme a la normativa europea. Está especialmente pensado para los sectores de belleza y cosmética, moda y textil y gran consumo.',
  },
  {
    q: '¿Con qué canales se conecta?',
    a: 'Publica directamente en Shopify, WooCommerce y PrestaShop, incluidos productos con variantes. Además genera feeds y plantillas para Google Merchant Center, Meta y Amazon, y permite configurar canales propios con sus campos y requisitos.',
  },
  {
    q: '¿Ayuda a cumplir la normativa europea de producto?',
    a: 'Sí. Lumify PIM comprueba cada producto frente a los requisitos que le aplican según su familia: pasaporte digital de producto (DPP), reglamento de etiquetado textil, directiva Omnibus (precio de referencia), accesibilidad (EAA), alegaciones ecológicas y cosméticos. Un producto que no cumple no se publica, salvo que un responsable lo fuerce indicando el motivo, y queda registrado.',
  },
  {
    q: '¿Puedo importar mi catálogo actual?',
    a: 'Sí. Puedes importar productos, variantes, valores de atributos e imágenes desde archivos CSV con perfiles de importación reutilizables, y exportar el catálogo en cualquier momento.',
  },
  {
    q: '¿Puedo probarlo antes de pagar?',
    a: 'Sí. Al crear tu cuenta empiezas un periodo de prueba gratuito con todas las funciones. Añades la tarjeta al darte de alta, pero no se cobra nada hasta que termina la prueba y puedes cancelar antes en un clic.',
  },
];
