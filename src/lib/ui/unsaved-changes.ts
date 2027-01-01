import { beforeNavigate } from '$app/navigation';
type BeforeNavigate = Parameters<Parameters<typeof beforeNavigate>[0]>[0];

export function guardUnsavedChanges(
  message: () => string | undefined,
  skip?: (navigation: BeforeNavigate) => boolean,
) {
  beforeNavigate((navigation) => {
    if (skip?.(navigation)) return;
    const warning = message();
    if (!warning) return;
    if (navigation.willUnload || !confirm(warning)) navigation.cancel();
  });
}
