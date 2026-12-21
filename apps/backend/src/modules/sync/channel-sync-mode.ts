export function isIncrementalChannelSync(
  status: string | null | undefined, cursor: string | null | undefined, full: boolean | undefined, productionV2: boolean,
): boolean {
  return !full && !cursor && (status === 'COMPLETED' || (productionV2 && status === 'PARTIAL'));
}
