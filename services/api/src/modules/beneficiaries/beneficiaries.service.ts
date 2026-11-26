import type { Pool } from 'pg';
import type { AppConfig } from '../../config/env.js';
import { AppError } from '../../lib/errors.js';
import { withTransaction } from '../../lib/db.js';
import { parseCurrencyInput } from '../../lib/money-db.js';
import { recordAudit } from '../audit/audit.repo.js';
import type { AuthenticatedUser } from '../identity/identity.types.js';
import { createBeneficiary, findBeneficiary, listBeneficiaries } from './beneficiaries.repo.js';
import type { BeneficiaryRecord } from './beneficiaries.repo.js';

export interface BeneficiariesDeps {
  readonly pool: Pool;
  readonly config: AppConfig;
}

export interface CreateBeneficiaryInput {
  readonly label: string;
  readonly accountNumberLast4: string;
  readonly bankCode: string;
  readonly currency: string;
}

function customerIdFor(user: AuthenticatedUser): string {
  if (user.customerId === null || user.role !== 'customer') {
    throw AppError.forbidden('Only a customer account can manage beneficiaries');
  }
  return user.customerId;
}

export async function getBeneficiaries(
  deps: BeneficiariesDeps,
  user: AuthenticatedUser,
): Promise<BeneficiaryRecord[]> {
  return listBeneficiaries(deps.pool, customerIdFor(user));
}

export async function addBeneficiary(
  deps: BeneficiariesDeps,
  user: AuthenticatedUser,
  input: CreateBeneficiaryInput,
  requestId: string,
): Promise<BeneficiaryRecord> {
  const customerId = customerIdFor(user);
  const currency = parseCurrencyInput(input.currency);

  return withTransaction(deps.pool, async (client) => {
    const beneficiary = await createBeneficiary(client, {
      customerId,
      label: input.label.trim(),
      accountNumberLast4: input.accountNumberLast4,
      bankCode: input.bankCode.toUpperCase(),
      currency,
    });

    await recordAudit(client, {
      actorId: user.id,
      actorRole: user.role,
      action: 'beneficiaries.created',
      entityType: 'beneficiary',
      entityId: beneficiary.id,
      after: { label: beneficiary.label, currency: beneficiary.currency },
      requestId,
    });
    return beneficiary;
  });
}

export async function getBeneficiary(
  deps: BeneficiariesDeps,
  user: AuthenticatedUser,
  id: string,
): Promise<BeneficiaryRecord> {
  const beneficiary = await findBeneficiary(deps.pool, id, customerIdFor(user));
  if (beneficiary === null) throw AppError.notFound('Beneficiary not found');
  return beneficiary;
}
