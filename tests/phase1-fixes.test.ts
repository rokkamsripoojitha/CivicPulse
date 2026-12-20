import { describe, it, expect, beforeEach } from 'vitest';
import {
  __resetMemoryCacheForTests,
  addWorker,
  assignComplaint,
  authenticateUser,
  bulkAssignComplaints,
  createComplaint,
  getDb,
  overridePriority,
  registerCitizen,
  resetDemoDatabase,
  reviewResolutionEvidence,
  scopeComplaintsForAuthority,
  submitCitizenFeedback,
  submitResolutionEvidence,
  updateCitizenComplaintDetails,
  updateComplaintStatus,
  updateUserProfile,
} from '@/services/dataStore';
import { isDemoModeActive, isSupabaseDataConnected } from '@/lib/supabase';

function installMockLocalStorage() {
  const store = new Map<string, string>();
  let throwQuota = false;
  const mock: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(i: number) {
      return Array.from(store.keys())[i] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      if (throwQuota) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      store.set(key, value);
    },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: mock, configurable: true });
  return {
    store,
    setThrowQuota(v: boolean) {
      throwQuota = v;
    },
  };
}

describe('Phase 1 Critical Fixes — Auth, RBAC, Persistence & Lifecycle', () => {
  let ls: ReturnType<typeof installMockLocalStorage>;

  beforeEach(() => {
    ls = installMockLocalStorage();
    __resetMemoryCacheForTests();
  });

  it('keeps demo mode truthful (never claims Supabase live CRUD is connected)', () => {
    expect(isSupabaseDataConnected).toBe(false);
    expect(isDemoModeActive).toBe(true);
  });

  it('authenticates all 4 demo roles and forces citizen role on self-registration', async () => {
    const citizen = await authenticateUser('citizen@civicpulse.demo', 'Demo@1234');
    const admin = await authenticateUser('admin@civicpulse.demo', 'Demo@1234');
    const manager = await authenticateUser('manager@civicpulse.demo', 'Demo@1234');
    const worker = await authenticateUser('worker@civicpulse.demo', 'Demo@1234');

    expect(citizen.role).toBe('citizen');
    expect(admin.role).toBe('admin');
    expect(manager.role).toBe('department_manager');
    expect(manager.department_id).toBe('dept-rdi');
    expect(worker.role).toBe('worker');

    const newUser = await registerCitizen({
      fullName: 'Test Citizen',
      email: 'newcitizen@test.demo',
      password: 'Password123',
      locality: 'Madhapur',
    });
    expect(newUser.role).toBe('citizen');
  });

  it('enforces strict department isolation for department_manager & blocks non-admins from reset', async () => {
    const db = await getDb();
    const citizen = await authenticateUser('citizen@civicpulse.demo', 'Demo@1234');
    const manager = await authenticateUser('manager@civicpulse.demo', 'Demo@1234');
    const worker = await authenticateUser('worker@civicpulse.demo', 'Demo@1234');

    // Only RDI complaints visible to RDI manager
    const scoped = scopeComplaintsForAuthority(manager, db.complaints);
    expect(scoped.length).toBeGreaterThan(0);
    expect(scoped.every((c) => c.department_id === 'dept-rdi')).toBe(true);

    // Sanitation complaint cmp-102 MUST be blocked from RDI manager
    await expect(
      assignComplaint(manager, 'cmp-102', { departmentId: 'dept-san' })
    ).rejects.toThrow(/assigned department/i);
    await expect(
      updateComplaintStatus(manager, 'cmp-102', 'under_review', 'Attempting cross-dept edit')
    ).rejects.toThrow(/assigned department/i);
    await expect(
      overridePriority(manager, 'cmp-102', 90, 'Cross department override attempt')
    ).rejects.toThrow(/assigned department/i);
    await expect(
      addWorker(manager, {
        full_name: 'Bad Cross Dept',
        email: 'bad@civicpulse.demo',
        phone: '999',
        department_id: 'dept-san',
        designation: 'Tech',
        zone: 'West',
        status: 'available',
      })
    ).rejects.toThrow(/assigned department/i);

    // Reset demo DB strictly admin-only
    await expect(resetDemoDatabase(manager)).rejects.toThrow(/Administrator/i);
    await expect(resetDemoDatabase(citizen)).rejects.toThrow(/Administrator/i);
    await expect(resetDemoDatabase(worker)).rejects.toThrow(/Administrator/i);

    // Citizen blocked from authority mutations
    await expect(
      assignComplaint(citizen, 'cmp-101', { departmentId: 'dept-rdi' })
    ).rejects.toThrow(/Unauthorized/i);
    await expect(
      updateComplaintStatus(citizen, 'cmp-101', 'resolved', 'Citizen spoof')
    ).rejects.toThrow(/Unauthorized/i);
  });

  it('rejects assigning incompatible workers and preserves existing compatible workers on bulk assign', async () => {
    const admin = await authenticateUser('admin@civicpulse.demo', 'Demo@1234');

    // wrk-2 belongs to SAN, not RDI
    await expect(
      assignComplaint(admin, 'cmp-101', { departmentId: 'dept-rdi', workerId: 'wrk-2' })
    ).rejects.toThrow(/does not belong/i);

    // cmp-101 is already assigned to wrk-1 (RDI). Bulk assigning to RDI MUST preserve wrk-1!
    await bulkAssignComplaints(admin, ['cmp-101', 'cmp-114'], { departmentId: 'dept-rdi' });
    const db = await getDb();
    expect(db.complaints.find((c) => c.id === 'cmp-101')?.assigned_worker_id).toBe('wrk-1');
    expect(db.complaints.find((c) => c.id === 'cmp-114')?.status).toBe('assigned');
  });

  it('persists new complaints across simulated reload and generates unique monotonic IDs', async () => {
    const citizen = await authenticateUser('citizen@civicpulse.demo', 'Demo@1234');

    const c1 = await createComplaint(citizen, {
      title: 'First pothole report test',
      category: 'pothole',
      description: 'Large road pothole causing traffic disruption in Gachibowli.',
      original_language: 'en',
      latitude: 17.441,
      longitude: 78.349,
      address: 'Test Lane 1, Gachibowli',
      locality: 'Gachibowli',
      severity: 'high',
      ai_provider: 'local_fallback',
      image_url: '/images/pothole.jpg',
    });
    const c2 = await createComplaint(citizen, {
      title: 'Second streetlight test',
      category: 'streetlight',
      description: 'Unlit LED pole near crossing at night in Madhapur.',
      original_language: 'en',
      latitude: 17.449,
      longitude: 78.391,
      address: 'Test Lane 2, Madhapur',
      locality: 'Madhapur',
      severity: 'medium',
      ai_provider: 'local_fallback',
      image_url: '/images/streetlight.jpg',
    });

    expect(c1.complaint_number).not.toBe(c2.complaint_number);

    // Simulate full page refresh by clearing in-memory cache
    __resetMemoryCacheForTests();
    const reloaded = await getDb();
    expect(reloaded.complaints.some((c) => c.complaint_number === c1.complaint_number)).toBe(true);
    expect(reloaded.complaints.some((c) => c.complaint_number === c2.complaint_number)).toBe(true);
  });

  it('throws explicit error and rolls back state on localStorage QuotaExceededError', async () => {
    const citizen = await authenticateUser('citizen@civicpulse.demo', 'Demo@1234');
    const beforeCount = (await getDb()).complaints.length;

    ls.setThrowQuota(true);
    await expect(
      createComplaint(citizen, {
        title: 'Quota failure complaint test',
        category: 'pothole',
        description: 'Testing rollback when browser storage is completely full.',
        original_language: 'en',
        latitude: 17.441,
        longitude: 78.349,
        address: 'Quota Road',
        locality: 'Gachibowli',
        severity: 'high',
        ai_provider: 'local_fallback',
        image_url: '/images/pothole.jpg',
      })
    ).rejects.toThrow(/storage is full/i);

    ls.setThrowQuota(false);
    const afterCount = (await getDb()).complaints.length;
    expect(afterCount).toBe(beforeCount);
  });

  it('runs complete citizen -> admin -> worker -> reject -> resubmit -> approve -> rate & reopen workflow', async () => {
    const citizen = await authenticateUser('citizen@civicpulse.demo', 'Demo@1234');
    const admin = await authenticateUser('admin@civicpulse.demo', 'Demo@1234');
    const worker = await authenticateUser('worker@civicpulse.demo', 'Demo@1234');

    // 1. Citizen creates & edits complaint (history entry recorded!)
    const created = await createComplaint(citizen, {
      title: 'Deep road crater near school gate',
      category: 'pothole',
      description: 'Unsafe pothole forming right outside school bus stop.',
      original_language: 'en',
      latitude: 17.442,
      longitude: 78.347,
      address: 'School Road, Gachibowli',
      locality: 'Gachibowli',
      severity: 'high',
      ai_provider: 'local_fallback',
      image_url: '/images/pothole.jpg',
    });
    await updateCitizenComplaintDetails(citizen, created.id, {
      title: 'Deep asphalt crater near school bus bay',
    });

    // 2. Admin assigns to RDI + Vikram Naik (wrk-1)
    await assignComplaint(admin, created.id, { departmentId: 'dept-rdi', workerId: 'wrk-1' });

    // 3. Worker starts work & uploads proof
    await updateComplaintStatus(worker, created.id, 'in_progress', 'Milling damaged asphalt.');
    const ev1 = await submitResolutionEvidence(
      worker,
      created.id,
      '/images/repaired_road.jpg',
      'First patch completed.'
    );

    // 4. Admin rejects proof with comment
    await reviewResolutionEvidence(admin, ev1.id, 'rejected', 'Edge compaction incomplete.');
    let db = await getDb();
    expect(db.complaints.find((c) => c.id === created.id)?.status).toBe('in_progress');
    expect(db.resolutionReviews.find((r) => r.evidence_id === ev1.id)?.comments).toBe(
      'Edge compaction incomplete.'
    );

    // 5. Worker resubmits & admin approves
    const ev2 = await submitResolutionEvidence(
      worker,
      created.id,
      '/images/repaired_road.jpg',
      'Re-rolled and compacted edge flush with curb.'
    );
    await reviewResolutionEvidence(admin, ev2.id, 'approved', 'Smooth flush repair approved.');

    // 6. Citizen rates 2 stars & reopens issue -> updates worker.avg_rating AND notifies manager + worker!
    await submitCitizenFeedback(citizen, created.id, {
      rating: 2,
      comment: 'Patch cracked again after rain.',
      issuePersists: true,
    });

    db = await getDb();
    expect(db.complaints.find((c) => c.id === created.id)?.status).toBe('under_review');
    // wrk-1 already has seeded 5-star feedback on cmp-118; adding 2-star => (5 + 2) / 2 = 3.5
    expect(db.workers.find((w) => w.id === 'wrk-1')?.avg_rating).toBe(3.5);
    expect(
      db.notifications.some(
        (n) => n.user_id === 'usr-manager' && n.complaint_id === created.id && n.type === 'feedback'
      )
    ).toBe(true);
    expect(
      db.notifications.some(
        (n) => n.user_id === 'usr-worker' && n.complaint_id === created.id && n.type === 'feedback'
      )
    ).toBe(true);

    // 7. Verify edit history entry was recorded
    expect(
      db.statusHistory.some(
        (h) => h.complaint_id === created.id && h.note.includes('Citizen edited complaint')
      )
    ).toBe(true);

    // 8. Verify notification preferences are respected
    await updateUserProfile(citizen, { notifications_enabled: false });
    const countBefore = db.notifications.filter((n) => n.user_id === citizen.id).length;
    await updateComplaintStatus(admin, created.id, 'assigned', 'Silent check');
    db = await getDb();
    const countAfter = db.notifications.filter((n) => n.user_id === citizen.id).length;
    expect(countAfter).toBe(countBefore);
  });

  it('verifies seed streetlight evidence uses matching repaired streetlight image', async () => {
    const db = await getDb();
    const ev103 = db.resolutionEvidence.find((e) => e.id === 'ev-103');
    expect(ev103?.after_image_url).toBe('/images/repaired_streetlight.jpg');
    expect('complaint_number' in (ev103 || {})).toBe(false);
  });
});
