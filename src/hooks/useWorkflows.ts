'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import type { Json } from '@/lib/types/database';
import type { Stage, Workflow, WorkflowEvent, WorkflowPriority, WorkflowTemplate } from '@/lib/workflows';

export type WorkflowStats = { active: number; pending: number; completed: number; rejected: number; blocked: number; overdue: number; mine: number };
export type Person = { id: string; name: string; role_id: string };
export type RoleRef = { id: string; name: string };
export type TemplateInput = Omit<WorkflowTemplate, 'id' | 'updated_at'>;

const PAGE = 1000;

export function friendlyWorkflowError(e: { code?: string; message: string }) {
  if (e.code === '23505') return 'Ya existe una plantilla con ese nombre.';
  if (e.code === '42501') return e.message.includes('asignada') ? e.message : 'No tienes permiso para realizar esta acción.';
  return e.message;
}

export function useWorkflows(productId?: string) {
  const supabase = useMemo(() => createClient(), []);
  const user = useCurrentUser();
  const orgId = user.organization.id;

  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [templates, setTemplates] = useState<WorkflowTemplate[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [roles, setRoles] = useState<RoleRef[]>([]);
  const [stats, setStats] = useState<WorkflowStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const all: Workflow[] = [];
    for (let from = 0; ; from += PAGE) {
      let q = supabase.from('workflows')
        .select('id, name, description, status, priority, stages, stage_index, current_stage, assigned_to, assigned_role, stage_due_at, due_date, on_complete, completed_at, created_at, updated_at, template_id, product:products(id, sku, name, status)')
        .eq('organization_id', orgId).order('completed_at', { ascending: false, nullsFirst: true }).order('updated_at', { ascending: false })
        .range(from, from + PAGE - 1);
      if (productId) q = q.eq('product_id', productId);
      const { data, error } = await q;
      if (error) {
        setError(friendlyWorkflowError(error));
        setLoading(false);
        return;
      }
      all.push(...((data ?? []) as unknown as Workflow[]));
      if (!data || data.length < PAGE) break;
    }
    const [tpl, team, rl, st] = await Promise.all([
      supabase.from('workflow_templates').select('id, name, description, stages, trigger, on_complete, default_priority, is_active, updated_at')
        .eq('organization_id', orgId).order('name'),
      supabase.from('users').select('id, full_name, email, role_id, status').eq('organization_id', orgId).order('full_name'),
      supabase.from('roles').select('id, name').order('name'),
      supabase.rpc('workflow_stats'),
    ]);
    setWorkflows(all);
    setTemplates((tpl.data ?? []) as unknown as WorkflowTemplate[]);
    setPeople((team.data ?? []).filter((u) => u.status === 'active').map((u) => ({ id: u.id, name: u.full_name || u.email, role_id: u.role_id })));
    setRoles(rl.data ?? []);
    setStats((st.data ?? null) as WorkflowStats | null);
    setError(null);
    setLoading(false);
  }, [supabase, orgId, productId]);

  useEffect(() => {
    load();
  }, [load]);

  async function saveTemplate(input: TemplateInput, id?: string) {
    const row = { ...input, stages: input.stages.map(cleanStage) as unknown as NonNullable<Json> };
    const { error } = id
      ? await supabase.from('workflow_templates').update(row).eq('id', id)
      : await supabase.from('workflow_templates').insert({ ...row, organization_id: orgId, created_by: user.id });
    if (error) return friendlyWorkflowError(error);
    await load();
    return null;
  }

  async function deleteTemplate(id: string) {
    const { error } = await supabase.from('workflow_templates').delete().eq('id', id);
    if (error) return friendlyWorkflowError(error);
    await load();
    return null;
  }

  async function start(templateId: string, productIdToStart: string | null, opts: { priority?: WorkflowPriority; due?: string | null; comment?: string }) {
    const { data, error } = await supabase.rpc('start_workflow', {
      p_template: templateId, p_product: productIdToStart as string, p_priority: opts.priority, p_due: opts.due || undefined, p_comment: opts.comment || undefined,
    });
    if (error) return { error: friendlyWorkflowError(error) };
    await load();
    return { id: data as string, error: null };
  }

  /** approve | return | reject | block | unblock | reassign | comment */
  async function act(id: string, action: string, comment?: string, userId?: string | null) {
    const { error } = await supabase.rpc('workflow_action', {
      p_workflow: id, p_action: action, p_comment: comment || undefined, p_user: userId ?? undefined,
    });
    if (error) return friendlyWorkflowError(error);
    await load();
    return null;
  }

  async function deleteWorkflow(id: string) {
    const { error } = await supabase.rpc('delete_workflow', { p_workflow: id });
    if (error) return friendlyWorkflowError(error);
    await load();
    return null;
  }

  const events = useCallback(async (workflowId: string): Promise<WorkflowEvent[]> => {
    const { data } = await supabase.from('workflow_events').select('id, action, comment, from_stage, to_stage, created_at, user_id')
      .eq('workflow_id', workflowId).order('created_at', { ascending: false });
    return data ?? [];
  }, [supabase]);

  return { workflows, templates, people, roles, stats, loading, error, reload: load, saveTemplate, deleteTemplate, start, act, deleteWorkflow, events };
}

function cleanStage(s: Stage): Stage {
  return {
    name: s.name.trim(),
    ...(s.role_id ? { role_id: s.role_id } : {}),
    ...(s.user_id ? { user_id: s.user_id } : {}),
    ...(s.sla_days ? { sla_days: s.sla_days } : {}),
    ...(s.checks?.length ? { checks: s.checks } : {}),
  };
}
