import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from './users.service';

describe('Article collections (PostgreSQL integration)', () => {
  const prisma = new PrismaService();
  const service = new UsersService(prisma, { get: () => [] } as unknown as ConfigService);
  const user = `article_int_${randomUUID()}`;
  const other = `article_int_${randomUUID()}`;

  beforeAll(async () => {
    await prisma.$connect();
    await service.syncUser({ id: user, email: `${user}@example.com` });
    await service.syncUser({ id: other, email: `${other}@example.com` });
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [user, other] } } });
    await prisma.$disconnect();
  });

  it('atomically merges concurrent edits, retries and isolates accounts', async () => {
    const at = Date.now() - 1000;
    const favourite = { key: 'en:article_a', kind: 'favourite', value: true, at };
    const later = { key: 'en:article_a', kind: 'later', value: true, at: at + 1 };
    await Promise.all([
      service.updateArticleCollection(user, null, favourite),
      service.updateArticleCollection(user, null, later),
      service.updateArticleCollection(user, null, favourite),
    ]);
    expect(await service.getArticleCollections(user)).toEqual([
      { key: 'en:article_a', state: expect.objectContaining({ favourite: true, later: true }) },
    ]);
    expect(await service.getArticleCollections(other)).toEqual([]);
    await service.updateArticleCollection(user, null, { key: 'en:article_a', kind: 'complete', value: true, at: at + 2 });
    await service.updateArticleCollection(user, null, later);
    expect((await service.getArticleCollections(user))[0].state).toMatchObject({ completed: true, later: false });
  });
});
