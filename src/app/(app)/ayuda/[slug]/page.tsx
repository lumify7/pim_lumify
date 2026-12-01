import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { DOCS, findDoc } from '@/lib/docs';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  return { title: findDoc(slug)?.title ?? 'Ayuda' };
}

export default async function DocPage({ params }: { params: Promise<{ slug: string }> }) {
  await requireUser();
  const { slug } = await params;
  const doc = findDoc(slug);
  if (!doc) notFound();
  const idx = DOCS.findIndex((d) => d.slug === doc.slug);
  const next = DOCS[idx + 1];

  return (
    <div className="page" style={{ maxWidth: 860 }}>
      <ModulePageHeader icon={doc.icon} iconBg="rgba(99,102,241,0.12)" title={doc.title}
        subtitle={<><Link href="/ayuda" style={{ color: 'var(--accent)' }}>Centro de ayuda</Link> · {doc.summary}</>}
        actions={doc.href ? <Link className="btn-secondary" href={doc.href}>Ir al módulo →</Link> : undefined} />
      {doc.sections.map((s) => (
        <section key={s.heading} className="panel" style={{ marginBottom: 14 }}>
          <div className="panel-title">{s.heading}</div>
          {s.paragraphs?.map((p) => <p key={p} style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--text-secondary)', margin: '0 0 8px' }}>{p}</p>)}
          {s.steps && <ol style={{ margin: 0, paddingLeft: 20, fontSize: 14, lineHeight: 1.8, color: 'var(--text-secondary)' }}>{s.steps.map((x) => <li key={x}>{x}</li>)}</ol>}
          {s.tips && <ul style={{ margin: 0, paddingLeft: 20, fontSize: 14, lineHeight: 1.8, color: 'var(--text-secondary)' }}>{s.tips.map((x) => <li key={x}>{x}</li>)}</ul>}
          {s.code && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {s.code.map((c) => <code key={c} style={{ fontFamily: 'var(--font-dm-mono)', fontSize: 12, padding: '8px 10px', background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 6, color: '#8b5cf6' }}>{c}</code>)}
              <Link href="/ayuda/formulas" style={{ color: 'var(--accent)', fontSize: 13 }}>Ver todas las fórmulas →</Link>
            </div>
          )}
        </section>
      ))}
      <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
        <Link className="btn-secondary" href="/ayuda">← Centro de ayuda</Link>
        {next && <Link className="btn-secondary" href={`/ayuda/${next.slug}`} style={{ marginLeft: 'auto' }}>{next.title} →</Link>}
        <Link className="btn-primary" href="/ayuda/soporte?nuevo=1">🎧 Contactar con soporte</Link>
      </div>
    </div>
  );
}
