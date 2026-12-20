async function createBackup(hostname) {
  const token = process.env.NEON_API_KEY;
  if (!token) throw new Error('Neon backup token required');
  async function request(endpoint, body) {
    const response = await fetch('https://console.neon.tech/api/v2/' + endpoint, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) throw new Error('Neon backup API failed with HTTP ' + response.status + ' at ' + endpoint.split('/').filter(x => !x.includes('?')).join('/'));
    return response.json();
  }
  const endpointId = hostname.split('.')[0].replace(/-pooler$/, '');
  const { organizations } = await request('users/me/organizations');
  for (const org of organizations) {
    let cursor;
    do {
    const page = await request('projects?limit=100&org_id=' + encodeURIComponent(org.id) + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
    for (const project of page.projects) {
      const { endpoints } = await request('projects/' + project.id + '/endpoints');
      const endpoint = endpoints.find(e => e.id === endpointId);
      if (!endpoint) continue;
      const name = 'prod-v2-pre-migration-' + (process.env.GITHUB_RUN_ID || Date.now());
      const result = await request('projects/' + project.id + '/branches', {
        branch: { parent_id: endpoint.branch_id, name },
      });
      console.log('Created Neon recovery branch: ' + result.branch.id + ' (' + name + ')');
      return;
    }
    cursor = page.pagination?.cursor;
    } while (cursor);
  }
  throw new Error('Neon target endpoint not found for backup');
}
module.exports = { createBackup };
