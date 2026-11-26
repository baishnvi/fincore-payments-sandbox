import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, auditRowsFor, bearer, createActor, createUser, truncateAll } from './helpers.js';

beforeEach(truncateAll);

describe('users · administration', () => {
  it('lets a platform admin list and read users', async () => {
    const admin = await createActor('platform_admin');
    const customer = await createUser('customer');

    const list = await request(app)
      .get('/users')
      .set('authorization', bearer(admin.accessToken))
      .expect(200);
    expect(list.body.data).toHaveLength(2);
    expect(list.body.data.map((row: { id: string }) => row.id).sort()).toEqual(
      [admin.id, customer.id].sort(),
    );

    const detail = await request(app)
      .get(`/users/${customer.id}`)
      .set('authorization', bearer(admin.accessToken))
      .expect(200);
    expect(detail.body.data).toMatchObject({
      id: customer.id,
      email: customer.email,
      role: 'customer',
      customerId: customer.customerId,
      status: 'active',
      failedLoginAttempts: 0,
    });
  });

  it('denies non-admins and returns 404 for unknown users', async () => {
    const customer = await createActor('customer');
    const finance = await createActor('finance_admin');
    const admin = await createActor('platform_admin');

    for (const actor of [customer, finance]) {
      const list = await request(app)
        .get('/users')
        .set('authorization', bearer(actor.accessToken))
        .expect(403);
      expect(list.body.error.code).toBe('FORBIDDEN');
    }

    const unknown = await request(app)
      .get(`/users/${randomUUID()}`)
      .set('authorization', bearer(admin.accessToken))
      .expect(404);
    expect(unknown.body.error.code).toBe('NOT_FOUND');

    const malformed = await request(app)
      .get('/users/not-a-uuid')
      .set('authorization', bearer(admin.accessToken))
      .expect(400);
    expect(malformed.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('refuses to let an admin lock themselves', async () => {
    const admin = await createActor('platform_admin');

    const response = await request(app)
      .patch(`/users/${admin.id}/status`)
      .set('authorization', bearer(admin.accessToken))
      .send({ status: 'locked' })
      .expect(403);
    expect(response.body.error.code).toBe('FORBIDDEN');

    const unchanged = await request(app)
      .get(`/users/${admin.id}`)
      .set('authorization', bearer(admin.accessToken))
      .expect(200);
    expect(unchanged.body.data.status).toBe('active');
  });

  it('locks another user, writes an audit row and invalidates their session', async () => {
    const admin = await createActor('platform_admin');
    const target = await createActor('customer');

    const response = await request(app)
      .patch(`/users/${target.id}/status`)
      .set('authorization', bearer(admin.accessToken))
      .send({ status: 'locked' })
      .expect(200);
    expect(response.body.data).toMatchObject({
      id: target.id,
      status: 'locked',
      failedLoginAttempts: 0,
    });
    expect(response.body.data.lockedUntil).toBeTruthy();

    const audit = await auditRowsFor('users.status_changed', target.id);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      actor_id: admin.id,
      actor_role: 'platform_admin',
      entity_type: 'user',
      request_id: response.body.requestId,
    });
    expect(audit[0]?.after).toMatchObject({ before: 'active', after: 'locked' });

    const revoked = await request(app)
      .get('/auth/me')
      .set('authorization', bearer(target.accessToken))
      .expect(401);
    expect(revoked.body.error.code).toBe('UNAUTHORIZED');
  });

  it('disables and reactivates a user, and validates status changes', async () => {
    const admin = await createActor('platform_admin');
    const target = await createUser('support_agent');

    const disabled = await request(app)
      .patch(`/users/${target.id}/status`)
      .set('authorization', bearer(admin.accessToken))
      .send({ status: 'disabled' })
      .expect(200);
    expect(disabled.body.data.status).toBe('disabled');
    expect(disabled.body.data.lockedUntil).toBeNull();

    const active = await request(app)
      .patch(`/v1/users/${target.id}/status`)
      .set('authorization', bearer(admin.accessToken))
      .send({ status: 'active' })
      .expect(200);
    expect(active.body.data.status).toBe('active');

    const invalidStatus = await request(app)
      .patch(`/users/${target.id}/status`)
      .set('authorization', bearer(admin.accessToken))
      .send({ status: 'frozen' })
      .expect(400);
    expect(invalidStatus.body.error.code).toBe('VALIDATION_ERROR');

    const unknown = await request(app)
      .patch(`/users/${randomUUID()}/status`)
      .set('authorization', bearer(admin.accessToken))
      .send({ status: 'active' })
      .expect(404);
    expect(unknown.body.error.code).toBe('NOT_FOUND');
  });
});
