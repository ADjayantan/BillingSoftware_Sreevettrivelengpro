import { RateMasterView } from './view';

/**
 * Durga's Rate Master (specs/durga-rate-plan.md), reached from her menu bar (Master, Rate Master). The page
 * holds no data: the screen reads an item's rates itself (GET /api/party-rates).
 */
export default function RateMasterPage() {
  return <RateMasterView />;
}
