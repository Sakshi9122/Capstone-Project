import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app';
import { createDb, type DbClient } from '../src/db';
import { initializeSchema } from '../src/db/schema';
import { seedDatabase } from '../src/db/seed';

describe('XYZ Events EMS API Integration Tests', () => {
  let db: DbClient;
  let app: ReturnType<typeof createApp>;

  let adminToken = '';
  let organiserToken = '';
  let participant1Token = '';
  let participant2Token = '';
  let participant3Token = '';
  let participant3Id = '';

  before(async () => {
    db = createDb(':memory:');
    await initializeSchema(db);
    await seedDatabase(db);
    app = createApp(db);

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@xyzevents.com', password: 'Password@123' });
    assert.equal(adminLogin.status, 200);
    adminToken = adminLogin.body.token;

    const orgLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'organiser@xyzevents.com', password: 'Password@123' });
    assert.equal(orgLogin.status, 200);
    organiserToken = orgLogin.body.token;

    const p1Login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'participant@xyzevents.com', password: 'Password@123' });
    assert.equal(p1Login.status, 200);
    participant1Token = p1Login.body.token;

    const p2Login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'sneha@xyzevents.com', password: 'Password@123' });
    assert.equal(p2Login.status, 200);
    participant2Token = p2Login.body.token;
  });

  after(async () => {
    await db.close();
  });

  it('serves health check', async () => {
    const res = await request(app).get('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ok');
    assert.equal(res.body.dialect, 'sqlite');
  });

  it('registers a new participant and rejects duplicate email', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Vikram Rao',
      email: 'vikram@xyzevents.com',
      password: 'Password@123',
      department: 'QA',
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.body.user.role, 'PARTICIPANT');
    participant3Token = reg.body.token;
    participant3Id = reg.body.user.id;

    const dup = await request(app).post('/api/auth/register').send({
      name: 'Vikram Duplicate',
      email: 'vikram@xyzevents.com',
      password: 'Password@123',
    });
    assert.equal(dup.status, 409);
  });

  it('enforces role-based access control across endpoints', async () => {
    const createByParticipant = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${participant1Token}`)
      .send({
        title: 'Unauthorized Event',
        description: 'Should fail for participant role',
        category: 'Workshop',
        location: 'Online',
        startAt: '2027-05-01T10:00:00.000Z',
        endAt: '2027-05-01T12:00:00.000Z',
        capacity: 10,
      });
    assert.equal(createByParticipant.status, 403);

    const reportsByParticipant = await request(app)
      .get('/api/reports/overview')
      .set('Authorization', `Bearer ${participant1Token}`);
    assert.equal(reportsByParticipant.status, 403);

    const usersByOrganiser = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${organiserToken}`);
    assert.equal(usersByOrganiser.status, 403);

    const usersByAdmin = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(usersByAdmin.status, 200);
    assert.ok(usersByAdmin.body.users.length >= 5);
  });

  it('prevents duplicate bookings, enforces capacity atomically, and handles cancellations', async () => {
    const createRes = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${organiserToken}`)
      .send({
        title: 'Capacity Control Test Event',
        description: 'Strict 2-seat capacity event for automated verification.',
        category: 'Workshop',
        location: 'Room 101',
        startAt: '2027-06-10T09:00:00.000Z',
        endAt: '2027-06-10T11:00:00.000Z',
        capacity: 2,
        status: 'DRAFT',
      });
    assert.equal(createRes.status, 201);
    const eventId = createRes.body.event.id as string;

    // Draft event cannot be booked
    const draftBook = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${participant1Token}`)
      .send({ eventId });
    assert.equal(draftBook.status, 400);

    // Publish event
    const pubRes = await request(app)
      .post(`/api/events/${eventId}/publish`)
      .set('Authorization', `Bearer ${organiserToken}`);
    assert.equal(pubRes.status, 200);
    assert.equal(pubRes.body.event.status, 'PUBLISHED');

    // Participant 1 books seat 1
    const b1 = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${participant1Token}`)
      .send({ eventId, notes: 'First seat' });
    assert.equal(b1.status, 201);
    const booking1Id = b1.body.booking.id as string;

    // Participant 1 tries duplicate registration -> 409
    const dupBook = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${participant1Token}`)
      .send({ eventId });
    assert.equal(dupBook.status, 409);

    // Concurrent race between Participant 2 and Participant 3 for the last 1 seat
    const [r2, r3] = await Promise.all([
      request(app)
        .post('/api/bookings')
        .set('Authorization', `Bearer ${participant2Token}`)
        .send({ eventId }),
      request(app)
        .post('/api/bookings')
        .set('Authorization', `Bearer ${participant3Token}`)
        .send({ eventId }),
    ]);

    const statuses = [r2.status, r3.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [201, 409]);

    // Cannot reduce capacity below active bookings (2)
    const shrinkRes = await request(app)
      .patch(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${organiserToken}`)
      .send({ capacity: 1 });
    assert.equal(shrinkRes.status, 409);

    // Participant 1 cancels booking -> frees 1 seat
    const cancelRes = await request(app)
      .post(`/api/bookings/${booking1Id}/cancel`)
      .set('Authorization', `Bearer ${participant1Token}`);
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.booking.status, 'CANCELLED');

    // Whoever lost the race can now book the freed seat
    const loserToken = r2.status === 409 ? participant2Token : participant3Token;
    const retryBook = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${loserToken}`)
      .send({ eventId });
    assert.equal(retryBook.status, 201);

    // Check participant roster & CSV export
    const rosterRes = await request(app)
      .get(`/api/events/${eventId}/bookings`)
      .set('Authorization', `Bearer ${organiserToken}`);
    assert.equal(rosterRes.status, 200);
    assert.equal(rosterRes.body.bookings.length, 3);

    const csvRes = await request(app)
      .get(`/api/events/${eventId}/bookings/export`)
      .set('Authorization', `Bearer ${organiserToken}`);
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers['content-type'], /text\/csv/);
    assert.ok(csvRes.text.includes('Booking Code,Participant Name'));
  });

  it('allows Super Admin to update user role and generates reports', async () => {
    const promoteRes = await request(app)
      .patch(`/api/users/${participant3Id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'ORGANISER' });
    assert.equal(promoteRes.status, 200);
    assert.equal(promoteRes.body.user.role, 'ORGANISER');

    const reportRes = await request(app)
      .get('/api/reports/overview')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(reportRes.status, 200);
    assert.ok(reportRes.body.summary.totalEvents >= 4);
    assert.ok(reportRes.body.summary.totalActiveBookings >= 3);

    const reportCsv = await request(app)
      .get('/api/reports/export')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(reportCsv.status, 200);
    assert.ok(reportCsv.text.includes('Event Title,Category'));
  });
});
