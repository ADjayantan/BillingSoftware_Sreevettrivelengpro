import { PageHead } from '@/components/page-head';
import { Pager } from '@/components/pager';
import { listExpenses, listSuppliers } from '@/lib/data';
import { expenseFigures } from '@/lib/expense-figures';
import { istDate } from '@/lib/india';
import { pageQuery } from '@/lib/page-query';
import { PAGE_SIZE } from '@/lib/schemas/common';
import { createClient } from '@/lib/supabase/server';
import { ExpensesScreen } from './screen';

export const dynamic = 'force-dynamic';

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const db = await createClient();
  const today = istDate(new Date());
  const [expenses, suppliers, params] = await Promise.all([
    listExpenses(db),
    listSuppliers(db),
    searchParams,
  ]);
  const openNew = 'new' in params;
  const { page: requested } = await pageQuery(searchParams);
  const page = Math.min(requested, Math.max(1, Math.ceil(expenses.length / PAGE_SIZE)));
  const end = page * PAGE_SIZE;

  return (
    <>
      <PageHead
        title="Expenses & Suppliers"
        note="Track raw material steel rod purchases, input GST, tooling, electricity, wages and supplier bills."
      />
      <ExpensesScreen
        expenses={expenses.slice(end - PAGE_SIZE, end)}
        suppliers={suppliers}
        figures={expenseFigures(expenses)}
        pager={<Pager path="/expenses" page={page} hasMore={end < expenses.length} />}
        today={today}
        startOpen={openNew}
      />
    </>
  );
}
