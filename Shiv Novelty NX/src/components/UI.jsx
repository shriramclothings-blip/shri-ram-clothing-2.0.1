import { Link } from 'react-router-dom';
import { ArrowRight, ChevronRight } from 'lucide-react';

export function Breadcrumbs({ items = [] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex items-center flex-wrap gap-1.5 text-xs text-[#665F73] mb-4">
      <Link to="/" className="hover:text-[#2D0A4E] transition-colors">Home</Link>
      {items.map((item, idx) => (
        <span key={idx} className="inline-flex items-center gap-1.5">
          <ChevronRight className="w-3 h-3 text-[#A59EB0]" />
          {item.to ? (
            <Link to={item.to} className="hover:text-[#2D0A4E] transition-colors">{item.label}</Link>
          ) : (
            <span className="text-[#141218] font-semibold truncate max-w-[260px]">{item.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

export function SectionHeader({ eyebrow, title, subtitle, actionLabel, actionTo }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-5">
      <div>
        {eyebrow && (
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#7A1442] mb-1">
            {eyebrow}
          </p>
        )}
        <h2 className="text-xl sm:text-2xl font-extrabold text-[#141218] tracking-[-0.02em]">
          {title}
        </h2>
        {subtitle && <p className="text-xs sm:text-sm text-[#665F73] mt-0.5">{subtitle}</p>}
      </div>
      {actionLabel && actionTo && (
        <Link
          to={actionTo}
          className="inline-flex items-center gap-1 text-xs sm:text-sm font-bold text-[#2D0A4E] hover:text-[#7A1442] transition-colors shrink-0 self-start sm:self-end"
        >
          {actionLabel} <ArrowRight className="w-4 h-4" />
        </Link>
      )}
    </div>
  );
}

export function ProductSkeletonGrid({ count = 6, className = 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6' }) {
  return (
    <div className={`grid ${className} gap-3.5 lg:gap-4`}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rounded-xl border border-[#E8E4EE] bg-white overflow-hidden animate-pulse">
          <div className="aspect-square bg-[#F2F0F5]" />
          <div className="p-3.5 space-y-2.5">
            <div className="h-2.5 w-16 bg-[#EDEAF2] rounded" />
            <div className="h-3.5 w-full bg-[#EDEAF2] rounded" />
            <div className="h-3.5 w-2/3 bg-[#EDEAF2] rounded" />
            <div className="h-4 w-20 bg-[#E4DFEC] rounded mt-2" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ Icon, title, description, primaryLabel, primaryTo, secondaryLabel, secondaryTo, onPrimary }) {
  return (
    <div className="rounded-xl border border-dashed border-[#D5CFE0] bg-[#FAF9FC] px-6 py-12 sm:py-16 text-center">
      {Icon && (
        <div className="w-12 h-12 rounded-xl bg-[#EFE9F6] text-[#2D0A4E] flex items-center justify-center mx-auto mb-3.5">
          <Icon className="w-6 h-6" strokeWidth={1.7} />
        </div>
      )}
      <h3 className="text-base sm:text-lg font-extrabold text-[#141218]">{title}</h3>
      {description && <p className="text-xs sm:text-sm text-[#665F73] max-w-md mx-auto mt-1.5 leading-relaxed">{description}</p>}
      {(primaryLabel || secondaryLabel) && (
        <div className="mt-5 flex items-center justify-center gap-3 flex-wrap">
          {primaryTo ? (
            <Link to={primaryTo} className="snnx-btn-primary">{primaryLabel}</Link>
          ) : primaryLabel ? (
            <button onClick={onPrimary} className="snnx-btn-primary">{primaryLabel}</button>
          ) : null}
          {secondaryTo && (
            <Link to={secondaryTo} className="snnx-btn-outline">{secondaryLabel}</Link>
          )}
        </div>
      )}
    </div>
  );
}

export function StatusBadge({ status }) {
  const s = String(status || '').toLowerCase();
  const styles = {
    delivered: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    shipped: 'bg-blue-50 text-blue-700 border-blue-200',
    processing: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    confirmed: 'bg-[#F3EBF9] text-[#2D0A4E] border-[#E0D1EF]',
    pending: 'bg-amber-50 text-amber-800 border-amber-200',
    cancelled: 'bg-rose-50 text-rose-700 border-rose-200',
    refunded: 'bg-slate-100 text-slate-700 border-slate-200',
  };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-[11px] font-bold uppercase tracking-wide ${styles[s] || 'bg-slate-100 text-slate-700 border-slate-200'}`}>
      {status}
    </span>
  );
}
