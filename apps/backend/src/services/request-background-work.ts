// Cloud Run may suspend CPU after a response. Keep manual work in the request
// when running there; other hosts retain their existing background behavior.
export async function runRequestBackgroundWork(
  work: () => Promise<unknown>,
  onError: (error: unknown) => void,
  cloudRun = process.env.CLOUD_RUN_SCHEDULED_TASKS === 'true',
): Promise<boolean> {
  if (cloudRun) {
    await work();
    return true;
  }
  void Promise.resolve().then(work).catch(onError);
  return false;
}
