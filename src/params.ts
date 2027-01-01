import { defineParams } from '@sveltejs/kit/params';
import { match as integer } from './params/integer';
import { match as entity } from './params/entity';
import { match as collection } from './params/collection';
export const params = defineParams({
  integer: (value) => (integer(value) ? value : undefined),
  entity: (value) => (entity(value) ? value : undefined),
  collection: (value) => (collection(value) ? value : undefined),
});
