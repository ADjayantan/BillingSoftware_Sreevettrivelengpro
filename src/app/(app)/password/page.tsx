import { PasswordView } from './view';

/**
 * Durga's Password Change (specs/durga-password-plan.md), reached from her menu bar (Utilities, Password
 * Change) and from More. The page holds no data: the screen asks who is signed in itself (GET /api/signed-in).
 */
export default function PasswordPage() {
  return <PasswordView />;
}
