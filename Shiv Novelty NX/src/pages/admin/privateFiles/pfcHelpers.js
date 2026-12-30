// Shared helpers and monochromatic design tokens for Private File Collection Admin UI

export const STATUS_OPTIONS = [
  { value: 'draft', label: 'Draft' },
  { value: 'link_generated', label: 'Link Generated' },
  { value: 'link_opened', label: 'Link Opened' },
  { value: 'uploading', label: 'Uploading' },
  { value: 'partially_submitted', label: 'Partially Submitted' },
  { value: 'submitted', label: 'Submitted' },
  { value: 'under_review', label: 'Under Review' },
  { value: 'additional_documents_required', label: 'Additional Docs Required' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'completed', label: 'Completed' },
  { value: 'expired', label: 'Expired' },
  { value: 'revoked', label: 'Revoked' },
];

export const STATUS_LABEL_MAP = Object.fromEntries(STATUS_OPTIONS.map((s) => [s.value, s.label]));

/**
 * Strictly monochromatic enterprise badge styles.
 */
export function getStatusBadgeStyle(status) {
  switch (status) {
    case 'completed':
    case 'approved':
    case 'verified':
      return { background: '#0a0a0a', color: '#ffffff', border: '1px solid #0a0a0a' };
    case 'submitted':
    case 'under_review':
      return { background: '#27272a', color: '#fafafa', border: '1px solid #27272a' };
    case 'uploading':
    case 'partially_submitted':
    case 'link_opened':
    case 'link_generated':
      return { background: '#f4f4f5', color: '#18181b', border: '1px solid #d4d4d8' };
    case 'additional_documents_required':
    case 'replacement_requested':
      return { background: '#ffffff', color: '#0a0a0a', border: '1.5px solid #0a0a0a' };
    case 'rejected':
    case 'revoked':
      return { background: '#18181b', color: '#a1a1aa', border: '1px dashed #52525b' };
    case 'expired':
      return { background: '#fafafa', color: '#71717a', border: '1px dashed #d4d4d8' };
    case 'draft':
    default:
      return { background: '#ffffff', color: '#52525b', border: '1px solid #e4e4e7' };
  }
}

export const EXTENSION_GROUPS = [
  { group: 'Documents', exts: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'txt'] },
  { group: 'Images', exts: ['jpg', 'jpeg', 'png', 'webp', 'heic'] },
  { group: 'Other Files', exts: ['zip', 'rar', 'mp4', 'mov'] },
];

export const ALL_EXTENSIONS = EXTENSION_GROUPS.flatMap((g) => g.exts);

export function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (n <= 0) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateOnly(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatTimeOnly(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function resolveBackendFileUrl(relativeUrl) {
  if (!relativeUrl) return '';
  if (/^https?:\/\//i.test(relativeUrl)) return relativeUrl;
  const isProd = import.meta.env.MODE === 'production';
  const origin = isProd
    ? 'https://shri-ram-clothing-2-0-1.onrender.com'
    : (import.meta.env.VITE_BACKEND_URL || '');
  return `${origin}${relativeUrl}`;
}

// Monochromatic style primitives
export const mono = {
  card: {
    background: '#ffffff',
    border: '1px solid #e4e4e7',
    borderRadius: 6,
  },
  cardMuted: {
    background: '#fafafa',
    border: '1px solid #e4e4e7',
    borderRadius: 6,
  },
  input: {
    width: '100%',
    boxSizing: 'border-box',
    padding: '8px 11px',
    border: '1px solid #d4d4d8',
    borderRadius: 4,
    background: '#ffffff',
    color: '#0a0a0a',
    fontSize: 13,
    outline: 'none',
    fontFamily: "'Inter', sans-serif",
  },
  label: {
    display: 'block',
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    color: '#52525b',
    marginBottom: 5,
  },
  btnPrimary: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: '8px 14px',
    background: '#0a0a0a',
    color: '#ffffff',
    border: '1px solid #0a0a0a',
    borderRadius: 4,
    fontSize: 12,
    fontWeight: 600,
    letterSpacing: '0.02em',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  },
  btnSecondary: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: '8px 13px',
    background: '#ffffff',
    color: '#18181b',
    border: '1px solid #d4d4d8',
    borderRadius: 4,
    fontSize: 12,
    fontWeight: 500,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  },
  btnGhost: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    padding: '6px 9px',
    background: 'transparent',
    color: '#3f3f46',
    border: '1px solid transparent',
    borderRadius: 4,
    fontSize: 12,
    fontWeight: 500,
    cursor: 'pointer',
  },
  th: {
    padding: '10px 12px',
    fontSize: 10.5,
    fontWeight: 700,
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
    color: '#52525b',
    textAlign: 'left',
    borderBottom: '1px solid #e4e4e7',
    background: '#fafafa',
    whiteSpace: 'nowrap',
  },
  td: {
    padding: '11px 12px',
    fontSize: 12.5,
    color: '#18181b',
    borderBottom: '1px solid #f4f4f5',
    verticalAlign: 'middle',
  },
};
