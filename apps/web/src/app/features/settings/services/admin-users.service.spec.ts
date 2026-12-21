import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AdminUser, AdminUsersService } from './admin-users.service';

const MOCK_USERS: AdminUser[] = [
  {
    id: 'u1',
    email: 'admin@example.com',
    displayName: 'Admin User',
    role: 'ADMIN',
    isBlocked: false,
    lastLoginAt: '2026-12-20T10:00:00.000Z',
    createdAt: '2026-01-10T10:00:00.000Z',
  },
  {
    id: 'u2',
    email: 'reader@example.com',
    displayName: 'Reader One',
    role: 'USER',
    isBlocked: false,
    lastLoginAt: '2026-12-19T12:00:00.000Z',
  },
];

describe('AdminUsersService', () => {
  let service: AdminUsersService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AdminUsersService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    TestBed.resetTestingModule();
  });

  it('fetches users with optional search parameter', async () => {
    const promise = service.fetchUsers('reader');
    const req = httpMock.expectOne((r) =>
      r.url.endsWith('/api/users') && r.params.get('search') === 'reader',
    );
    expect(req.request.method).toBe('GET');
    req.flush([MOCK_USERS[1]]);
    await promise;

    expect(service.users()).toEqual([MOCK_USERS[1]]);
    expect(service.error()).toBeNull();
    expect(service.isLoading()).toBe(false);
  });

  it('sets formatted HTTP error on fetch failure', async () => {
    const promise = service.fetchUsers();
    const req = httpMock.expectOne((r) => r.url.endsWith('/api/users'));
    req.flush({ message: 'Forbidden' }, { status: 403, statusText: 'Forbidden' });
    await promise;

    expect(service.error()).toBe('Error 403: Forbidden');
    expect(service.isLoading()).toBe(false);
  });

  it('toggles block status and updates user in place', async () => {
    service.users.set([...MOCK_USERS]);
    const promise = service.toggleBlock(MOCK_USERS[1]);
    expect(service.isPending('u2')).toBe(true);

    const req = httpMock.expectOne((r) =>
      r.url.endsWith('/api/users/u2/toggle-block'),
    );
    expect(req.request.method).toBe('POST');
    req.flush({ ...MOCK_USERS[1], isBlocked: true });
    const ok = await promise;

    expect(ok).toBe(true);
    expect(service.isPending('u2')).toBe(false);
    expect(service.users().find((u) => u.id === 'u2')?.isBlocked).toBe(true);
    expect(service.actionError()).toBeNull();
  });

  it('records actionError when toggleBlock fails', async () => {
    service.users.set([...MOCK_USERS]);
    const promise = service.toggleBlock(MOCK_USERS[1]);
    const req = httpMock.expectOne((r) =>
      r.url.endsWith('/api/users/u2/toggle-block'),
    );
    req.flush({ message: 'Server error' }, { status: 500, statusText: 'Internal Server Error' });
    const ok = await promise;

    expect(ok).toBe(false);
    expect(service.isPending('u2')).toBe(false);
    expect(service.actionError()).toBe('Error 500: Server error');
  });

  it('removes user and clears pending state', async () => {
    service.users.set([...MOCK_USERS]);
    const promise = service.removeUser('u2');
    expect(service.isPending('u2')).toBe(true);

    const req = httpMock.expectOne((r) => r.url.endsWith('/api/users/u2'));
    expect(req.request.method).toBe('DELETE');
    req.flush({ status: 'success', id: 'u2' });
    const ok = await promise;

    expect(ok).toBe(true);
    expect(service.isPending('u2')).toBe(false);
    expect(service.users().map((u) => u.id)).toEqual(['u1']);
  });
});
