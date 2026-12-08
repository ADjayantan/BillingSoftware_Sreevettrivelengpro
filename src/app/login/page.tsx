import { Drawing } from '@/components/drawing';
import { GEAR } from '@/lib/bill-art';
import { ClassicLogin } from './classic-login';

/** Durga's Login (specs/durga-login-plan.md), the only sign-in on every device (specs/durga-everywhere-plan.md). */
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams;
  const after = typeof next === 'string' ? next : '';
  return (
    <main>
      <ClassicLogin next={after} mark={<Drawing art={GEAR} className="size-[18px]" />} gear={<Drawing art={GEAR} className="size-[132px]" />} />
    </main>
  );
}
