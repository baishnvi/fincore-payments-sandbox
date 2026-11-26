import type { UserRole } from './identity.types.js';

/**
 * Role-based access control.
 *
 * The matrix is written the way a security review reads it: for each action,
 * which roles may perform it. Everything not listed is denied, including for a
 * platform administrator, so a new permission cannot be granted by accident.
 */

export type Permission =
  | 'accounts:read'
  | 'beneficiaries:manage'
  | 'transfers:create'
  | 'disputes:create'
  | 'disputes:read'
  | 'disputes:update'
  | 'transactions:read'
  | 'transactions:confirm'
  | 'ledger:read'
  | 'settlements:manage'
  | 'payments:manage'
  | 'notifications:read'
  | 'risk:read'
  | 'users:manage'
  | 'system:configure';

const PERMISSION_MATRIX: Record<Permission, readonly UserRole[]> = {
  'accounts:read': [
    'customer',
    'support_agent',
    'operations_analyst',
    'finance_admin',
    'platform_admin',
  ],
  'beneficiaries:manage': ['customer'],
  'transfers:create': ['customer', 'finance_admin'],
  'disputes:create': ['customer'],
  'disputes:read': [
    'customer',
    'support_agent',
    'operations_analyst',
    'finance_admin',
    'platform_admin',
  ],
  'disputes:update': ['support_agent', 'platform_admin'],
  'transactions:read': [
    'customer',
    'support_agent',
    'operations_analyst',
    'finance_admin',
    'platform_admin',
  ],
  'transactions:confirm': ['finance_admin', 'platform_admin'],
  'ledger:read': ['finance_admin', 'platform_admin'],
  'settlements:manage': ['finance_admin', 'platform_admin'],
  'payments:manage': ['finance_admin', 'platform_admin'],
  'notifications:read': ['support_agent', 'operations_analyst', 'finance_admin', 'platform_admin'],
  'risk:read': ['customer', 'operations_analyst', 'finance_admin', 'platform_admin'],
  'users:manage': ['platform_admin'],
  'system:configure': ['platform_admin'],
};

export const ALL_PERMISSIONS = Object.keys(PERMISSION_MATRIX) as Permission[];

export function can(role: UserRole, permission: Permission): boolean {
  return PERMISSION_MATRIX[permission].includes(role);
}

export function permissionsFor(role: UserRole): Permission[] {
  return ALL_PERMISSIONS.filter((permission) => can(role, permission));
}
