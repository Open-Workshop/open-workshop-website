export function createSearchRequest(debounceMs: number) {
  let timer: ReturnType<typeof setTimeout>;
  let controller: AbortController | undefined;

  function cancel() {
    clearTimeout(timer);
    controller?.abort();
    controller = undefined;
  }

  return {
    cancel,
    schedule(job: () => void) {
      cancel();
      timer = setTimeout(job, debounceMs);
    },
    begin(timeoutMs: number) {
      cancel();
      const request = new AbortController();
      controller = request;
      return {
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(timeoutMs)]),
        isCurrent: () => controller === request,
      };
    },
  };
}
