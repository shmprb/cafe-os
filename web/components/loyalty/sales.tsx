import type { Sale } from "@/lib/api";
import { dateTime, money } from "./format";
import { Status } from "./ui";

export function SalesTable({ sales, onSelect }: { sales: Sale[]; onSelect?: (sale: Sale) => void }) {
  return <div className="loyal-table-wrap" tabIndex={0} role="region" aria-label="Transaction results"><table className="loyal-table">
    <thead><tr><th scope="col">Receipt</th>{onSelect && <th scope="col">Customer</th>}<th scope="col">Paid subtotal</th><th scope="col">Points</th><th scope="col">Status</th>{onSelect && <th scope="col">Details</th>}</tr></thead>
    <tbody>{sales.map((sale) => <tr key={sale.id}>
      <td><strong>{sale.receipt}</strong><br/><small>{sale.outlet} · {dateTime(sale.at)}</small></td>
      {onSelect && <td>{sale.name}</td>}
      <td>{money(sale.eligible)}</td>
      <td><strong>+{sale.earned}</strong>{sale.spent ? <><br /><small>−{sale.spent} · {sale.item}</small></> : null}</td>
      <td><Status status={sale.status} /></td>
      {onSelect && <td><button type="button" className="loyal-btn-alt" onClick={() => onSelect(sale)} aria-label={`View receipt ${sale.receipt}`}>View</button></td>}
    </tr>)}</tbody>
  </table></div>;
}

export function Pager({ page, next, disabled, onChange }: { page: number; next: boolean; disabled?: boolean; onChange: (page: number) => void }) {
  if (page === 0 && !next) return null;
  return <nav className="loyal-actions" aria-label="Result pages">
    <button type="button" className="loyal-btn-alt" disabled={!page || disabled} onClick={() => onChange(page - 1)}>Previous</button>
    <span className="loyal-muted">Page {page + 1}</span>
    <button type="button" className="loyal-btn-alt" disabled={!next || disabled} onClick={() => onChange(page + 1)}>Next</button>
  </nav>;
}
