import { PageHead } from '@/components/page-head';
import { RateMasterView } from './view';

/**
 * Durga's Rate Master (specs/durga-rate-plan.md): a screen of the Classic look on a PC, reached from its
 * menu bar (Master, Rate Master). Anywhere else, a phone or the new look, it says where it is. No data
 * here: the screen reads an item's rates itself (GET /api/party-rates).
 */
export default function RateMasterPage() {
  return (
    <RateMasterView>
      <PageHead title="Rate Master" note="The Rate Master is on the PC, in the Classic look." />
    </RateMasterView>
  );
}
