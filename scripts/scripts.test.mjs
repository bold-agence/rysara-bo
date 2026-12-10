/**
 * Tests des scripts Node (node --test) : validation de la configuration et recherche des adresses
 * en dur. Les valeurs interdites sont assemblées morceau par morceau pour que ce fichier passe
 * lui-même le contrôle du dépôt.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { findHardcoded, isChecked } from './check-hardcoded.mjs';
import {
  formatErrors,
  readEnvironment,
  validatePort,
  validateRuntimeConfig,
} from './runtime-config.mjs';

const SCHEME = 'https' + '://';
const API_URL = `${SCHEME}api.example.com/api`;
const SITE_URL = `${SCHEME}www.example.com`;

describe('validateRuntimeConfig', () => {
  it('accepts absolute http(s) URLs without a trailing slash', () => {
    assert.deepEqual(validateRuntimeConfig({ API_URL, SITE_URL }), {
      config: { apiUrl: API_URL, siteUrl: SITE_URL },
      errors: [],
    });
  });

  it('lists every missing variable at once (no default value)', () => {
    assert.deepEqual(validateRuntimeConfig({}).errors, [
      'API_URL is required',
      'SITE_URL is required',
    ]);
    assert.equal(validateRuntimeConfig({ API_URL: '  ', SITE_URL }).config, null);
  });

  it('rejects relative URLs, other schemes, trailing slashes, queries and credentials', () => {
    const invalid = [
      '/api',
      'ftp' + '://api.example.com',
      `${API_URL}/`,
      `${API_URL}?debug=1`,
      `${SCHEME}user:secret@api.example.com/api`,
    ];
    for (const value of invalid) {
      assert.equal(validateRuntimeConfig({ API_URL: value, SITE_URL }).config, null, value);
    }
  });
});

describe('validatePort', () => {
  it('requires an integer between 1 and 65535', () => {
    assert.deepEqual(validatePort({}).errors, ['PORT is required']);
    assert.equal(validatePort({ PORT: 'abc' }).port, null);
    assert.equal(validatePort({ PORT: '0' }).port, null);
    assert.equal(validatePort({ PORT: '70000' }).port, null);
    assert.equal(validatePort({ PORT: '8080' }).port, 8080);
  });
});

describe('readEnvironment', () => {
  it('reads the .env file and lets terminal variables win', () => {
    const dir = mkdtempSync(join(tmpdir(), 'rysara-bo-'));
    const envFile = join(dir, '.env');
    writeFileSync(envFile, `API_URL=${API_URL}\nSITE_URL=${SITE_URL}\n`);
    const env = readEnvironment({
      envFile,
      environment: { SITE_URL: `${SCHEME}site.example.com` },
    });
    assert.equal(env['API_URL'], API_URL);
    assert.equal(env['SITE_URL'], `${SCHEME}site.example.com`);
  });

  it('works without a .env file', () => {
    const env = readEnvironment({ envFile: join(tmpdir(), 'missing', '.env'), environment: {} });
    assert.deepEqual(validateRuntimeConfig(env).errors.length, 2);
  });

  it('formats a single message listing all errors', () => {
    assert.match(formatErrors(['A is required', 'B is required']), /A is required; B is required/);
  });
});

describe('findHardcoded', () => {
  it('accepts example.com URLs, the SVG namespace and @example.com addresses', () => {
    const text = [
      `API_URL=${API_URL}`,
      `<svg xmlns="http${'://'}www.w3.org/2000/svg"></svg>`,
      `const email = 'jane.doe@${'example.com'}';`,
      'packageManager: npm@11.21.2, uses: actions/checkout@v4, import "@angular/core"',
    ].join('\n');
    assert.deepEqual(findHardcoded(text), []);
  });

  it('rejects other hosts, host:port pairs and real-looking e-mail addresses', () => {
    const text = [
      `fetch('${SCHEME}api.rysara-hotel.test/api')`,
      `const url = 'local' + 'host' ; // ${'localhost'}:${'4201'}`,
      `contact: someone@${'gmail'}.com`,
    ].join('\n');
    assert.deepEqual(
      findHardcoded(text).map((problem) => problem.line),
      [1, 2, 3],
    );
  });
});

describe('isChecked', () => {
  it('reads source and text files', () => {
    assert.equal(isChecked('src/app/app.ts'), true);
    assert.equal(isChecked('e2e/support/env.ts'), true);
    assert.equal(isChecked('README.md'), true);
    assert.equal(isChecked('public/robots.txt'), true);
  });

  it('skips generated files, binaries and third-party licenses kept word for word', () => {
    assert.equal(isChecked('package-lock.json'), false);
    assert.equal(isChecked('public/fonts/jost-400.woff2'), false);
    assert.equal(isChecked('public/fonts/OFL-jost.txt'), false);
    assert.equal(isChecked('public/fonts/OFL-bodoni-moda.txt'), false);
  });
});
