const fs = require('node:fs');
const path = require('node:path');

function resolveProductionTarget(config, env = {}) {
  const generation = config.productionGeneration || 'v1';
  if (!['v1', 'v2'].includes(generation)) {
    throw new Error('productionGeneration must be v1 or v2');
  }
  const url = generation === 'v1'
    ? config.apiBaseUrl
    : env.PROD_V2_API_BASE_URL || config.productionV2ApiBaseUrl;
  if (!url) throw new Error('Production API URL is required');
  let parsed;
  try { parsed = new URL(url); } catch { throw new Error('Invalid production API URL'); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password ||
      parsed.search || parsed.hash || parsed.pathname !== '/') {
    throw new Error('Production API URL must be an HTTPS origin');
  }
  const origin = parsed.origin;
  if (generation === 'v2' && origin === new URL(config.apiBaseUrl).origin) {
    throw new Error('Production v2 must use a different API origin from v1');
  }
  return { generation, apiBaseUrl: origin };
}

module.exports = { resolveProductionTarget };

if (require.main === module) {
  try {
    const instance = process.argv[3] || 'christian_tube';
    if (!/^[a-z0-9_]+$/.test(instance)) throw new Error('Invalid instance');
    const config = JSON.parse(fs.readFileSync(
      path.join(__dirname, '..', 'instances', instance, 'config.json'), 'utf8',
    ));
    const target = resolveProductionTarget(config, process.env);
    const field = process.argv[2];
    if (!['generation', 'apiBaseUrl'].includes(field)) throw new Error('Invalid target field');
    console.log(target[field]);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
