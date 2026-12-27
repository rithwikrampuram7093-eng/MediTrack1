const { identifyTarget, validateTarget } = require('../scripts/seed-demo');

describe('demo seed target confirmation', () => {
  test('prints only host and database identity, never URI credentials', () => {
    const target = identifyTarget('mongodb+srv://atlas.example.mongodb.net/meditrack_demo?retryWrites=true');
    expect(target).toEqual({ database: 'meditrack_demo', host: 'atlas.example.mongodb.net' });
    expect(JSON.stringify(target)).not.toContain('mongodb+srv://');
  });

  test('requires the exact approved demo database name', () => {
    expect(() => validateTarget({ database: 'meditrack_demo', host: 'atlas.example' }, undefined)).toThrow('--confirm-target=meditrack_demo');
    expect(() => validateTarget({ database: 'meditrack_demo', host: 'atlas.example' }, 'another_demo')).toThrow('Explicit confirmation');
    expect(() => validateTarget({ database: 'meditrack_demo', host: 'atlas.example' }, 'meditrack_demo')).not.toThrow();
  });

  test('refuses production-like names and names without a demo/test suffix', () => {
    expect(() => validateTarget({ database: 'clinic_prod_demo', host: 'atlas.example' }, 'clinic_prod_demo')).toThrow('Production and live');
    expect(() => validateTarget({ database: 'meditrack', host: 'atlas.example' }, 'meditrack')).toThrow('must end in _demo or _test');
  });
});
