import 'server-only';
import { ApiError } from '@/lib/api/http';
import { formatInr } from '@/lib/money';
import { orderFigures, orderPayload } from '@/lib/order-draft';
import type { OrderEdit } from '@/lib/schemas/orders';

/** An order's figures, worked out again here: another total than the one shown is not saved. */
export function checkedOrder(input: OrderEdit): ReturnType<typeof orderPayload> {
  const figures = orderFigures(input.lines, input);
  if (figures.net_paise !== input.expected_net_paise) {
    throw new ApiError(409, 'TOTAL_CHANGED', `The total is now ${formatInr(figures.net_paise)}. Check the order and save again.`);
  }
  return orderPayload(input, figures);
}
