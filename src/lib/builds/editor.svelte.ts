import type { UploadListener } from '#lib/api/upload-progress.ts';
import { managerClient, checked } from '#lib/api/browser.ts';
import { browserText, type Message } from '#lib/i18n/messages.ts';
import type { PublicConfig } from '#lib/config.ts';
import type { M } from '#lib/api/types.ts';
import {
  type RuleInfo,
  type LocalFile,
  type Version,
  type Build,
  releases,
  tagsFor,
  rulesOf,
  toRule,
  sendBuildFiles,
  type BuildFile,
  createVersion,
  localFile,
} from './files.ts';
export type Row = {
  key: number;
  original?: Build;
  acknowledged?: { revision: number; tags: number[]; rules: RuleInfo[]; filename?: string };
  rename?: string;
  local?: LocalFile;
  tags: number[];
  rules: RuleInfo[];
  action?: 'publish' | 'withdraw' | 'delete';
  publishOnUndo?: boolean;
};
export function buildFilename(row: Row) {
  return (
    row.local?.file.name ??
    (row.action === 'withdraw' || row.action === 'delete' ? undefined : row.rename) ??
    row.original?.filename
  );
}
export type Group = {
  expanded: boolean;
  key: number;
  name: string;
  original?: Version;
  request: string;
  files: Row[];
  created?: number;
};
function ruleUpdate(previous: RuleInfo, rule: RuleInfo): M['RuleUpdate'] | undefined {
  const original = toRule(previous);
  const current = toRule(rule);
  const tags = new Set(original.target_build_tag_ids);
  const add = (current.target_build_tag_ids ?? []).filter((id) => !tags.delete(id));
  const result: M['RuleUpdate'] = { id: rule.id! };
  if (add.length || tags.size) result.target_build_tag_ids = { add, remove: [...tags] };
  for (const k of Object.keys(current) as (keyof typeof current)[]) {
    if (k === 'target_build_tag_ids') continue;
    if ((original[k] ?? null) !== (current[k] ?? null))
      Object.assign(result, { [k]: current[k] ?? null });
  }
  return Object.keys(result).length > 1 ? result : undefined;
}
function modifications(row: Row) {
  const last = row.acknowledged;
  const result: M['BuildEdit'] = { revision: last?.revision ?? row.original?.edit_revision ?? 0 };
  if (
    !row.local &&
    row.action !== 'withdraw' &&
    row.rename &&
    row.rename !== (last?.filename ?? row.original?.filename)
  )
    result.filename = row.rename;
  const tags = new Set(last?.tags ?? row.original?.tag_ids ?? []);
  const add = row.tags.filter((tag) => !tags.delete(tag));
  if (add.length || tags.size) result.tag_ids = { add, remove: [...tags] };
  const old = new Map((last?.rules ?? rulesOf(row.original)).map((r) => [r.id!, r]));
  const rules: M['Rule'][] = [];
  const update: M['RuleUpdate'][] = [];
  for (const rule of row.rules) {
    if (rule.id === undefined) rules.push(toRule(rule));
    else {
      const original = old.get(rule.id);
      const change = original && ruleUpdate(original, rule);
      if (change) update.push(change);
      old.delete(rule.id);
    }
  }
  if (rules.length || update.length || old.size)
    result.relations = { add: rules, update, remove: [...old.keys()] };
  return Object.keys(result).length > 1 ? result : undefined;
}
const buildErrors: Partial<Record<string, Message>> = {
  BUILD_PINNED: 'Билд используется в модпаке или его черновике.',
  BUILD_REFERENCED: 'На этот билд или его версию ссылается правило другого мода.',
  BUILD_DEPENDENCY: 'Это единственный подходящий билд для зависимости другого мода.',
  LAST_PUBLISHED_BUILD: 'Оставьте хотя бы один опубликованный билд.',
  UPLOAD_IN_PROGRESS: 'Сначала завершите или отмените загрузку.',
};
function checkBuildCommand(result: { response: Response; error?: unknown }, row: Row) {
  if (result.response.ok) return;
  const error = result.error;
  const key =
    error && typeof error === 'object' && 'code' in error
      ? buildErrors[String(error.code)]
      : undefined;
  if (key) throw new Error([buildFilename(row), browserText(key)].filter(Boolean).join(' — '));
  checked(result);
}
export class BuildDraft {
  groups = $state<Group[]>([]);
  tags = $state.raw<M['TagRead'][]>([]);
  progressAt = $state(0);
  uploads = $state.raw<M['BuildUploadRead'][]>([]);
  async refreshUploads(config: PublicConfig, mod_id: number, signal: AbortSignal) {
    const client = managerClient(config);
    const list: M['BuildUploadRead'][] = [];
    for (let page = 0; ; page++) {
      const result = checked(
        await client.GET('/mods/{mod_id}/uploads', {
          params: { path: { mod_id }, query: { page, page_size: 50 } },
          signal,
          cache: 'no-store',
        }),
      )!;
      list.push(...result.items);
      if (!result.pagination.has_next) break;
    }
    if (signal.aborted) return;
    const finished = this.uploads.filter((u) => !list.some((v) => u.id === v.id));
    this.uploads = list;
    this.progressAt = Date.now();
    for (const group of this.groups)
      for (const row of group.files) {
        const local = row.local;
        if (!local?.resume) continue;
        const updated = list.find((u) => u.id === (local.transfer?.id ?? local.resume?.id));
        if (updated && !local.id) {
          local.resume = updated;
          if (updated.state === 'expired' || updated.state === 'failed') {
            local.transfer = undefined;
            local.accepted = false;
          }
        }
      }
    // Merge completion in another tab without discarding unrelated edits.
    if (
      finished.length ||
      this.groups.some((g) =>
        g.files.some(
          (f) => f.original?.status === 'staging' && !list.some((v) => v.build_id === f.key),
        ),
      )
    ) {
      const fresh = await releases(client, mod_id, true, signal);
      if (signal.aborted) return;
      for (const group of this.groups) {
        const latest = fresh.find((v) => v.id === group.key);
        if (!latest) continue;
        for (const row of group.files) {
          if (
            row.local ||
            !(row.original?.status === 'staging' || finished.some((u) => u.build_id === row.key))
          )
            continue;
          const file = latest.builds.find((f) => f.id === row.key);
          if (file)
            row.original = {
              ...file,
              edit_revision: row.original?.edit_revision ?? file.edit_revision,
              tag_ids: row.original?.tag_ids ?? file.tag_ids,
              relations: row.original?.relations ?? file.relations,
            };
          else if (
            row.original?.status === 'staging' &&
            !list.some((upload) => upload.build_id === row.key)
          )
            this.remove(row);
        }
      }
    }
  }
  ready = $state(false);
  private selected = $state<number>();
  constructor(preferred?: number) {
    this.selected = preferred;
  }
  select(key?: number) {
    this.selected = key;
    if (this.group) this.group.expanded = true;
  }
  private rows = $derived(this.groups.flatMap((g) => g.files));
  file = $derived(this.rows.find((f) => f.key === this.selected));
  group = $derived(this.groups.find((g) => g.files.some((f) => f.key === this.selected)));
  changed = $derived(this.rows.some((f) => !!f.local || !!f.action || !!modifications(f)));
  publishedCount = $derived(
    this.rows.filter((f) =>
      f.action ? f.action === 'publish' : f.original?.status === 'published',
    ).length,
  );
  missingPublication = $derived(
    this.publishedCount === 0 && this.rows.some((f) => f.original?.status === 'published'),
  );
  private sequence = 0;
  async init(config: PublicConfig, mid: number, game: number, signal: AbortSignal) {
    if (this.ready) return;
    const client = managerClient(config);
    const [list, tags] = await Promise.all([
      releases(client, mid, true, signal),
      tagsFor(client, game, signal),
    ]);
    if (signal.aborted) return;
    this.tags = tags;
    this.groups = list.map((v) => ({
      expanded: false,
      key: v.id,
      name: v.name,
      original: v,
      request: '',
      files: v.builds.map((f) => ({
        key: f.id,
        original: f,
        tags: [...f.tag_ids],
        rules: rulesOf(f).map((r) => ({ ...r })),
      })),
    }));
    const files = this.groups.flatMap((g) => g.files);
    this.select(files.find((f) => f.key === this.selected)?.key ?? files[0]?.key);
    this.ready = true;
  }
  append(file: File, tags: number[], position: number, name: string, existing?: Group) {
    const row: Row = {
      key: --this.sequence,
      local: localFile(file),
      tags,
      rules: [],
      action: 'publish',
    };
    if (existing) existing.files.unshift(row);
    else
      this.groups.splice(position, 0, {
        expanded: true,
        key: --this.sequence,
        request: crypto.randomUUID(),
        files: [row],
        name,
      });
    this.select(row.key);
  }
  async cancelUpload(config: PublicConfig, upload: M['BuildUploadRead']) {
    checked(
      await managerClient(config).DELETE('/uploads/{upload_id}', {
        params: { path: { upload_id: upload.id } },
      }),
    );
    this.uploads = this.uploads.filter((entry) => entry.id !== upload.id);
    for (const group of this.groups) {
      const row = group.files.find((f) => f.key === upload.build_id);
      if (!row) continue;
      if (upload.mode === 'create') this.remove(row);
      else if (row.local?.resume?.id === upload.id) row.local = undefined;
      break;
    }
  }
  remove(row: Row) {
    const group = this.groups.find((g) => g.files.some((f) => f.key === row.key));
    if (!group) return;
    group.files = group.files.filter((f) => f.key !== row.key);
    if ((!group.original || row.action === 'delete') && !group.files.length)
      this.groups = this.groups.filter((g) => g.key !== group.key);
    if (this.selected === row.key)
      this.select(group.files[0]?.key ?? this.groups.flatMap((g) => g.files)[0]?.key);
  }
  async save(config: PublicConfig, mod_id: number, notify: UploadListener) {
    const client = managerClient(config);
    if (this.missingPublication)
      throw new Error(browserText('Оставьте хотя бы один опубликованный билд.'));
    const transfers: BuildFile[] = [];
    for (const g of this.groups) {
      const version_id =
        g.original?.id ?? (g.created ??= await createVersion(client, mod_id, g.name, g.request));
      for (const f of g.files) {
        if (f.local) transfers.push({ local: f.local, version_id, build_id: f.original?.id });
      }
    }
    await sendBuildFiles(config, mod_id, transfers, notify);

    // Only an already published neighbour can anchor insertion. Process newer versions first.
    let anchor: number | null = null;
    for (const g of this.groups) {
      const version_id = g.original?.id ?? g.created!;
      let published = g.original?.version_order != null;
      for (const f of g.files) {
        if (f.action === 'delete') continue;
        const body = modifications(f);
        if (!f.local && f.action !== 'publish' && !body) continue;
        const build_id = f.original?.id ?? f.local!.id!;
        const params = { path: { mod_id, build_id } };
        if (body) {
          const response = await client.PATCH('/mods/{mod_id}/builds/{build_id}', { params, body });
          checkBuildCommand(response, f);
          const { revision, added_ids } = response.data!;
          let pos = 0;
          for (const rule of f.rules) if (rule.id === undefined) rule.id = added_ids[pos++];
          f.acknowledged = {
            revision,
            filename: buildFilename(f),
            tags: [...f.tags],
            rules: $state.snapshot(f.rules),
          };
        }
        if (f.action === 'publish') {
          checkBuildCommand(
            await client.POST('/mods/{mod_id}/builds/{build_id}/publish', {
              params,
              body: { before_version_id: published ? null : anchor },
            }),
            f,
          );
          published = true;
        }
      }
      if (published) anchor = version_id;
    }
    // Publish first so the previous release can be withdrawn in the same save.
    // Reconcile each accepted command before a retry of the remaining changes.
    for (const action of ['withdraw', 'delete'] as const) {
      for (const row of this.rows.filter((f) => f.action === action)) {
        const params = { path: { mod_id, build_id: row.key } };
        const result =
          action === 'withdraw'
            ? await client.POST('/mods/{mod_id}/builds/{build_id}/withdraw', { params })
            : await client.DELETE('/mods/{mod_id}/builds/{build_id}', { params });
        if (!result.response.ok) this.select(row.key);
        checkBuildCommand(result, row);
        if (action === 'delete') this.remove(row);
        else if (row.original) {
          row.original.status = 'withdrawn';
          row.action = undefined;
          row.rename = undefined;
        }
      }
    }
  }
}
