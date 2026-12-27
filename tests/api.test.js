const request = require('supertest');
const { app } = require('../server');
describe('API routing and health', () => {
  test('unknown API route returns a structured JSON 404', async () => {
    const response = await request(app).get('/api/not-a-route');
    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ success: false, code: 'API_NOT_FOUND' });
  });
  test('health reports database connectivity separately', async () => {
    const response = await request(app).get('/api/health');
    expect(response.status).toBe(200);
    expect(response.body.data).toHaveProperty('server', 'healthy');
    expect(response.body.data).toHaveProperty('database');
  });
});
