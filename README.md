# Lumify PIM

PIM + DAM multi-cliente para pymes. Next.js (App Router) + Supabase (Postgres, Auth, Storage, RLS).

`lumify-dashboard.html` es la maqueta original y la referencia visual exacta de la aplicación.

## Requisitos

- Node.js 20 o superior
- Una cuenta de Supabase con un proyecto creado
- (Despliegue) Una cuenta de Vercel

## Instalación local

```bash
npm install
cp .env.example .env.local   # y rellena los valores
npm run dev                   # http://localhost:3000
```

### Variables de entorno

| Variable | Dónde se obtiene | Uso |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API | Navegador y servidor |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Project Settings → API keys → *publishable* | Navegador y servidor |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API keys → *secret* | **Solo servidor** (invitaciones, pagos, superadmin). Nunca la subas a GitHub. |
| `NEXT_PUBLIC_SITE_URL` | Tu dominio (`http://localhost:3000` en local) | Enlaces de los correos |

`.env.local` está en `.gitignore`.

## Base de datos (Supabase)

Las migraciones están en `supabase/migrations/` y se aplican en orden:

| Migración | Contenido |
|---|---|
| `…0001_schema.sql` | Tablas, enums e índices |
| `…0002_functions.sql` | Seguridad, alta de usuarios, completitud, motor de compliance, actividad |
| `…0003_rls.sql` | Row Level Security multi-cliente |
| `…0004_storage.sql` | Bucket privado `assets` para el DAM |
| `…0005_system_config.sql` | Roles de sistema, regulaciones UE y plan de prueba |
| `…0006_hardening.sql` | Endurecimiento de permisos |
| `…0007_dashboard_metrics.sql` | Métricas del dashboard |
| `…0008_attributes_module.sql` | Tipo image, protección de atributos de compliance, uso por atributo |
| `…0009_categories_module.sql` | Mover ramas entre árboles, conteo de productos por categoría |
| `…0010_products_module.sql` | Score de calidad, historial, bloqueo de publicación, listado y resumen de compliance |
| `…0011_locales_and_labels.sql` | Traducción de etiquetas de atributos/opciones y validación de idiomas configurados |
| `…0012_import_products.sql` | Importación de productos por lotes con validación fila a fila |
| `…0013_io_profiles.sql` | Perfiles de import/export e importadores de productos, categorías, atributos y opciones |
| `…0014_dam_module.sql` | DAM: activos en varios productos, imagen principal, canales, grupos de metadatos DAM |
| `…0015_io_assets.sql` | Import/Export de metadatos de activos |
| `…0016_channels_module.sql` | Canales: credenciales en Vault, feed con token, publicación y despublicación automática |
| `…0017_channel_connectors.sql` | Conectores Shopify / WooCommerce / PrestaShop: cola de sincronización y funciones solo para el servidor |
| `…0018_workflows_module.sql` | Workflows: plantillas con etapas, acciones con reglas y permisos, inicio automático |
| `…0019_users_roles.sql` | Usuarios y roles: roles personalizados, invitaciones, protección «siempre un administrador», perfil y resumen |
| `…0020_platform_admin.sql` | Panel de plataforma: modo supervisión, métricas globales, acciones de superadmin y auditoría |
| `…0021_invited_status_fix.sql` | Estado «invitación pendiente» correcto para invitados por enlace o email |
| `…0022_mapping_readiness.sql` | Mapping y readiness: perfiles, resultados y bloqueo opcional de publicación |
| `…0023_support_tickets.sql` | Centro de ayuda: tickets de soporte y mensajes |
| `…0027_compliance_override.sql` · `…0028_override_variants.sql` | Publicación forzada sin compliance (permiso `forzar_compliance`, PIM Manager por defecto), con motivo y registro |
| `…0029_public_plans.sql` | Planes visibles en la web pública de precios (sin datos de Stripe) |
| `…0030_plans_catalog.sql` | Catálogo de planes: Starter (mensual y anual, Stripe), Growth y Business a medida, límite de assets |
| `…0031_signup_invitation_guard.sql` | El registro público siempre crea una empresa nueva; solo los usuarios creados al invitar (enlace, email o contraseña temporal) se unen a una empresa existente |
| `…0032_delete_organization.sql` | Eliminar una empresa por completo desde el Panel de plataforma (con confirmación por nombre y auditoría) |
| `…0033_billing.sql` | Facturación: límites de plan (usuarios, productos, assets, almacenamiento), modo solo lectura, resumen de facturación y sincronización con Stripe |
| `…0034_signup_payment.sql` | Alta con datos de pago: las empresas registradas desde la web completan tarjeta y datos fiscales en Stripe (prueba gratuita de 14 días) antes de usar la app |
| `…0026_variants_channels.sql` | Variantes en canales (padre con variantes), feed por variante, mapping, import con sku_padre/familia_codigo, ejes de variante del padre |
| `…0025_product_variants.sql` | Productos padre y variantes: herencia de valores y familia, creación masiva de variantes, PDP agrupado |
| `…0024_product_families.sql` | Familias de producto: atributos y obligatorios por familia, regulaciones sectoriales, herencia por categoría, plantillas |

Para aplicarlas con la CLI de Supabase:

```bash
npx supabase link --project-ref TU_PROJECT_REF
npx supabase db push
```

### Cómo funciona el aislamiento entre clientes

- Cada empresa cliente es una fila de `organizations`. Todas las tablas de datos llevan `organization_id`.
- Las políticas RLS solo dejan leer los datos de la organización del usuario, y escribir si su rol tiene permiso `write` en el módulo.
- Las claves foráneas compuestas `(id, organization_id)` impiden enlazar registros de otra organización.
- El **superadmin** (tabla `platform_admins`) puede ver y gestionar todas las organizaciones. Sus accesos se registran en `admin_audit_log`.

### Alta de usuarios

- **Registro público** (`/registro`): crea una organización nueva, el usuario queda como `PIM_MANAGER` y se le asigna el plan por defecto en periodo de prueba. Se crean automáticamente los grupos de atributos y los atributos regulatorios que usa el motor de compliance.
- **Invitación**: si existe una invitación pendiente para ese email, el usuario se une a esa organización con el rol invitado.

### Hacerte superadmin (owner de la plataforma)

Regístrate en la aplicación con tu email y, después, ejecuta en **Supabase → SQL Editor**:

```sql
insert into public.platform_admins (user_id)
select id from auth.users where email = 'TU_EMAIL';
```

No se puede asignar desde la aplicación.

### Compliance automático

Cada cambio en un producto o en sus atributos recalcula:

- **Completitud**: porcentaje de atributos obligatorios con valor. Con familia, los obligatorios de la familia; sin familia, los marcados como obligatorios en Atributos.
- **Compliance**: puntuación por regulación e incidencias en `product_compliance`. Las generales (Omnibus, EAA 2025, Green Claims, AI Act) se aplican siempre; las sectoriales (Reg. 1007/2011, DPP/ESPR, Reg. (CE) 1223/2009) solo si la familia del producto las incluye.

**Variantes**: un producto puede ser simple, padre o variante. Las variantes heredan del padre los atributos que no son de nivel «sku» (y su familia) mientras no tengan valor propio; la completitud y el compliance de cada variante se calculan con esos valores heredados. Desde la ficha del padre, «+ Añadir variantes» genera las combinaciones (talla × color…). En los canales se publica el padre con sus variantes válidas: Shopify (productSet con opciones), WooCommerce (producto variable) y PrestaShop beta (una ficha por variante); el feed saca una línea por variante con `item_group_id`.

**Familias de producto** (Atributos → Familias): cada familia define sus atributos, cuáles son obligatorios y sus regulaciones sectoriales. Un producto usa la familia de su ficha o, si no tiene, la de su categoría (o la superior más cercana). La ficha muestra solo los atributos de su familia. Plantillas: General, Textil y moda, Cosmética y perfumería.

Un producto con incidencias bloqueantes no se puede publicar en ningún canal, salvo que un usuario con el permiso `forzar_compliance` (PIM Manager por defecto) fuerce la publicación indicando un motivo; queda registrado y, mientras siga forzado, no se despublica automáticamente.

### Correo electrónico

El servidor de correo por defecto de Supabase tiene límites muy bajos. Para producción configura un SMTP propio en **Supabase → Authentication → Emails → SMTP Settings** y añade tu dominio en **Authentication → URL Configuration** (Site URL y Redirect URLs: `https://tu-dominio/auth/callback`).

## Feeds de canal

Cada canal puede exponer un feed privado con sus productos publicados:

```bash
curl -H "Authorization: Bearer <token>" https://<tu-dominio>/api/feeds/<id-del-canal>
curl -H "Authorization: Bearer <token>" "https://<tu-dominio>/api/feeds/<id-del-canal>?format=csv"
```

- El token se genera en **Canales → Productos → Generar token** y solo se muestra una vez (en la base de datos se guarda su hash).
- El feed incluye los atributos exportables visibles en el canal y solo los idiomas del canal.
- Las credenciales de API (key/secret) se guardan cifradas en Supabase Vault y no se pueden leer desde la app.
- En producción conviene limitar la frecuencia de peticiones a `/api/feeds` (Vercel Firewall o similar).

## Conectores de tienda (Shopify, WooCommerce, PrestaShop)

La sincronización la hace la Edge Function `supabase/functions/channel-sync` (la única que lee las credenciales de Vault):

```bash
supabase functions deploy channel-sync
```

| Tienda | Qué necesitas | Cómo se identifica el producto |
|---|---|---|
| Shopify | Dominio `tutienda.myshopify.com` + Admin API access token (app personalizada con `write_products`) | SKU de la variante |
| WooCommerce | URL https + consumer key/secret (lectura/escritura) | SKU |
| PrestaShop (beta) | URL https + clave del Webservice (GET/POST/PUT en `products`) | Referencia |

- Al publicar en un canal con conector, el producto queda **Pendiente**; con **Sincronizar ahora** se crea o actualiza en la tienda.
- Los cambios en productos publicados se marcan para sincronizar; despublicar lo deja como borrador en la tienda.
- Las imágenes se envían al crear el producto mediante URLs firmadas de 7 días.

## Próximos conectores

1. **Mirakl** (prioritario): un solo conector para los marketplaces que usan Mirakl (El Corte Inglés, Carrefour, MediaMarkt, Leroy Merlin, Fnac, Decathlon…). Cada marketplace tiene su URL y su clave de vendedor; los productos se adaptan a la jerarquía y atributos de cada operador (API H11/PM11/VL11) y se envían con la importación de productos (P41) y de ofertas (OF24).
2. Amazon (SP-API), Zalando (zDirect), Miravia y Adobe Commerce.

Mientras tanto, esos canales funcionan con el feed.

## Invitaciones de usuarios

La Edge Function `supabase/functions/user-admin` invita, reenvía y elimina usuarios (usa la Auth Admin API):

```bash
supabase functions deploy user-admin
supabase functions deploy org-admin
```

- **Copiar enlace**: genera un enlace de un solo uso que se envía por cualquier medio (sin límite de emails).
- **Enviar por email**: usa el correo de Supabase; sin SMTP propio el límite es de unos 2 emails por hora.
- En Supabase → Authentication → URL Configuration, añade a *Redirect URLs* `http://localhost:3000/**` y tu dominio de producción (`https://tu-dominio/**`).

## Panel de plataforma (superadmin)

Solo visible para los usuarios de `platform_admins` (★ en el menú):

- **Empresas**: plan, estado de la suscripción, uso (usuarios, productos, almacenamiento), última actividad.
- **Entrar en su espacio**: modo supervisión; toda la app trabaja con esa empresa y aparece un aviso para salir. Cada entrada y salida queda en la auditoría.
- **Ficha de empresa**: cambiar plan/estado/fechas, suspender o reactivar (con motivo), usuarios, facturas (registrar, marcar pagada, anular) y auditoría.
- **Eliminar empresa** (ficha de empresa → «🗑 Eliminar empresa»): escribe el nombre exacto para confirmar. La Edge Function `org-admin` borra sus archivos del Storage, la empresa con todos sus datos y las cuentas de acceso de sus usuarios. No permite eliminar tu propia empresa, una con administradores de la plataforma ni una con suscripción de pago activa en Stripe. Queda en la auditoría.
- **Planes**: precio, periodicidad, límites, días de prueba, plan por defecto e ID de precio de Stripe.
- Cualquier cambio en planes, suscripciones y facturas se registra automáticamente.

## Web pública (pim.lumify.es)

- **Portada** (`/`): presentación del producto, funciones, compliance UE, canales, sectores y preguntas frecuentes. Con sesión iniciada, `/` lleva al dashboard.
- **Precios** (`/precios`): tarjetas generadas a partir de los planes activos (`public_plans()`, sin datos de Stripe). Cada plan enlaza a `/registro?plan=<código>`, que guarda el plan elegido en el usuario (`selected_plan`).
- **Planes**: solo **Starter** se contrata online (49 €/mes o 490 €/año, sin IVA; 3 usuarios, 2.000 productos, 5.000 assets, 10 GB). **Growth** y **Business** son a medida (`contact_sales`): muestran sus límites y llevan a «Hablar con nosotros». La prueba gratuita (14 días) usa los límites de Starter.
- **Stripe**: producto «Lumify PIM Starter» con dos precios (`lumify_pim_starter_month`, `lumify_pim_starter_year`, IVA aparte). Los `stripe_price_id` de la tabla `plans` son los del **modo prueba**: al pasar a real hay que crear los precios en la cuenta real y cambiarlos en Panel de plataforma → Planes.
- **SEO**: título y descripción por página, palabras clave, URL canónica, datos estructurados (SoftwareApplication, FAQPage y Product con precios), `robots.txt`, `sitemap.xml` e imagen para redes (`/opengraph-image`).
- Estilos en `src/app/(public)/public.css` con los colores y tipografías de www.lumify.es.

## Cobro con Stripe

- **Alta con pago**: `/registro` pide la cuenta y el plan (Starter mensual o anual) y lleva a Stripe Checkout con la prueba gratuita (`trial_period_days`): razón social, CIF, dirección y tarjeta; hoy no se cobra nada. Si no se completa, la app redirige a `/alta` («Completa tu alta») hasta tener suscripción (`organizations.billing_required`, `billing_setup_required()`). Las empresas creadas antes o a mano (Lumify Tech) no lo necesitan.
- **Configuración → Facturación** (`BillingSettings`): plan, estado, uso frente a los límites, contratar (Stripe Checkout), «Gestionar suscripción y facturas» (portal del cliente) y facturas.
- **Aviso** bajo la cabecera (`BillingBanner`): últimos 7 días de prueba, pago pendiente o solo lectura.
- **Límites**: trigger `enforce_plan_limits` en productos, assets (número y almacenamiento) e invitaciones (usuarios + invitaciones pendientes).
- **Solo lectura**: `private.org_read_only` (prueba vencida sin suscripción, o suscripción cancelada/impagada). `has_permission(..., 'write')` devuelve falso, así que todas las políticas de escritura lo respetan; leer y exportar sigue funcionando. Pagar sigue permitido (`can_manage_billing`).
- **Edge Functions**:
  - `billing` (con JWT): `checkout` y `portal`. Crea el cliente de Stripe de la empresa, el tipo de IVA 21 % (una vez) y la configuración del portal.
  - `stripe-webhook` (sin JWT, firma de Stripe): `checkout.session.completed`, `customer.subscription.*` e `invoice.*` → `stripe_apply_subscription` y `stripe_upsert_invoice`.
- **Secretos** (Supabase → Edge Functions → Secrets): `STRIPE_SECRET_KEY` y `STRIPE_WEBHOOK_SECRET`.
- **Webhook en Stripe**: endpoint `https://jzzhdxlxvhothyorytfd.supabase.co/functions/v1/stripe-webhook` con los eventos `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.finalized`, `invoice.paid`, `invoice.payment_failed`, `invoice.voided`, `invoice.marked_uncollectible`, `invoice.updated`.
- **IVA**: tipo fijo del 21 % (precios sin IVA). Para clientes de otros países de la UE con NIF-IVA (inversión del sujeto pasivo) habría que pasar a Stripe Tax.

## Despliegue en Vercel

Producción: **https://pim.lumify.es** (proyecto `pim-lumify` en Vercel, enlazado a este repositorio; cada push a `main` se despliega automáticamente).

1. Proyecto de Vercel ligado al repositorio (framework: Next.js; no hace falta cambiar comandos).
2. Variables en **Settings → Environment Variables**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` y `NEXT_PUBLIC_SITE_URL`. `SUPABASE_SERVICE_ROLE_KEY` solo hace falta si se usa `src/lib/supabase/admin.ts` (hoy no se usa); si se añade, como variable *Sensitive*.
3. Dominio `pim.lumify.es`: añadido en Vercel → Domains. Los DNS de lumify.es están en Netlify: registro **CNAME** `pim` → `cname.vercel-dns.com`.
4. Supabase → Authentication → URL Configuration: Site URL `https://pim.lumify.es` y en Redirect URLs `https://pim.lumify.es/**` (y `http://localhost:3000/**` para desarrollo).

## Estructura

```
src/app/(auth)/     login, registro, recuperar y restablecer contraseña
src/app/(app)/      área privada (sidebar + topbar)
src/app/auth/       callback de correos y cierre de sesión
src/components/     componentes React (layout, auth, ui)
src/hooks/          useCurrentUser, usePermissions…
src/lib/            clientes Supabase, tipos generados, permisos, módulos
supabase/           migraciones SQL
```

Tipos de la base de datos (regenerar tras cambiar el esquema):

```bash
npx supabase gen types typescript --project-id TU_PROJECT_REF > src/lib/types/database.ts
```

## Estado de los módulos

| # | Módulo | Estado |
|---|---|---|
| 1 | Login y autenticación | ✅ |
| 2 | Dashboard con métricas reales | ✅ |
| 3 | Atributos | ✅ |
| 4 | Categorías | ✅ |
| 5 | Productos + compliance | ✅ |
| — | Configuración → Idiomas | ✅ (el resto de Configuración llega con el módulo 10) |
| 6 | Import / Export CSV con perfiles | ✅ |
| 7 | DAM (Supabase Storage) | ✅ |
| 8 | Canales (CRUD + publicación + feed) | ✅ |
| 9 | Workflows | ✅ |
| 10 | Usuarios, roles y configuración | ✅ |
| — | Mapping & Readiness | ✅ |
| — | Familias de producto | ✅ |
| — | Productos padre / variantes (incl. canales, feeds, mapping e import/export) | ✅ |
| — | Centro de ayuda (documentación, fórmulas, soporte con tickets) | ✅ |
| — | Panel de plataforma (superadmin) | ✅ |
| — | Cobro con Stripe y límites de plan | Pendiente |
| — | GDSN | Próximamente |
