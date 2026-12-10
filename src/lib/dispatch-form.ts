/**
 * How a challan's goods go and where they are: StudFlow's own, beside Durga's Delivery Challan
 * (specs/durga-dc-plan.md). What was typed, what changed, and what the route would refuse. Pure.
 */
import type { ChallanFound } from './schemas/orders';

type Delivery = ChallanFound['delivery'];

export const DISPATCH_SAY = {
  saved: 'Dispatch Details saved',
  notSaved: 'Dispatch Details Not Saved',
  nothingChanged: 'Nothing was changed',
  // The server's own rules (schemas/invoices.ts, schemas/common.ts), said before it is asked.
  badVehicle: 'Vehicle number looks like TN38AB1234',
  badPhone: 'Driver phone: use 10 to 15 digits',
} as const;

export interface DispatchForm {
  mode: Delivery['transport_mode'];
  vehicle: string;
  driver: string;
  phone: string;
  lr: string;
  status: Delivery['status'];
}
export type DispatchBox = keyof DispatchForm;
export type DispatchPatch = Partial<Pick<Delivery, 'transport_mode' | 'vehicle_no' | 'driver_name' | 'driver_phone' | 'lr_number' | 'status'>>;

export const dispatchFromDelivery = (delivery: Delivery): DispatchForm => ({
  mode: delivery.transport_mode,
  vehicle: delivery.vehicle_no ?? '',
  driver: delivery.driver_name ?? '',
  phone: delivery.driver_phone ?? '',
  lr: delivery.lr_number ?? '',
  status: delivery.status,
});

/** As the server keeps them: a vehicle in capitals without spaces or dashes, a phone in digits; empty is none. */
const vehicleOf = (typed: string): string | null => typed.trim().toUpperCase().replace(/[\s-]/g, '') || null;
const phoneOf = (typed: string): string | null => typed.trim().replace(/[\s-]/g, '') || null;
const textOf = (typed: string): string | null => typed.trim() || null;

/**
 * Only what this screen changed: another PC may have changed the rest since it was opened, and
 * PATCH /api/deliveries writes only the keys it is sent.
 */
export function dispatchChanges(delivery: Delivery, form: DispatchForm): DispatchPatch {
  const typed: Required<DispatchPatch> = {
    transport_mode: form.mode,
    vehicle_no: vehicleOf(form.vehicle),
    driver_name: textOf(form.driver),
    driver_phone: phoneOf(form.phone),
    lr_number: textOf(form.lr),
    status: form.status,
  };
  return Object.fromEntries(Object.entries(typed).filter(([key, value]) => delivery[key as keyof DispatchPatch] !== value)) as DispatchPatch;
}

/** What the server would refuse, in its words, and the box to fix; null when it may be saved. */
export function dispatchProblem(form: DispatchForm): { box: DispatchBox; say: string } | null {
  const vehicle = vehicleOf(form.vehicle);
  if (vehicle !== null && !/^[A-Z0-9]{4,15}$/.test(vehicle)) return { box: 'vehicle', say: DISPATCH_SAY.badVehicle };
  const phone = phoneOf(form.phone);
  if (phone !== null && !/^\+?\d{10,15}$/.test(phone)) return { box: 'phone', say: DISPATCH_SAY.badPhone };
  return null;
}
