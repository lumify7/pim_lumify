-- ════════════════════════════════════════════════════════════════════
-- Lumify PIM — 0005 · Configuración de sistema
-- Roles de sistema, regulaciones UE y plan por defecto.
-- No son datos de ejemplo: la plataforma los necesita para funcionar.
-- ════════════════════════════════════════════════════════════════════

-- Módulos: dashboard, atributos, productos, categorias, import, mapping,
-- workflows, canales, gdsn, dam, usuarios, configuracion, compliance
insert into public.roles (name, description, permissions, is_system) values
  ('PIM_MANAGER', 'Gestión completa del espacio',
   '{"dashboard":"read","atributos":"write","productos":"write","categorias":"write","import":"write","mapping":"write","workflows":"write","canales":"write","gdsn":"write","dam":"write","usuarios":"write","configuracion":"write","compliance":"write"}', true),
  ('IT_ADMIN', 'Administración técnica',
   '{"dashboard":"read","atributos":"write","productos":"write","categorias":"write","import":"write","mapping":"write","workflows":"write","canales":"write","gdsn":"write","dam":"write","usuarios":"write","configuracion":"write","compliance":"write"}', true),
  ('MARKETING', 'Enriquecimiento de fichas y contenidos',
   '{"dashboard":"read","productos":"write","dam":"write","workflows":"write","categorias":"read","atributos":"read","compliance":"read"}', true),
  ('LOGISTICA', 'Datos logísticos, importación y canales',
   '{"dashboard":"read","import":"write","canales":"write","gdsn":"write","productos":"read"}', true),
  ('TECNICO_LEGAL', 'Atributos técnicos, legales y compliance',
   '{"dashboard":"read","atributos":"write","workflows":"write","compliance":"write","productos":"read"}', true),
  ('DAM_MANAGER', 'Gestión de activos digitales',
   '{"dashboard":"read","dam":"write","productos":"write"}', true);

insert into public.compliance_regulations
  (code, name, description, icon, color, deadline_label, check_type, required_attributes, recommended_attributes, banned_terms, sort_order)
values
  ('dpp', 'DPP / ESPR', 'Pasaporte Digital de Producto', '🏷️', '#3C9DFF', '~2027 (textil)', 'fields',
   '{composicion_fibras}', '{material_reciclado_pct,guia_reparacion}', '{}', 1),
  ('textil', 'Reg. 1007/2011', 'Etiquetado textil online', '🧵', '#8b5cf6', 'En vigor', 'fields',
   '{composicion_fibras,pais_fabricacion,instrucciones_cuidado}', '{}', '{}', 2),
  ('omnibus', 'Directiva Omnibus', 'Transparencia de precios', '💶', '#f59e0b', 'En vigor', 'fields',
   '{precio_referencia_30d}', '{}', '{}', 3),
  ('eaa', 'EAA 2025', 'Accesibilidad web', '♿', '#10b981', 'Jun 2025', 'fields',
   '{texto_alternativo_imagen}', '{}', '{}', 4),
  ('greenclaims', 'Green Claims', 'Declaraciones medioambientales', '🌿', '#10b981', '~2026-2027', 'banned_terms',
   '{}', '{}', '{sostenible,sustainability,sustainable,eco-friendly,ecofriendly,"respetuoso con el medio ambiente","neutro en carbono","carbon neutral",carbon-neutral,"huella cero","zero impact","impacto cero",verde,"green product","producto verde",ecologico,"responsable con el planeta","planeta mejor","fabricacion responsable","100% natural","completamente natural","totalmente sostenible","amigable con el entorno","low impact","bajo impacto","sin contaminar","limpio para el planeta",conscious,consciente}', 5),
  ('aiact', 'AI Act', 'Transparencia IA', '🤖', '#6366f1', '2026', 'manual', '{}', '{}', '{}', 6);

-- Plan por defecto para nuevos registros. Precios y planes de pago los
-- defines tú desde el panel de superadmin.
insert into public.plans (code, name, description, price_cents, trial_days, is_default, sort_order)
values ('trial', 'Prueba', 'Periodo de prueba gratuito', 0, 14, true, 0);
