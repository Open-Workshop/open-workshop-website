import { checked, managerClient } from '#lib/api/browser.ts';
import type { M } from '#lib/api/types.ts';
import { archiveFormat } from '#lib/archive.ts';
import { queueFile, confirmFile } from '#lib/api/upload.ts';
import { batchProgress, type UploadListener } from '#lib/api/upload-progress.ts';
import type { PublicConfig } from '#lib/config.ts';
import { browserText } from '#lib/i18n/messages.ts';

import { localizedName } from '#lib/tag-groups.ts';
import type { Language } from '#lib/i18n/locale.ts';
import type { Translator } from '#lib/i18n/messages.ts';
import { canShowAdult } from '#lib/age.ts';
export type Related = { name: string; logo?: string };
export type Version = M['VersionDetail'];
export type Build = M['BuildDetail'];
export type Choice = Build & { version_name: string };
export type Rule = M['Rule'];
export type Client = ReturnType<typeof managerClient>;
export type LocalFile = {
  file: File;
  tags: number[];
  savedTags?: { revision: number; ids: number[] };
  request: string;
  id?: number;
  resume?: M['BuildUploadRead'];
  transfer?: M['UploadRead'];
  accepted?: boolean;
};
export function localFile(file: File, tags: number[] = []): LocalFile {
  return { file, tags, request: crypto.randomUUID() };
}
export function rulesOf(file?: Build | null) {
  return (file?.relations ?? []).filter((r): r is M['BuildRelationRead'] => 'target_mod_id' in r);
}
export function toRule(r: Rule): Rule {
  return {
    kind: r.kind,
    target_mod_id: r.target_mod_id,
    lower_version_id: r.lower_version_id,
    upper_version_id: r.upper_version_id,
    lower_inclusive: r.lower_inclusive,
    upper_inclusive: r.upper_inclusive,
    any_of_group_id: r.any_of_group_id,
    target_build_id: r.target_build_id,
    target_build_tag_ids: r.target_build_tag_ids,
    target_load_order: r.target_load_order,
    order_strength: r.order_strength,
  };
}
export function relationKind(kind: Rule['kind'], t: Translator) {
  switch (kind) {
    case 'required':
      return t('Обязательная зависимость');
    case 'optional':
      return t('Необязательная зависимость');
    case 'unstable':
      return t('Нестабильно');
    case 'conflict':
      return t('Конфликт');
  }
}
export type RuleInfo = Rule &
  Partial<
    Pick<
      M['BuildRelationRead'],
      'id' | 'lower_version_name' | 'upper_version_name' | 'target_filename'
    >
  >;
export function labels(r: RuleInfo, tags: M['TagRead'][], language: Language, t: Translator) {
  const lo = r.lower_version_name,
    hi = r.upper_version_name;
  return [
    r.target_filename,
    lo && hi && r.lower_version_id === r.upper_version_id
      ? lo
      : [lo && (r.lower_inclusive ? '≥ ' : '> ') + lo, hi && (r.upper_inclusive ? '≤ ' : '< ') + hi]
          .filter(Boolean)
          .join(' · '),
    ...(r.target_build_tag_ids ?? [])
      .map((id) => tags.find((tag) => tag.id === id))
      .map((tag) => tag && localizedName(tag, language)),
    r.target_load_order === 'before'
      ? t('Загружать раньше')
      : r.target_load_order === 'after'
        ? t('Загружать позже')
        : null,
    r.order_strength === 'recommended' ? t('Рекомендуется') : null,
    r.any_of_group_id ? t('Альтернатива') + ' ' + r.any_of_group_id : null,
  ]
    .filter(Boolean)
    .join(' · ');
}
export async function releases(
  client: Client,
  mod_id: number,
  editor = false,
  signal?: AbortSignal,
  relation_limit?: number,
) {
  const items: Version[] = [];
  let before_id: number | undefined;
  do {
    const page: M['VersionsPage'] = checked(
      await client.GET('/mods/{mod_id}/versions', {
        params: { path: { mod_id }, query: { editor, limit: 50, before_id, relation_limit } },
        signal,
      }),
    )!;
    items.push(...page.items);
    before_id = page.pagination.next ?? undefined;
  } while (before_id);
  return items;
}
export async function tagsFor(client: Client, game_id: number, signal?: AbortSignal) {
  const tags: M['TagRead'][] = [];
  for (let page = 0; ; page++) {
    const result = checked(
      await client.GET('/tags', {
        params: { query: { game_id, page, page_size: 50, include: ['group'] } },
        signal,
      }),
    )!;
    tags.push(...result.items);
    if (!result.pagination.has_next) return tags;
  }
}
export async function relatedMods(client: Client, ids: number[], signal?: AbortSignal) {
  const map = new Map<number, Related>();
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += 50) {
    const result = checked(
      await client.GET('/mods', {
        params: {
          query: {
            include: ['resources'],
            ids: unique.slice(i, i + 50),
            page_size: 50,
            adult: -1,
            show_not_public: true,
          },
        },
        signal,
      }),
    )!;
    for (const mod of result.items)
      map.set(mod.id, {
        name: mod.name,
        logo:
          mod.adult && !canShowAdult(false, mod.public)
            ? undefined
            : (mod.resources?.find((r) => r.type === 'logo')?.url ?? undefined),
      });
  }
  return map;
}
export async function createVersion(
  client: Client,
  mod_id: number,
  name: string,
  request_id: string,
) {
  return checked(
    await client.POST('/mods/{mod_id}/versions', {
      params: { path: { mod_id } },
      body: { name: name.trim(), request_id },
    }),
  )!.id;
}
export type BuildFile = { local: LocalFile; version_id: number; build_id?: number };

export async function sendBuildFiles(
  config: PublicConfig,
  owner_id: number,
  entries: BuildFile[],
  notify: UploadListener,
) {
  const track = batchProgress(
    entries.map(({ local }) => local),
    notify,
  );
  // One request body at a time. Loader processes accepted files independently.
  for (const entry of entries) {
    const { local } = entry;
    if (local.id || local.accepted) continue;
    try {
      await queueBuild(config, owner_id, entry, track(local));
      local.accepted = true;
    } catch (error) {
      await recoverBuild(config, local, error);
    }
  }
  for (const { local } of entries) {
    if (local.id) continue;
    const transfer = local.transfer;
    if (!transfer?.build_id) throw new Error(browserText('Не получен ID созданной записи'));
    try {
      await confirmFile(config, transfer, local.file.name, track(local));
      local.id = transfer.build_id;
    } catch (error) {
      await recoverBuild(config, local, error);
    }
  }
}

async function queueBuild(
  config: PublicConfig,
  owner_id: number,
  { version_id, local, build_id }: BuildFile,
  notify: UploadListener,
) {
  const { file } = local;
  if (local.resume) {
    const params = { path: { upload_id: local.transfer?.id ?? local.resume.id } };
    const client = managerClient(config);
    const renewed = checked(
      !local.transfer && ['expired', 'failed'].includes(local.resume.state)
        ? await client.POST('/uploads/{upload_id}/restart', { params })
        : await client.POST('/uploads/{upload_id}/credential', { params }),
    );
    if (!renewed || renewed.build_id !== build_id)
      throw new Error(browserText('Не удалось обновить ссылку загрузки'));
    local.transfer = renewed;
  }
  await queueFile(
    config,
    {
      owner_id,
      owner_type: 'mod',
      kind: 'mod_archive',
      format: archiveFormat(file.name),
      filename: file.name,
      request_id: local.request,
      ...(build_id ? { mode: 'replace', build_id } : { mode: 'create', version_id }),
    },
    file,
    notify,
    { transfer: local.transfer, onCreated: (t) => (local.transfer = t) },
  );
}

async function recoverBuild(config: PublicConfig, local: LocalFile, error: unknown) {
  if (local.transfer) {
    const latest = await managerClient(config)
      .GET('/uploads/{upload_id}', { params: { path: { upload_id: local.transfer.id } } })
      .catch(() => null);
    const status = latest?.data?.status;
    if (status === 'failed' || status === 'expired') {
      if (local.resume) local.resume = { ...local.resume, id: local.transfer.id, state: status };
      local.accepted = false;
      local.request = crypto.randomUUID();
      local.transfer = undefined;
    }
    if (status === 'completed' && local.transfer?.build_id) {
      local.id = local.transfer.build_id;
      return;
    }
  }
  throw error;
}
