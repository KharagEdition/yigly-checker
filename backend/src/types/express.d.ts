import type { AuthUser } from './index';
import type { StaffUser } from '../middleware/staff-auth.middleware';

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      /** Set by staffAuth on /v1/admin/analytics/* (Firebase ID token + staff role). */
      staff?: StaffUser;
    }
  }
}
