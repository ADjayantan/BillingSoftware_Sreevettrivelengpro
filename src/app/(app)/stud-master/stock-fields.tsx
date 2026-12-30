'use client';

import type { KeyboardEvent } from 'react';
import type { ProductForm } from '@/lib/product-form';

export function StockFields({ form, patch, locked, onLastKey }: {
  form: ProductForm;
  patch: (change: Partial<ProductForm>) => void;
  locked: boolean;
  onLastKey: (event: KeyboardEvent<HTMLInputElement>) => void;
}) {
  return (
    <section className="cbox citems" aria-label="Stock Details">
      <span className="ccap">Stock Details</span>
      <div className="stock-grid">
        <label className="clabel" htmlFor="stockDate">Stock Date</label>
        <input id="stockDate" data-box="stockDate" className="cfield" type="date" disabled={locked} value={form.stockDate}
          onChange={(e) => patch({ stockDate: e.target.value })} />
        <label className="clabel" htmlFor="openingStock">Balance Stock</label>
        <input id="openingStock" data-box="openingStock" className="cfield cnum" inputMode="decimal" maxLength={13}
          autoComplete="off" disabled={locked} value={form.openingStock} onKeyDown={onLastKey}
          onChange={(e) => patch({ openingStock: e.target.value.trim() })} />
      </div>
    </section>
  );
}
