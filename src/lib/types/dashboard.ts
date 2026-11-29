/** Forma del JSON devuelto por public.dashboard_metrics() */
export type DashboardMetrics = {
  products: {
    total: number;
    published: number;
    draft: number;
    incomplete: number;
    created_this_month: number;
    avg_completeness: number | null;
  };
  compliance: { avg_score: number | null; non_publishable: number };
  workflows: { active: number; pending: number; blocked: number };
  channels: {
    total: number;
    connected: number;
    by_channel: { id: string; name: string; status: string; published: number }[];
  };
  activity: {
    id: number;
    module: string;
    action: string;
    message: string;
    created_at: string;
    user_name: string | null;
  }[];
};
