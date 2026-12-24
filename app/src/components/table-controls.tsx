/* Sortable column headers and a pager for the query screens. They are plain links, so the page needs no JavaScript
   and every sorted, filtered or paged view has an address that can be bookmarked or shared. */
import Link from 'next/link';
import { qs, type Params } from '@/lib/query-string';

export function SortTh({ label, k, sort, dir, base, params, className }: { label: string; k: string; sort: string; dir: string; base: string; params: Params; className?: string }) {
  const on = sort === k, next = on && dir === 'asc' ? 'desc' : 'asc';
  return (
    <th scope="col" className={className} aria-sort={on ? (dir === 'asc' ? 'ascending' : 'descending') : undefined}>
      <Link href={`${base}${qs(params, { sort: k, dir: next, page: 1 })}`} style={{ color: 'inherit', textDecoration: 'none', whiteSpace: 'nowrap' }}
        aria-label={`Sort by ${label}${on ? (dir === 'asc' ? ', now ascending' : ', now descending') : ''}`}>
        {label}<span aria-hidden="true" style={{ opacity: on ? 1 : 0.3 }}> {on ? (dir === 'asc' ? '▲' : '▼') : '↕'}</span>
      </Link>
    </th>
  );
}

export function Pager({ base, params, page, pages, total, size, noun }: { base: string; params: Params; page: number; pages: number; total: number; size: number; noun: string }) {
  if (!total) return null;
  const from = (page - 1) * size + 1, to = Math.min(total, page * size);
  return (
    <nav className="row between wrap mt3" aria-label="Pages">
      <p className="xs muted" role="status">Showing {from} to {to} of {total} {noun}</p>
      <div className="acts">
        {page > 1 ? <Link className="btn o sm" href={`${base}${qs(params, { page: page - 1 })}`} rel="prev">Previous</Link> : <span className="btn o sm" aria-disabled="true" style={{ opacity: 0.4 }}>Previous</span>}
        <span className="xs" style={{ alignSelf: 'center' }}>Page {page} of {pages}</span>
        {page < pages ? <Link className="btn o sm" href={`${base}${qs(params, { page: page + 1 })}`} rel="next">Next</Link> : <span className="btn o sm" aria-disabled="true" style={{ opacity: 0.4 }}>Next</span>}
      </div>
    </nav>
  );
}
