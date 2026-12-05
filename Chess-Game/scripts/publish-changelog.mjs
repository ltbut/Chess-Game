import { createSign } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION_PATTERN = /^v?\d+(?:\.\d+){2,3}$/;
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DOCS_DIR = resolve(ROOT, 'docs');

function fail(message) {
  throw new Error(`[changelog] ${message}`);
}

async function parseArgs() {
  const args = process.argv.slice(2);
  const publish = args.includes('--publish');
  const versionArg = args.find((arg) => arg.startsWith('--version='))?.slice('--version='.length);
  // npm exposes `npm run deploy --version=0.1.2` as npm_config_version.
  const version = versionArg || process.env.RELEASE_VERSION || process.env.npm_config_version;
  if (version) {
    if (!VERSION_PATTERN.test(version)) fail(`Invalid release version: ${version}. Use x.y.z, x.y.z.w, or prefix with v.`);
    return { version, publish };
  }

  const candidates = (await readdir(DOCS_DIR))
    .map((fileName) => fileName.match(/^changelogs-(v?\d+(?:\.\d+){2,3})\.json$/)?.[1])
    .filter(Boolean);
  if (candidates.length === 1) {
    console.log(`[changelog] Using the only outcome file found: ${candidates[0]}.`);
    return { version: candidates[0], publish };
  }
  if (candidates.length > 1) {
    fail(`Multiple outcome files found (${candidates.join(', ')}). Set RELEASE_VERSION explicitly.`);
  }
  fail('No outcome file found. Create docs/changelogs-x.y.z.json, docs/changelogs-x.y.z.w.json, or set RELEASE_VERSION.');
}

function validateDocument(raw, version, fileName) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail(`${fileName} must contain a JSON object.`);
  if (raw.version !== version) fail(`${fileName}.version must equal ${version}.`);
  if (typeof raw.title !== 'string' || !raw.title.trim()) fail(`${fileName}.title must be a non-empty string.`);
  if (typeof raw.summary !== 'string' || !raw.summary.trim()) fail(`${fileName}.summary must be a non-empty string.`);
  if (!Array.isArray(raw.changes) || raw.changes.length === 0 || raw.changes.some((item) => typeof item !== 'string' || !item.trim())) {
    fail(`${fileName}.changes must be a non-empty array of strings.`);
  }
  if (typeof raw.published !== 'boolean') fail(`${fileName}.published must be boolean.`);
  if (typeof raw.releasedAt !== 'string' || Number.isNaN(Date.parse(raw.releasedAt))) {
    fail(`${fileName}.releasedAt must be a valid ISO-8601 date string.`);
  }
  const expectedName = `changelogs-${version}.json`;
  if (fileName !== expectedName) fail(`Expected outcome file ${expectedName}, found ${fileName}.`);
  return {
    version,
    title: raw.title.trim(),
    summary: raw.summary.trim(),
    changes: raw.changes.map((item) => item.trim()),
    published: raw.published,
    releasedAt: new Date(raw.releasedAt).toISOString(),
  };
}

async function loadDocument(version) {
  const fileName = `changelogs-${version}.json`;
  const filePath = resolve(DOCS_DIR, fileName);
  let raw;
  try {
    raw = JSON.parse(await readFile(filePath, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') fail(`Missing required outcome file docs/${fileName}.`);
    fail(`Could not parse docs/${fileName}: ${error.message}`);
  }
  return { fileName, filePath, document: validateDocument(raw, version, basename(filePath)) };
}

function base64Url(value) {
  return Buffer.from(value).toString('base64url');
}

async function getAccessToken(credentials) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64Url(JSON.stringify({
    iss: credentials.client_email,
    scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  }));
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${payload}`);
  const assertion = `${header}.${payload}.${signer.sign(credentials.private_key, 'base64url')}`;
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  const result = await response.json();
  if (!response.ok || !result.access_token) fail(`Google token request failed: ${result.error_description || result.error || response.statusText}`);
  return result.access_token;
}

async function publish(version, document) {
  const credentialsPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (!credentialsPath) fail('GOOGLE_APPLICATION_CREDENTIALS is required to publish a changelog.');
  let credentials;
  try {
    credentials = JSON.parse(await readFile(resolve(credentialsPath), 'utf8'));
  } catch (error) {
    fail(`Could not read service-account credentials: ${error.message}`);
  }
  if (!credentials.client_email || !credentials.private_key || !credentials.project_id) fail('Service-account JSON is missing client_email, private_key, or project_id.');
  const token = await getAccessToken(credentials);
  const name = `projects/${credentials.project_id}/databases/(default)/documents/changelogs/${version}`;
  const body = {
    fields: {
      version: { stringValue: document.version },
      title: { stringValue: document.title },
      summary: { stringValue: document.summary },
      changes: { arrayValue: { values: document.changes.map((value) => ({ stringValue: value })) } },
      published: { booleanValue: document.published },
      releasedAt: { timestampValue: document.releasedAt },
    },
  };
  const response = await fetch(`https://firestore.googleapis.com/v1/${name}`, {
    method: 'PATCH',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) fail(`Firestore upload failed: ${response.status} ${await response.text()}`);
  console.log(`[changelog] Published changelogs/${version} to Firestore.`);
}

const { version, publish: shouldPublish } = await parseArgs();
const { fileName, document } = await loadDocument(version);
console.log(`[changelog] Validated docs/${fileName} (${document.changes.length} changes).`);
if (shouldPublish) await publish(version, document);
