import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { asText, auditRowsFor, app, bearer, createActor, truncateAll } from './helpers.js';

const VALID = {
  label: 'Savings account',
  accountNumberLast4: '4242',
  bankCode: 'HDFC0001',
  currency: 'INR',
};

beforeEach(truncateAll);

describe('beneficiaries · create', () => {
  it('stores only the last four digits and records an audit row', async () => {
    const customer = await createActor('customer');

    const response = await request(app)
      .post('/beneficiaries')
      .set('authorization', bearer(customer.accessToken))
      .send(VALID)
      .expect(201);

    expect(response.body.data).toMatchObject({
      customerId: customer.customerId,
      label: VALID.label,
      accountNumberLast4: '4242',
      bankCode: 'HDFC0001',
      currency: 'INR',
      status: 'active',
    });
    expect(response.body.data.id).toMatch(/^[0-9a-f-]{36}$/);

    const audit = await auditRowsFor('beneficiaries.created', response.body.data.id);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      actor_id: customer.id,
      actor_role: 'customer',
      entity_type: 'beneficiary',
      request_id: response.body.requestId,
    });
    expect(audit[0]?.after).toMatchObject({ label: VALID.label, currency: 'INR' });
  });

  it('normalises bank code and label whitespace', async () => {
    const customer = await createActor('customer');

    const response = await request(app)
      .post('/v1/beneficiaries')
      .set('authorization', bearer(customer.accessToken))
      .send({ ...VALID, label: '  rent account  ', bankCode: 'icic0001' })
      .expect(201);

    expect(response.body.data.label).toBe('rent account');
    expect(response.body.data.bankCode).toBe('ICIC0001');
  });

  it('rejects full/short account numbers and non-numeric last4', async () => {
    const customer = await createActor('customer');

    for (const accountNumberLast4 of ['123', '12ab', '12345', '000000004242']) {
      const response = await request(app)
        .post('/beneficiaries')
        .set('authorization', bearer(customer.accessToken))
        .send({ ...VALID, label: `bad ${accountNumberLast4}`, accountNumberLast4 })
        .expect(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('rejects non-three-letter currencies and bad bank codes', async () => {
    const customer = await createActor('customer');

    for (const currency of ['inr', 'IN', 'INRR', 'US1']) {
      const response = await request(app)
        .post('/beneficiaries')
        .set('authorization', bearer(customer.accessToken))
        .send({ ...VALID, currency })
        .expect(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    }

    const badBank = await request(app)
      .post('/beneficiaries')
      .set('authorization', bearer(customer.accessToken))
      .send({ ...VALID, bankCode: 'ABC!' })
      .expect(400);
    expect(badBank.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('forbids staff from managing beneficiaries', async () => {
    const staff = await createActor('support_agent');
    const response = await request(app)
      .post('/beneficiaries')
      .set('authorization', bearer(staff.accessToken))
      .send(VALID)
      .expect(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });
});

describe('beneficiaries · read and isolation', () => {
  it('lists and fetches only the caller’s beneficiaries', async () => {
    const alice = await createActor('customer');
    const bob = await createActor('customer');

    const aliceBeneficiary = await request(app)
      .post('/beneficiaries')
      .set('authorization', bearer(alice.accessToken))
      .send(VALID)
      .expect(201);
    await request(app)
      .post('/beneficiaries')
      .set('authorization', bearer(bob.accessToken))
      .send(VALID)
      .expect(201);

    const list = await request(app)
      .get('/beneficiaries')
      .set('authorization', bearer(alice.accessToken))
      .expect(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].id).toBe(aliceBeneficiary.body.data.id);

    const beneficiaryId = asText(aliceBeneficiary.body.data.id);
    const detail = await request(app)
      .get(`/beneficiaries/${beneficiaryId}`)
      .set('authorization', bearer(alice.accessToken))
      .expect(200);
    expect(detail.body.data.accountNumberLast4).toBe('4242');

    const crossCustomer = await request(app)
      .get(`/beneficiaries/${beneficiaryId}`)
      .set('authorization', bearer(bob.accessToken))
      .expect(404);
    expect(crossCustomer.body.error.code).toBe('NOT_FOUND');
  });

  it('returns 404 for unknown ids and 400 for malformed ids', async () => {
    const customer = await createActor('customer');

    const unknown = await request(app)
      .get(`/beneficiaries/${randomUUID()}`)
      .set('authorization', bearer(customer.accessToken))
      .expect(404);
    expect(unknown.body.error.code).toBe('NOT_FOUND');

    const malformed = await request(app)
      .get('/beneficiaries/abc')
      .set('authorization', bearer(customer.accessToken))
      .expect(400);
    expect(malformed.body.error.code).toBe('VALIDATION_ERROR');
  });
});
