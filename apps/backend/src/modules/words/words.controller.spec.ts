import { GUARDS_METADATA } from '@nestjs/common/constants';
import { AdminGuard } from '../../guards/admin.guard';
import { WordsController } from './words.controller';

describe('WordsController permissions', () => {
  it.each(['seedWords', 'createWord', 'deleteWord'] as const)('requires an administrator for %s', (method) => {
    expect(Reflect.getMetadata(GUARDS_METADATA, WordsController.prototype[method])).toContain(AdminGuard);
  });

  it('keeps reading available without an administrator', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, WordsController.prototype.getWords)).toBeUndefined();
  });
});
