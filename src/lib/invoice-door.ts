/**
 * The door to Durga's Sales Invoice, as offline.ts is the offline engine's. It is loaded here and nowhere
 * else: by the billing page, and by the frame of every page before this device's offline copy is made
 * (offline-bar.tsx), so that the files the page asks for without internet are the ones the copy has.
 */
import type * as Invoice from '@/app/(app)/billing/screen';

export const loadInvoice = (): Promise<typeof Invoice> => import('@/app/(app)/billing/screen');
