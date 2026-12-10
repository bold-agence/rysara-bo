/**
 * Les copies faites depuis rysara-api suivent l'API : catalogue des permissions et codes d'erreur.
 * Lit en lecture seule le dossier de l'API (../rysara-api, ou RYSARA_API_DIR) ; sans lui (CI), le
 * test est ignoré.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const API_DIR = resolve(ROOT, process.env['RYSARA_API_DIR'] ?? '../rysara-api');
const skip = existsSync(join(API_DIR, 'src')) ? false : 'rysara-api not found next to rysara-bo';

const read = (...parts) => readFileSync(join(...parts), 'utf8');

/** Clés d'un objet écrit `  CODE: …` (deux espaces d'indentation), dans un extrait de fichier. */
function keysOf(text) {
  return [...text.matchAll(/^ {2}([A-Z][A-Z_]*):/gm)].map((match) => match[1]);
}

describe('copies of rysara-api', { skip }, () => {
  it('permission catalog: same codes, labels and order', () => {
    const pattern = /code: '([a-z.]+)',\s*(?:module: '[a-z]+',\s*)?label:\s*(['"])(.*?)\2/gs;
    const pairs = (text) => [...text.matchAll(pattern)].map((match) => [match[1], match[3]]);
    const api = pairs(read(API_DIR, 'src', 'users', 'permissions.catalog.ts'));
    const bo = pairs(read(ROOT, 'src', 'app', 'core', 'auth', 'permissions.ts'));
    assert.ok(api.length > 0);
    assert.deepEqual(bo, api);
  });

  it('error codes: every API code and field code has a French message', () => {
    const apiText = read(API_DIR, 'src', 'common', 'errors', 'error-codes.ts');
    const boText = read(ROOT, 'src', 'app', 'core', 'http', 'error-messages.ts');
    const split = (text, marker) => text.split(marker);
    const [apiErrors, apiFields] = split(apiText, 'FIELD_ERRORS');
    const [boErrors, boFields] = split(boText, 'FIELD_ERROR_MESSAGES = {');
    assert.deepEqual(keysOf(boErrors).sort(), keysOf(apiErrors).sort());
    assert.deepEqual(keysOf(boFields ?? '').sort(), keysOf(apiFields ?? '').sort());
  });
});
