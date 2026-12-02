/**
 * Documentación del Centro de ayuda. Cada artículo se muestra en /ayuda/<slug>.
 * Mantener breve y práctico: qué es, cómo se hace y consejos.
 */
export type DocSection = { heading: string; paragraphs?: string[]; steps?: string[]; tips?: string[]; code?: string[] };
export type DocArticle = { slug: string; title: string; icon: string; summary: string; href?: string; sections: DocSection[] };

export const DOCS: DocArticle[] = [
  {
    slug: 'primeros-pasos', title: 'Primeros pasos', icon: '🚀', summary: 'De cero a tu primer canal publicado en 7 pasos.',
    sections: [
      { heading: 'El recorrido recomendado', steps: [
        'Configuración → Idiomas: añade los idiomas en los que vas a trabajar.',
        'Atributos: revisa los atributos de ejemplo y crea los tuyos (agrúpalos por temas).',
        'Atributos → Familias: crea una familia por tipo de producto (p. ej. Cosmética, Textil) con sus atributos y regulaciones.',
        'Categorías: crea tu árbol de categorías (o impórtalo desde Import/Export) y asigna a cada una su familia.',
        'Productos: crea tus productos o impórtalos con un perfil de Import/Export.',
        'DAM: sube imágenes y vincúlalas a los productos (la primera imagen es la principal).',
        'Canales: crea tus canales (Shopify, WooCommerce, feed…) y publica.',
        'Mapping: prepara cada canal con sus reglas y comprueba qué productos están listos.',
      ] },
      { heading: 'Conceptos clave', paragraphs: [
        'Completitud: porcentaje de atributos obligatorios rellenos.',
        'Familia: el tipo de producto. Decide qué atributos se piden, cuáles son obligatorios y qué regulaciones sectoriales aplican.',
        'Compliance: requisitos legales (Omnibus, accesibilidad y green claims para todos; textil, DPP o cosméticos según la familia). Un producto que no cumple no se puede publicar.',
        'Readiness: si un producto tiene todo lo que pide un canal concreto, con sus reglas y transformaciones.',
      ] },
    ],
  },
  {
    slug: 'atributos', title: 'Atributos y grupos', icon: '◈', summary: 'Define los datos de tus productos.', href: '/atributos',
    sections: [
      { heading: 'Tipos de atributo', paragraphs: ['Texto, texto largo, número entero o decimal, sí/no, fecha, URL, imagen, lista de opciones (select) y opciones múltiples (multiselect).'] },
      { heading: 'Propiedades', tips: [
        'Obligatorio: cuenta para la completitud.',
        'Traducible: tiene un valor por idioma.',
        'Filtrable: aparece en los filtros de PDP.',
        'Exportable y canales visibles: controlan qué sale en cada feed.',
      ] },
      { heading: 'Grupos de metadatos DAM', paragraphs: ['Un grupo marcado como «Metadatos DAM» contiene atributos de los activos (créditos, derechos…), no de los productos.'] },
    ],
  },
  {
    slug: 'familias', title: 'Familias de producto', icon: '◆', summary: 'Atributos y regulaciones según el tipo de producto.', href: '/atributos/familias',
    sections: [
      { heading: '¿Para qué sirven?', paragraphs: [
        'No todos los productos necesitan los mismos datos: un perfume no tiene composición de fibras y una camiseta no tiene lista INCI. Una familia define qué atributos tiene un tipo de producto, cuáles son obligatorios y qué regulaciones sectoriales le aplican.',
      ] },
      { heading: 'Crear una familia', steps: [
        'Atributos → pestaña Familias de producto → + Nueva familia.',
        'Empieza vacía o con una plantilla (General, Textil y moda, Cosmética y perfumería). La plantilla reutiliza tus atributos y crea los que falten.',
        'Añade o quita atributos, ordénalos y marca cuáles son obligatorios.',
        'Marca las regulaciones sectoriales que aplican y pulsa Guardar.',
      ] },
      { heading: 'Asignarla a los productos', tips: [
        'En Categorías: edita la categoría y elige la familia. Sus productos y los de sus subcategorías (si no tienen otra) la heredan.',
        'En la ficha del producto: el campo Familia permite elegir otra distinta a la de su categoría.',
        'Sin familia: se muestran todos los atributos, cuentan los obligatorios generales y solo se aplican las regulaciones generales.',
      ] },
      { heading: 'Qué cambia en el producto', tips: [
        'La ficha muestra solo los atributos de su familia y los que pidan sus regulaciones.',
        'La completitud se calcula con los obligatorios de la familia.',
        'Compliance: Omnibus, accesibilidad, green claims y AI Act se aplican siempre; Reg. 1007/2011 (textil), DPP/ESPR y Reg. (CE) 1223/2009 (cosméticos) solo si la familia los incluye.',
        'Si un atributo fuera de la familia ya tenía valor, se sigue mostrando con la etiqueta «Fuera de la familia» para que no pierdas datos.',
      ] },
    ],
  },
  {
    slug: 'variantes', title: 'Productos padre y variantes', icon: '⧉', summary: 'Tallas, tamaños y colores bajo un mismo producto.', href: '/productos',
    sections: [
      { heading: 'Conceptos', paragraphs: [
        'Un producto padre agrupa sus variantes (p. ej. «Good Girl Blush» con 30, 50 y 80 ml). Cada variante tiene su propio SKU y hereda del padre todo lo que no cambia: descripciones, marca, imágenes, familia…',
        'Los atributos de nivel «sku» (Atributos → Nivel) son propios de cada variante: EAN, talla, precio… No se heredan y no cuentan para la completitud del padre.',
      ] },
      { heading: 'Crear variantes desde el padre', steps: [
        'Abre la ficha del producto y en «Tipo de producto» elige «Padre (con variantes)». Guarda.',
        'Pestaña Variantes → + Añadir variantes.',
        'Marca los atributos que distinguen las variantes y sus valores (p. ej. Contenido: 30, 50, 80).',
        'Revisa los SKU y nombres propuestos y pulsa Crear. Se crean en borrador.',
      ] },
      { heading: 'Convertir un producto existente en variante', steps: [
        'Abre su ficha → Tipo de producto → «Variante de otro producto».',
        'Elige el padre. Si era un producto simple, pasa a ser padre automáticamente.',
        'Guarda. Los campos vacíos mostrarán «Heredado de …» con el valor del padre; escribe un valor para sustituirlo solo en esa variante.',
      ] },
      { heading: 'Consejos', tips: [
        'En Atributos → Familias fija los «ejes de variante» de cada familia para que aparezcan marcados al crear variantes.',
        'En PDP / Búsqueda las variantes se agrupan bajo su padre: pulsa «▸ N variantes» para verlas.',
        '«Separar» (⤫) en la pestaña Variantes convierte la variante en un producto simple sin borrar datos.',
        'Si borras un padre, sus variantes pasan a ser productos simples.',
      ] },
      { heading: 'Canales y feeds', tips: [
        'Se publica el padre y sus variantes viajan con él. Si seleccionas una variante para publicar, se publica su padre.',
        'Solo se envían las variantes que cumplen compliance (y, si el canal lo exige, que están publicadas y listas en Mapping).',
        'Shopify: un producto con sus variantes y opciones (p. ej. «Contenido: 30 / 50 / 80»).',
        'WooCommerce: producto variable con una variación por variante.',
        'PrestaShop (beta): cada variante se crea como producto independiente.',
        'Feed JSON/CSV: una línea por variante con sku_padre / item_group_id y los datos heredados.',
      ] },
      { heading: 'Import / Export y Mapping', tips: [
        'Columna sku_padre: indica de qué producto es variante (el padre puede venir en el mismo archivo). Las variantes nuevas no necesitan categoría: toman la del padre.',
        'Columna familia_codigo: asigna la familia al producto.',
        'En Mapping se evalúan las variantes (con lo heredado) y no sus padres. Usa sku_padre para item_group_id (Google, Meta) o parent_sku (Amazon).',
      ] },
    ],
  },
  {
    slug: 'productos', title: 'Productos, completitud y compliance', icon: '◉', summary: 'Fichas, idiomas, estados y requisitos legales.', href: '/productos',
    sections: [
      { heading: 'Estados', paragraphs: ['Borrador → Incompleto → Publicado. Solo se publica si cumple compliance; si deja de cumplir, pasa a Incompleto y se despublica de los canales.'] },
      { heading: 'Forzar la publicación', paragraphs: [
        'Un usuario con el permiso «Forzar la publicación sin cumplir compliance» (PIM Manager por defecto) puede publicar un producto que no cumple: ficha → pestaña Compliance → ⚡ Forzar publicación, indicando el motivo.',
        'Queda registrado quién lo forzó, cuándo y por qué (también en el Timeline). Mientras siga forzado no se despublica automáticamente y se envía a los canales; en las variantes, cada una se fuerza por separado.',
        'Con «Quitar forzado» vuelven a aplicarse los requisitos: si no cumple, pasa a Incompleto y se despublica.',
      ] },
      { heading: 'Buscar muchos SKUs', tips: ['Pega una lista de SKUs separados por comas o saltos de línea en el buscador de PDP: se convierten en chips.'] },
      { heading: 'Idiomas', paragraphs: ['Usa el selector de idioma de la ficha para traducir los atributos traducibles. Los idiomas se configuran en Configuración.'] },
    ],
  },
  {
    slug: 'import-export', title: 'Import / Export por perfiles', icon: '⇅', summary: 'Carga y descarga masiva segura.', href: '/import-export',
    sections: [
      { heading: 'Perfiles', paragraphs: ['Un perfil fija qué columnas lleva el archivo (atributos, idiomas, alcance) y si se puede crear, actualizar o ambas. Un archivo con columnas que no pertenecen al perfil se rechaza.'] },
      { heading: 'Importar', steps: ['Descarga la plantilla del perfil.', 'Rellénala en Excel (celdas vacías = no cambiar).', 'En «Importar», elige el perfil y arrastra el archivo.', 'Revisa la vista previa y confirma.'] },
      { heading: 'Formatos', tips: ['Separador ; o ,', 'Varios valores con |', 'Sí/no: si o no', 'Decimales con coma o punto', 'Fechas AAAA-MM-DD o DD/MM/AAAA', 'Traducciones: columna codigo@EN'] },
    ],
  },
  {
    slug: 'dam', title: 'DAM: imágenes y documentos', icon: '⊡', summary: 'Biblioteca de activos y vínculo con productos.', href: '/dam',
    sections: [
      { heading: 'Subir y vincular', steps: ['DAM → + Subir activos (varios a la vez).', 'Vincúlalos a uno o varios productos.', 'En la ficha del producto marca la imagen principal (★).'] },
      { heading: 'Consejos', tips: ['Rellena el texto alternativo: es necesario para accesibilidad (EAA).', 'Usa canales en el activo para limitar en qué canales se envía.'] },
    ],
  },
  {
    slug: 'canales', title: 'Canales y conectores', icon: '⊕', summary: 'Shopify, WooCommerce, PrestaShop y feeds.', href: '/canales',
    sections: [
      { heading: 'Conectores directos', paragraphs: ['Shopify, WooCommerce y PrestaShop (beta): al publicar, el producto queda «Pendiente» y con «Sincronizar ahora» se crea o actualiza en la tienda, buscando por SKU para no duplicar.'] },
      { heading: 'Feed', paragraphs: ['Cualquier canal puede exponer un feed privado (JSON o CSV) con token. Sirve para marketplaces, Google Merchant Center o Meta.'] },
      { heading: 'Seguridad', tips: ['Las credenciales se guardan cifradas y solo las lee el servidor de sincronización.', 'Regenera el token del feed si crees que se ha compartido.'] },
    ],
  },
  {
    slug: 'mapping', title: 'Mapping y readiness', icon: '⇌', summary: 'Prepara cada canal con reglas y transformaciones.', href: '/mapping',
    sections: [
      { heading: '¿Qué es?', paragraphs: [
        'Cada destino pide sus campos con su formato: título de 150 caracteres para Google, precio «19.90 EUR», colores en inglés para un marketplace… Un perfil de mapping define esos campos, cómo se rellenan desde el PIM y qué se exige. La readiness te dice qué productos están listos y por qué no lo están los demás.',
      ] },
      { heading: 'Crear una configuración', steps: [
        'Mapping → + Nueva configuración.',
        'Elige una plantilla de canal (Shopify, Google, Amazon…) o «Configuración libre» para definir tú los campos.',
        'Opcional: vincúlala a un canal, limita a una categoría y elige el idioma de los textos.',
        'Se proponen reglas automáticas: revisa la pestaña Reglas.',
        'Pestaña Readiness → Calcular. Corrige los productos que fallan y vuelve a calcular.',
      ] },
      { heading: 'Tipos de regla', tips: [
        'Directo: copia un atributo tal cual.',
        'Fórmula: transforma con funciones (ver «Fórmulas disponibles»).',
        'Tabla de valores: equivalencias, p. ej. azul_marino → Navy.',
        'Valor fijo: el mismo valor para todos (p. ej. condition = new).',
        'Valor si queda vacío: alternativa cuando el resultado está vacío.',
      ] },
      { heading: 'Ejemplos de fórmulas', code: [
        'CONCAT_WS(" ", marca, tipo_producto, nombre)',
        'TRUNCATE(CONCAT(marca, " ", nombre), 150)',
        'FORMAT_PRICE(precio, "EUR")',
        'IF_EMPTY(descripcion_corta@EN, descripcion_corta)',
        'STRIP_HTML(descripcion_larga)',
        'SWITCH(talla, "S", "Small", "M", "Medium", "L", "Large")',
        '"https://tienda.es/p/" & SLUGIFY(nombre)',
      ] },
      { heading: 'Listas de opciones', tips: [
        'Los atributos de lista (select / multiselect) dan su etiqueta en el idioma del perfil: «Carolina Herrera», no «carolina_herrera».',
        'Si necesitas el código interno, usa <atributo>_codigo (p. ej. marca_codigo).',
        'En una tabla de valores puedes escribir en «De» tanto la etiqueta como el código.',
        'Para unir textos con espacios usa CONCAT_WS(" ", a, b, c): pone el separador y salta los vacíos. CONCAT los pega sin separar.',
      ] },
      { heading: 'Requisitos de cada campo', paragraphs: ['Cada campo destino puede ser obligatorio, tener tipo (texto, número, URL, lista de valores…), longitud máxima y valores permitidos. Un producto está listo cuando todos los campos cumplen.'] },
      { heading: 'Bloquear publicaciones', paragraphs: ['Si activas «Impedir publicar en el canal los productos que no estén listos», el canal solo acepta productos con readiness calculada y correcta. Al editar un producto su resultado queda pendiente hasta volver a calcular.'] },
      { heading: 'Exportar', paragraphs: ['«Exportar listos» genera un CSV con las columnas y valores ya transformados, listo para subir al canal.'] },
    ],
  },
  {
    slug: 'workflows', title: 'Workflows de aprobación', icon: '⊹', summary: 'Etapas, responsables y requisitos.', href: '/workflows',
    sections: [
      { heading: 'Plantillas', paragraphs: ['Define etapas con rol o persona responsable, plazo y requisitos (compliance, ficha completa, imagen principal). Pueden iniciarse a mano o al crear un producto, y publicar el producto al terminar.'] },
      { heading: 'Mis tareas', paragraphs: ['Cada usuario ve las etapas asignadas a él o a su rol. Devolver, rechazar o bloquear exige un motivo.'] },
    ],
  },
  {
    slug: 'usuarios', title: 'Usuarios, roles y permisos', icon: '◑', summary: 'Invita a tu equipo y controla el acceso.', href: '/usuarios',
    sections: [
      { heading: 'Invitar', tips: ['Copiar enlace: lo envías tú.', 'Por email: desde Supabase (límite de envíos sin SMTP propio).', 'Contraseña temporal: sin enlaces; se cambia en el primer acceso.'] },
      { heading: 'Roles', paragraphs: ['Los roles de sistema no se editan, pero se pueden duplicar. En un rol personalizado eliges para cada módulo: sin acceso, lectura o escritura, y permisos especiales como forzar la publicación sin compliance. Siempre debe quedar un usuario activo con permiso de gestión de usuarios.'] },
    ],
  },
  {
    slug: 'configuracion', title: 'Configuración de la empresa', icon: '⚙', summary: 'Idiomas, zona horaria y datos de la cuenta.', href: '/configuracion',
    sections: [
      { heading: 'Idiomas', paragraphs: ['El primer idioma es el principal (nombres base de atributos y opciones). Los demás se usan para traducir y en los canales.'] },
      { heading: 'Mi perfil', paragraphs: ['Desde tu nombre (abajo a la izquierda) cambias tu nombre y contraseña.'] },
    ],
  },
  {
    slug: 'facturacion', title: 'Planes y facturación', icon: '💳', summary: 'Prueba gratuita, contratar un plan, límites y facturas.', href: '/configuracion#facturacion',
    sections: [
      { heading: 'Prueba gratuita', paragraphs: ['Al crear la cuenta eliges el plan (mensual o anual) e introduces los datos de facturación y la tarjeta en la página segura de Stripe. Empiezas un periodo de prueba gratuito con todas las funciones: no se cobra nada hasta que termina, y puedes cancelar antes desde Configuración → Facturación.'] },
      { heading: 'Alta y pago', steps: ['En el registro eliges Starter mensual o anual.', 'Pulsas «Continuar · Datos de facturación» y, en la página segura de Stripe, introduces razón social, CIF, dirección y tarjeta (precios sin IVA; el 21 % se suma en la factura).', 'Vuelves al PIM con la prueba gratuita en marcha. El primer cobro se hace cuando termina la prueba.', 'Si cierras la página de pago sin terminar, al entrar verás «Completa tu alta» para retomarlo.'], tips: ['Solo puede contratar o cambiar el plan quien tiene permiso de edición en Configuración.', 'Growth y Business se contratan hablando con nosotros: tienen arquitectura adaptada a grandes catálogos.'] },
      { heading: 'Gestionar la suscripción', paragraphs: ['En Configuración → Facturación ves el estado, la próxima renovación y las facturas. «Método de pago, datos fiscales y plan» abre el portal de Stripe (cambiar tarjeta o CIF, pasar de mensual a anual). «Cancelar suscripción» la cancela al final del periodo: no se vuelve a cobrar y puedes reactivarla antes de esa fecha. Si cancelas durante la prueba, no se cobra nada.'] },
      { heading: 'Límites del plan', paragraphs: ['Cada plan limita usuarios (incluidas las invitaciones pendientes), productos, assets del DAM y almacenamiento. En Facturación ves el uso de cada uno; al llegar al límite no se pueden crear más hasta mejorar el plan o liberar espacio.'] },
      { heading: 'Solo lectura', paragraphs: ['Si termina la prueba sin contratar, o la suscripción se cancela o queda impagada, la cuenta pasa a solo lectura: puedes ver y exportar todos tus datos, pero no editarlos. Al contratar un plan se recupera la edición al momento.'] },
    ],
  },
];

export function findDoc(slug: string) {
  return DOCS.find((d) => d.slug === slug) ?? null;
}

/** Búsqueda sencilla en títulos, resúmenes y contenido. */
export function searchDocs(q: string) {
  const t = q.trim().toLowerCase();
  if (!t) return DOCS;
  return DOCS.filter((d) => [d.title, d.summary, ...d.sections.flatMap((s) => [s.heading, ...(s.paragraphs ?? []), ...(s.steps ?? []), ...(s.tips ?? []), ...(s.code ?? [])])]
    .some((x) => x.toLowerCase().includes(t)));
}
