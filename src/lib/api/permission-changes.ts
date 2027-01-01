import type { M } from './types.ts';

function parse(value: string | null | undefined, error: string) {
  const values = new Map<string, boolean>();
  if (value)
    for (const raw of value.split(',')) {
      const rule = /^([a-z][a-z0-9_]*(?::[a-z][a-z0-9_]*){1,2})=([01])$/.exec(raw.trim());
      if (!rule || values.has(rule[1])) throw new Error(error);
      values.set(rule[1], rule[2] === '1');
    }
  return values;
}

export function permissionChanges(
  previous: string | null | undefined,
  next: string | null | undefined,
  error: string,
): M['PermissionChanges'] | undefined {
  const old = parse(previous, error);
  const add: Record<string, boolean> = {},
    update: Record<string, boolean> = {};
  for (const [key, value] of parse(next, error)) {
    if (!old.has(key)) add[key] = value;
    else if (old.get(key) !== value) update[key] = value;
    old.delete(key);
  }
  if (old.size || Object.keys(add).length || Object.keys(update).length)
    return { add, update, remove: [...old.keys()] };
}
