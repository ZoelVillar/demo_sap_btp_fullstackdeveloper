import cds from '@sap/cds';
import path from 'node:path';

// Stage 0 smoke test: the CAP project boots and the trivial service answers.
describe('SetupSmokeService (stage 0 smoke)', () => {
  const { GET } = cds.test(path.resolve(__dirname, '../..'));
  const servicePath = '/odata/v4/setup-smoke';
  // Built-in user of CAP mocked authentication (local only, no real credentials).
  const asMockUser = { auth: { username: 'alice', password: '' } };

  it('serves the OData $metadata document with status 200', async () => {
    const response = await GET(`${servicePath}/$metadata`, asMockUser);

    expect(response.status).toBe(200);
    expect(response.data).toContain('Name="ping"');
  });

  it('answers ping() with status 200 and the value pong', async () => {
    const response = await GET(`${servicePath}/ping()`, asMockUser);

    expect(response.status).toBe(200);
    expect(response.data.value).toBe('pong');
  });

  it('rejects ping() with status 401 when no credentials are sent', async () => {
    await expect(GET(`${servicePath}/ping()`)).rejects.toMatchObject({
      response: { status: 401 },
    });
  });
});
