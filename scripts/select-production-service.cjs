const { execFileSync } = require('node:child_process');

function selectProductionService(generation, env) {
  if (!['v1', 'v2'].includes(generation)) throw new Error('Invalid production generation');
  const legacy = env.RENDER_PROD_SERVICE_ID;
  const next = env.RENDER_PROD_V2_SERVICE_ID;
  if (generation === 'v2' && (!legacy || !next || legacy === next)) {
    throw new Error('Distinct legacy and v2 Render service IDs are required');
  }
  const selected = generation === 'v2' ? next : legacy;
  if (!selected) throw new Error('Production Render service ID is required');
  return selected;
}
module.exports = { selectProductionService };
if (require.main === module) {
  try {
    const generation = execFileSync(process.execPath,
      [require.resolve('./production-target.cjs'), 'generation'], { encoding: 'utf8' }).trim();
    console.log(selectProductionService(generation, process.env));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
