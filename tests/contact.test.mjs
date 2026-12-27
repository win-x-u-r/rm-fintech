import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/api/contact.js';
const good = { name: 'Sara', company: 'Acme\r\nBcc: x@y.z', email: 'sara@acme.ae', interest: 'VAT', topic: 'Book a consultation', message: 'Line 1\nLine 2', website: '' };
const env = { RESEND_API_KEY: 'test', CONTACT_FROM: 'Site <site@example.com>' };
const run = async (body, e = env, origin = 'https://site.test', status = 200) => {
  const calls = []; const real = globalThis.fetch;
  globalThis.fetch = async (u, o) => { calls.push({ u, body: JSON.parse(o.body) }); return new Response('{}', { status }); };
  try {
    const r = await onRequestPost({ env: e, request: new Request('https://site.test/api/contact', { method: 'POST', headers: { origin }, body: typeof body === 'string' ? body : JSON.stringify(body) }) });
    return { status: r.status, calls };
  } finally { globalThis.fetch = real; }
};
test('sends a valid enquiry, with reply-to and a one-line subject', async () => {
  const r = await run(good); assert.equal(r.status, 200); assert.equal(r.calls.length, 1);
  const b = r.calls[0].body; assert.deepEqual(b.to, ['Sales@RmFintech.com']); assert.equal(b.reply_to, 'sara@acme.ae');
  assert.ok(!/[\r\n]/.test(b.subject)); assert.ok(b.text.includes('Line 1\nLine 2'));
});
test('rejects bad input without sending', async () => {
  for (const b of ['nope', 'null', { ...good, email: 'x' }, { ...good, name: '' }, { ...good, message: 'x'.repeat(4001) }]) {
    const r = await run(b); assert.equal(r.status, 400); assert.equal(r.calls.length, 0);
  }
});
test('drops bots and other sites', async () => {
  const bot = await run({ ...good, website: 'spam' }); assert.equal(bot.status, 200); assert.equal(bot.calls.length, 0);
  assert.equal((await run(good, env, 'https://evil.test')).status, 403);
});
test('adds the e-invoicing questionnaire to the email', async () => {
  const entity = { entityName: 'Acme Trading LLC', independentVat: 'yes', groupVat: 'no', arSystem: 'SAP', apSystem: '', invoicesOut: '1200', invoicesIn: '0', over5m: 'no' };
  const r = await run({ ...good, entities: [entity, { entityName: 'Acme Two' }] }); assert.equal(r.status, 200);
  const { text } = r.calls[0].body;
  for (const line of ['Legal entity 1', 'Legal entity name: Acme Trading LLC', 'Independent VAT: Yes', 'Part of group VAT: No', 'accounts payable: -', 'Invoices OUT per year (B2B & B2G): 1200', 'Invoices IN per year (B2B & B2G): 0', 'Annual revenue AED 5M or more: No', 'Legal entity 2', 'Acme Two']) assert.ok(text.includes(line), line);
  assert.ok(!(await run(good)).calls[0].body.text.includes('QUESTIONNAIRE'));
  for (const entities of ['x', Array(11).fill(entity), [{ ...entity, over5m: 'maybe' }], [{ ...entity, invoicesOut: '-5' }]]) assert.equal((await run({ ...good, entities })).status, 400);
});
test('reports failure instead of pretending', async () => {
  assert.equal((await run(good, {})).status, 503); assert.equal((await run(good, env, undefined, 422)).status, 502);
});
