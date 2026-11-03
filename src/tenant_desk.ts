import {createServer} from 'node:http';
import {readFile, writeFile, rename} from 'node:fs/promises';
import {z} from 'zod';
import {control, ControlError} from './credential_control.ts';
import {matterBody, nextAction} from './matter_followup.ts';

const issueBody = z.object({
  tenant: z.string().min(1), email: z.string().email(), name: z.string().min(1),
  scopes: z.array(z.string().min(1)).min(1), requestId: z.string().min(1)
}).strict();
const exitBody = z.object({
  tenant: z.string().min(1), keyId: z.string().min(1), userId: z.string().min(1)
}).strict();
type Exit = z.infer<typeof exitBody> & {keyRevoked: boolean; userDeleted: boolean};
type Journal = Record<string, Exit>;
const journalPath = new URL('../handoffs.json', import.meta.url);
let journal: Journal;
try { journal = JSON.parse(await readFile(journalPath, 'utf8')) as Journal; }
catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  journal = {};
}
async function save() {
  const temporary = new URL('../handoffs.json.next', import.meta.url);
  await writeFile(temporary, JSON.stringify(journal), {mode: 0o600});
  await rename(temporary, journalPath);
}
// Serialize journal changes in this single service process.
let pending: Promise<unknown> = Promise.resolve();
function serialized<T>(task: () => Promise<T>): Promise<T> {
  const result = pending.then(task);
  pending = result.catch(() => undefined);
  return result;
}

createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method !== 'POST') { res.writeHead(405).end('{}'); return; }
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 16384) { res.writeHead(413).end('{}'); return; }
    }
    let body: unknown;
    try { body = JSON.parse(raw); }
    catch { res.writeHead(400).end(JSON.stringify({error: 'Expected JSON'})); return; }
    const output = await serialized(async () => {
      if (req.url === '/tenant/issue') {
        const input = issueBody.parse(body);
        if (journal[input.tenant]) throw new ControlError(409, 'Tenant is offboarding');
        const user = await control('POST', '/v1/auth/user/create', {
          email: input.email, name: input.name, metadata: {tenant: input.tenant},
          idempotency_key: `${input.requestId}:owner`
        });
        const credential = await control('POST', '/v1/account/keys/create', {
          name: `${input.tenant}:matter-desk`, scopes: input.scopes,
          idempotency_key: `${input.requestId}:credential`
        });
        return {tenant: input.tenant, user, credential};
      }
      if (req.url === '/matter/next') {
        const input = matterBody.parse(body);
        if (journal[input.tenant]) throw new ControlError(409, 'Tenant is offboarding');
        return {tenant: input.tenant, matter: input.matter, action: nextAction(input, new Date())};
      }
      if (req.url === '/tenant/offboard') {
        const input = exitBody.parse(body);
        if (!process.env.INFRAI_CONTROL_KEY_ID) throw new Error('Set INFRAI_CONTROL_KEY_ID');
        if (input.keyId === process.env.INFRAI_CONTROL_KEY_ID) {
          throw new ControlError(400, 'Keep the service credential active');
        }
        let entry = journal[input.tenant];
        if (entry && (entry.keyId !== input.keyId || entry.userId !== input.userId)) {
          throw new ControlError(409, 'Use the original tenant credential binding');
        }
        if (!entry) {
          entry = {...input, keyRevoked: false, userDeleted: false};
          journal[input.tenant] = entry;
          await save();
        }
        if (!entry.keyRevoked) {
          await control('DELETE', `/v1/account/keys/revoke/${encodeURIComponent(entry.keyId)}`);
          entry.keyRevoked = true;
          await save();
        }
        if (!entry.userDeleted) {
          await control('DELETE', `/v1/auth/user/delete/${encodeURIComponent(entry.userId)}`);
          entry.userDeleted = true;
          await save();
        }
        return {tenant: input.tenant, status: 'offboarded', keyRevoked: true, userDeleted: true};
      }
      throw new ControlError(404, 'Route not found');
    });
    res.writeHead(200).end(JSON.stringify(output));
  } catch (error) {
    const status = error instanceof z.ZodError ? 400
      : error instanceof ControlError ? error.status : 502;
    res.writeHead(status).end(JSON.stringify({error: error instanceof ControlError
      ? error.detail : error instanceof z.ZodError ? error.issues : 'Request could not complete'}));
  }
}).listen(3000, '127.0.0.1', () => console.log('Tenant desk: http://127.0.0.1:3000'));
