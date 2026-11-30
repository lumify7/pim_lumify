/** Utilidades puras del módulo de Workflows. */
import type { Database } from '@/lib/types/database';

export type WorkflowStatus = Database['public']['Enums']['workflow_status'];
export type WorkflowPriority = Database['public']['Enums']['workflow_priority'];
export type StageCheck = 'compliance' | 'complete' | 'image';

export type Stage = { name: string; role_id?: string | null; user_id?: string | null; sla_days?: number | null; checks?: StageCheck[] };

export type WorkflowTemplate = {
  id: string; name: string; description: string | null; stages: Stage[];
  trigger: 'manual' | 'product_created'; on_complete: 'none' | 'publish';
  default_priority: WorkflowPriority; is_active: boolean; updated_at: string;
};

export type Workflow = {
  id: string; name: string; description: string | null; status: WorkflowStatus; priority: WorkflowPriority;
  stages: Stage[]; stage_index: number; current_stage: string | null;
  assigned_to: string | null; assigned_role: string | null; stage_due_at: string | null; due_date: string | null;
  on_complete: string; completed_at: string | null; created_at: string; updated_at: string; template_id: string | null;
  product: { id: string; sku: string; name: string; status: string } | null;
};

export type WorkflowEvent = {
  id: string; action: string; comment: string | null; from_stage: string | null; to_stage: string | null;
  created_at: string; user_id: string | null;
};

export const STATUS: Record<WorkflowStatus, { label: string; tag: string }> = {
  pending: { label: 'Pendiente', tag: 'tag-amber' },
  in_progress: { label: 'En curso', tag: 'tag-green' },
  approved: { label: 'Completado', tag: 'tag-indigo' },
  rejected: { label: 'Rechazado', tag: 'tag-gray' },
  blocked: { label: 'Bloqueado', tag: 'tag-red' },
};

export const PRIORITY: Record<WorkflowPriority, { label: string; tag: string }> = {
  high: { label: 'Alta', tag: 'tag-red' },
  normal: { label: 'Normal', tag: 'tag-blue' },
  low: { label: 'Baja', tag: 'tag-gray' },
};

export const CHECKS: { value: StageCheck; label: string }[] = [
  { value: 'compliance', label: 'Cumple compliance' },
  { value: 'complete', label: 'Ficha completa al 100 %' },
  { value: 'image', label: 'Tiene imagen principal' },
];

export const EVENT_LABEL: Record<string, string> = {
  create: 'Iniciado', approve: 'Aprobado', reject: 'Devuelto / rechazado', comment: 'Comentario',
  reassign: 'Reasignado', block: 'Bloqueado', unblock: 'Desbloqueado',
};

/** Plantilla de ejemplo para empezar (se puede editar antes de guardar). */
export function starterTemplate(roles: { id: string; name: string }[]): Omit<WorkflowTemplate, 'id' | 'updated_at'> {
  const role = (n: string) => roles.find((r) => r.name === n)?.id ?? null;
  return {
    name: 'Lanzamiento de producto', description: 'Enriquecer, revisar y publicar un producto nuevo',
    trigger: 'manual', on_complete: 'publish', default_priority: 'normal', is_active: true,
    stages: [
      { name: 'Enriquecimiento', role_id: role('MARKETING'), sla_days: 5, checks: ['complete'] },
      { name: 'Revisión legal', role_id: role('TECNICO_LEGAL'), sla_days: 2, checks: ['compliance'] },
      { name: 'Aprobación final', role_id: role('PIM_MANAGER'), sla_days: 1, checks: ['compliance', 'image'] },
    ],
  };
}

export function isOverdue(w: Pick<Workflow, 'stage_due_at' | 'completed_at'>, now = new Date()) {
  return !w.completed_at && Boolean(w.stage_due_at) && new Date(w.stage_due_at!) < now;
}

/** ¿Es una tarea mía? (asignada a mí, o a mi rol sin persona concreta) */
export function isMine(w: Pick<Workflow, 'assigned_to' | 'assigned_role' | 'completed_at'>, userId: string, roleId: string) {
  return !w.completed_at && (w.assigned_to === userId || (!w.assigned_to && w.assigned_role === roleId));
}

/** Valida una plantilla antes de guardarla; devuelve el error o null. */
export function validateTemplate(t: Pick<WorkflowTemplate, 'name' | 'stages'>): string | null {
  if (!t.name.trim()) return 'Ponle un nombre a la plantilla.';
  if (!t.stages.length) return 'Añade al menos una etapa.';
  if (t.stages.length > 12) return 'Máximo 12 etapas.';
  const empty = t.stages.findIndex((s) => !s.name.trim());
  if (empty !== -1) return `La etapa ${empty + 1} no tiene nombre.`;
  const bad = t.stages.findIndex((s) => s.sla_days != null && (!Number.isInteger(s.sla_days) || s.sla_days < 0 || s.sla_days > 365));
  if (bad !== -1) return `El plazo de la etapa ${bad + 1} debe ser un número de días entre 0 y 365.`;
  return null;
}
