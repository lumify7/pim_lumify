import type { Metadata } from 'next';
import { DM_Sans, DM_Mono } from 'next/font/google';
import './globals.css';

const dmSans = DM_Sans({ subsets: ['latin'], weight: ['300', '400', '500', '600'], variable: '--font-dm-sans' });
const dmMono = DM_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-dm-mono' });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://pim.lumify.es'),
  title: { default: 'Lumify PIM', template: '%s · Lumify PIM' },
  description: 'Software PIM para centralizar, enriquecer y publicar la información de producto.',
  applicationName: 'Lumify PIM',
  keywords: ['PIM', 'software PIM', 'Product Information Management', 'gestión de información de producto', 'PIM ecommerce', 'PIM Shopify', 'PIM WooCommerce', 'PIM PrestaShop', 'DAM', 'catálogo de producto', 'pasaporte digital de producto', 'DPP', 'compliance de producto', 'etiquetado textil', 'Lumify'],
  openGraph: { siteName: 'Lumify PIM', locale: 'es_ES', type: 'website' },
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${dmSans.variable} ${dmMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
