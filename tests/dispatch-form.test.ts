// How a challan's goods go and where they are (specs/durga-dc-plan.md): StudFlow's own, beside Durga's
// Delivery Challan. Practice names and numbers only.
import { describe, expect, it } from 'vitest';
import { DISPATCH_SAY, dispatchChanges, dispatchFromDelivery, dispatchProblem, type DispatchForm } from '@/lib/dispatch-form';
import { STEP } from '@/lib/goods-steps';
import type { ChallanFound } from '@/lib/schemas/orders';

const stored: ChallanFound['delivery'] = {
  id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', dc_no: 'DC/26-27/0014', dc_date: '2026-12-05', transport_mode: 'own_vehicle',
  vehicle_no: 'TN99ZZ0000', driver_name: 'R. Kumar', driver_phone: '9800000004', lr_number: null,
  freight_paid_by: 'seller', freight_amount: '0.00', delivery_address: null, status: 'packed', dispatched_at: null, delivered_at: null,
};

describe('Dispatch Details', () => {
  const as = (change: Partial<DispatchForm>): DispatchForm => ({ ...dispatchFromDelivery(stored), ...change });

  it('starts from the challan as it is stored', () => {
    expect(dispatchFromDelivery(stored)).toEqual({ mode: 'own_vehicle', vehicle: 'TN99ZZ0000', driver: 'R. Kumar', phone: '9800000004', lr: '', status: 'packed' });
  });

  it('sends only what changed, written as the server keeps it', () => {
    expect(dispatchChanges(stored, as({}))).toEqual({});
    expect(dispatchChanges(stored, as({ vehicle: 'tn 99 zz-0000', driver: ' R. Kumar ', phone: '98000 00004' }))).toEqual({});
    expect(dispatchChanges(stored, as({ vehicle: 'tn 38 ab-1234', phone: '98000-11111', lr: ' LR-9 ', status: 'dispatched', mode: 'transporter' }))).toEqual({
      vehicle_no: 'TN38AB1234', driver_phone: '9800011111', lr_number: 'LR-9', status: 'dispatched', transport_mode: 'transporter',
    });
  });

  it('clears a box that was emptied', () => {
    expect(dispatchChanges(stored, as({ vehicle: ' ', driver: '', phone: '' }))).toEqual({ vehicle_no: null, driver_name: null, driver_phone: null });
  });

  it('refuses what the server would, in its words, on the box to fix', () => {
    expect(dispatchProblem(as({}))).toBeNull();
    expect(dispatchProblem(as({ vehicle: '', phone: '' }))).toBeNull();
    expect(dispatchProblem(as({ phone: '+91 98000 00004' }))).toBeNull();
    for (const vehicle of ['TN3', 'TN#38AB', 'TN38AB12345678901']) expect(dispatchProblem(as({ vehicle })), vehicle).toEqual({ box: 'vehicle', say: DISPATCH_SAY.badVehicle });
    for (const phone of ['12345', '98000 0000x']) expect(dispatchProblem(as({ phone })), phone).toEqual({ box: 'phone', say: DISPATCH_SAY.badPhone });
  });

  it('shows where the goods are as a sign and words', () => {
    expect(Object.entries(STEP).map(([step, { sign, text }]) => `${step}: ${sign} ${text}`)).toEqual(['pending: ○ Not packed', 'packed: ▣ Packed', 'dispatched: ➜ On the way', 'delivered: ✓ Delivered']);
  });
});
