import { ImageResponse } from 'next/og';

export const alt = 'Lumify PIM · Software PIM para centralizar y publicar tu catálogo de producto';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/** Imagen para compartir en redes (LinkedIn, WhatsApp, X…). */
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 72, background: 'linear-gradient(135deg, #0a3d62 0%, #0f5287 100%)', color: '#fff', fontFamily: 'sans-serif' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 40, fontWeight: 700 }}>
          Lumify <span style={{ color: '#3c9dff' }}>PIM</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ fontSize: 64, fontWeight: 800, lineHeight: 1.1, maxWidth: 980 }}>Tu catálogo de producto, completo y listo para cada canal</div>
          <div style={{ fontSize: 28, color: 'rgba(255,255,255,0.8)' }}>Software PIM · Compliance UE · Shopify, WooCommerce, PrestaShop y marketplaces</div>
        </div>
        <div style={{ fontSize: 26, color: '#3c9dff' }}>pim.lumify.es</div>
      </div>
    ),
    size,
  );
}
