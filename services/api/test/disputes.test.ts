import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  asText,
  app,
  auditRowsFor,
  bearer,
  createActor,
  createFundedWallet,
  pool,
  truncateAll,
} from './helpers.js';
import type { ActorWithWallet } from './helpers.js';

const REASON = 'Wrong amount debited';
const DETAILS = 'The merchant charged twice for the same order on my card.';

async function customerWithTransaction(): Promise<ActorWithWallet> {
  const customer = await createActor('customer');
  const wallet = await createFundedWallet({ customerId: customer.customerId!, amount: '420.0000' });
  return { ...customer, ...wallet };
}

beforeEach(truncateAll);

describe('disputes · opening', () => {
  it('lets the customer on a transaction open a dispute with an outbox event and audit', async () => {
    const customer = await customerWithTransaction();

    const response = await request(app)
      .post('/disputes')
      .set('authorization', bearer(customer.accessToken))
      .send({ transactionId: customer.transactionId, reason: REASON, details: DETAILS })
      .expect(201);

    expect(response.body.data).toMatchObject({
      transactionId: customer.transactionId,
      customerId: customer.customerId,
      reason: REASON,
      details: DETAILS,
      status: 'open',
      resolution: null,
    });

    const outbox = await pool.query<{ event_type: string; payload: Record<string, unknown> }>(
      `SELECT event_type, payload FROM outbox_events
        WHERE aggregate_type = 'dispute' AND aggregate_id = $1`,
      [response.body.data.id],
    );
    expect(outbox.rows).toHaveLength(1);
    expect(outbox.rows[0]?.event_type).toBe('dispute.opened');
    expect(outbox.rows[0]?.payload).toMatchObject({
      disputeId: response.body.data.id,
      transactionId: customer.transactionId,
      customerId: customer.customerId,
      actorUserId: customer.id,
      reason: REASON,
    });

    const audit = await auditRowsFor('disputes.opened', response.body.data.id);
    expect(audit).toHaveLength(1);
    expect(audit[0]?.actor_id).toBe(customer.id);
  });

  it('does not let another customer dispute a transaction they do not own', async () => {
    const owner = await customerWithTransaction();
    const intruder = await createActor('customer');

    const response = await request(app)
      .post('/disputes')
      .set('authorization', bearer(intruder.accessToken))
      .send({ transactionId: owner.transactionId, reason: REASON, details: DETAILS })
      .expect(404);
    expect(response.body.error.code).toBe('NOT_FOUND');

    const count = await pool.query<{ count: string }>(
      'SELECT count(*)::text AS count FROM disputes',
    );
    expect(count.rows[0]?.count).toBe('0');
  });

  it('forbids staff from opening disputes', async () => {
    const customer = await customerWithTransaction();
    const staff = await createActor('support_agent');

    const response = await request(app)
      .post('/disputes')
      .set('authorization', bearer(staff.accessToken))
      .send({ transactionId: customer.transactionId, reason: REASON, details: DETAILS })
      .expect(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('validates reason, details and transaction id', async () => {
    const customer = await customerWithTransaction();

    const shortReason = await request(app)
      .post('/disputes')
      .set('authorization', bearer(customer.accessToken))
      .send({ transactionId: customer.transactionId, reason: 'ab', details: DETAILS })
      .expect(400);
    expect(shortReason.body.error.code).toBe('VALIDATION_ERROR');

    const shortDetails = await request(app)
      .post('/disputes')
      .set('authorization', bearer(customer.accessToken))
      .send({ transactionId: customer.transactionId, reason: REASON, details: 'too short' })
      .expect(400);
    expect(shortDetails.body.error.code).toBe('VALIDATION_ERROR');

    const badId = await request(app)
      .post('/disputes')
      .set('authorization', bearer(customer.accessToken))
      .send({ transactionId: 'not-a-uuid', reason: REASON, details: DETAILS })
      .expect(400);
    expect(badId.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('disputes · visibility', () => {
  it('isolates list and detail reads by customer', async () => {
    const owner = await customerWithTransaction();
    const intruder = await createActor('customer');
    const dispute = await request(app)
      .post('/disputes')
      .set('authorization', bearer(owner.accessToken))
      .send({ transactionId: owner.transactionId, reason: REASON, details: DETAILS })
      .expect(201);

    const ownList = await request(app)
      .get('/disputes')
      .set('authorization', bearer(owner.accessToken))
      .expect(200);
    expect(ownList.body.data).toHaveLength(1);
    expect(ownList.body.data[0].id).toBe(dispute.body.data.id);

    const ownDetail = await request(app)
      .get(`/disputes/${asText(dispute.body.data.id)}`)
      .set('authorization', bearer(owner.accessToken))
      .expect(200);
    expect(ownDetail.body.data).toMatchObject({
      dispute: { status: 'open', customerId: owner.customerId },
      messages: [],
    });

    const hiddenDetail = await request(app)
      .get(`/disputes/${asText(dispute.body.data.id)}`)
      .set('authorization', bearer(intruder.accessToken))
      .expect(404);
    expect(hiddenDetail.body.error.code).toBe('NOT_FOUND');

    const hiddenList = await request(app)
      .get('/disputes')
      .query({ customerId: owner.customerId })
      .set('authorization', bearer(intruder.accessToken))
      .expect(404);
    expect(hiddenList.body.error.code).toBe('NOT_FOUND');
  });

  it('lets staff filter by status and see any dispute', async () => {
    const customer = await customerWithTransaction();
    const staff = await createActor('support_agent');
    await request(app)
      .post('/disputes')
      .set('authorization', bearer(customer.accessToken))
      .send({ transactionId: customer.transactionId, reason: REASON, details: DETAILS })
      .expect(201);

    const all = await request(app)
      .get('/disputes')
      .set('authorization', bearer(staff.accessToken))
      .expect(200);
    expect(all.body.data).toHaveLength(1);

    const open = await request(app)
      .get('/disputes')
      .query({ status: 'open' })
      .set('authorization', bearer(staff.accessToken))
      .expect(200);
    expect(open.body.data).toHaveLength(1);

    const resolved = await request(app)
      .get('/disputes')
      .query({ status: 'resolved' })
      .set('authorization', bearer(staff.accessToken))
      .expect(200);
    expect(resolved.body.data).toHaveLength(0);

    const forbiddenStatus = await request(app)
      .get('/disputes')
      .query({ status: 'unknown' })
      .set('authorization', bearer(staff.accessToken))
      .expect(400);
    expect(forbiddenStatus.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 404 for unknown dispute ids', async () => {
    const customer = await createActor('customer');
    const response = await request(app)
      .get(`/disputes/${randomUUID()}`)
      .set('authorization', bearer(customer.accessToken))
      .expect(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });
});

describe('disputes · staff transitions', () => {
  it('moves open → investigating → resolved, appends a message and becomes immutable', async () => {
    const customer = await customerWithTransaction();
    const staff = await createActor('support_agent');
    const created = await request(app)
      .post('/disputes')
      .set('authorization', bearer(customer.accessToken))
      .send({ transactionId: customer.transactionId, reason: REASON, details: DETAILS })
      .expect(201);
    const disputeId: string = asText(created.body.data.id);

    const investigating = await request(app)
      .patch(`/disputes/${disputeId}`)
      .set('authorization', bearer(staff.accessToken))
      .send({ status: 'investigating', resolution: null, message: 'We are reviewing the charge.' })
      .expect(200);
    expect(investigating.body.data).toMatchObject({
      id: disputeId,
      status: 'investigating',
      resolution: null,
    });

    const messages = await pool.query<{ body: string; author_user_id: string }>(
      'SELECT body, author_user_id FROM dispute_messages WHERE dispute_id = $1',
      [disputeId],
    );
    expect(messages.rows).toEqual([
      { body: 'We are reviewing the charge.', author_user_id: staff.id },
    ]);

    const resolved = await request(app)
      .patch(`/disputes/${disputeId}`)
      .set('authorization', bearer(staff.accessToken))
      .send({ status: 'resolved', resolution: 'Refund issued to the customer wallet.' })
      .expect(200);
    expect(resolved.body.data).toMatchObject({
      status: 'resolved',
      resolution: 'Refund issued to the customer wallet.',
    });

    const recorded = await pool.query<{ resolved_at: Date }>(
      'SELECT resolved_at FROM disputes WHERE id = $1',
      [disputeId],
    );
    expect(recorded.rows[0]?.resolved_at).toBeTruthy();

    const audit = await auditRowsFor('disputes.updated', disputeId);
    expect(audit).toHaveLength(2);
    expect(audit[1]?.actor_id).toBe(staff.id);

    const closed = await request(app)
      .patch(`/disputes/${disputeId}`)
      .set('authorization', bearer(staff.accessToken))
      .send({ status: 'investigating', resolution: null })
      .expect(404);
    expect(closed.body.error.code).toBe('NOT_FOUND');
  });

  it('validates resolution rules', async () => {
    const customer = await customerWithTransaction();
    const staff = await createActor('support_agent');
    const created = await request(app)
      .post('/disputes')
      .set('authorization', bearer(customer.accessToken))
      .send({ transactionId: customer.transactionId, reason: REASON, details: DETAILS })
      .expect(201);
    const disputeId: string = asText(created.body.data.id);

    const tooShort = await request(app)
      .patch(`/disputes/${disputeId}`)
      .set('authorization', bearer(staff.accessToken))
      .send({ status: 'resolved', resolution: 'ok' })
      .expect(400);
    expect(tooShort.body.error.code).toBe('VALIDATION_ERROR');

    const onOpen = await request(app)
      .patch(`/disputes/${disputeId}`)
      .set('authorization', bearer(staff.accessToken))
      .send({ status: 'investigating', resolution: 'A resolution too early' })
      .expect(400);
    expect(onOpen.body.error.code).toBe('VALIDATION_ERROR');

    const badStatus = await request(app)
      .patch(`/disputes/${disputeId}`)
      .set('authorization', bearer(staff.accessToken))
      .send({ status: 'closed', resolution: null })
      .expect(400);
    expect(badStatus.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('does not allow customers or finance admins to change dispute status', async () => {
    const customer = await customerWithTransaction();
    const finance = await createActor('finance_admin');
    const created = await request(app)
      .post('/disputes')
      .set('authorization', bearer(customer.accessToken))
      .send({ transactionId: customer.transactionId, reason: REASON, details: DETAILS })
      .expect(201);

    for (const actor of [customer, finance]) {
      const response = await request(app)
        .patch(`/disputes/${asText(created.body.data.id)}`)
        .set('authorization', bearer(actor.accessToken))
        .send({ status: 'investigating', resolution: null })
        .expect(403);
      expect(response.body.error.code).toBe('FORBIDDEN');
    }
  });
});
