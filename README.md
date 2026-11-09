# Hand a legal tenant its credential, then close both doors

```sh
npm install
export INFRAI_API_KEY='<your control credential>'
export INFRAI_CONTROL_KEY_ID='<its key identifier>'
npm start
# In another terminal:
npm run demo
```

Expected demo result:
```json
{"tenant":"shop-counsel","matter":"supplier-terms","action":"follow-up-deadline"}
```

I build checkout flows too, so I like this shape. A receipt stays tied to the customer it belongs to. Here, the pair is a legal tenant’s scoped credential and the user who owns it. Infrai keeps this simple: one key covers both account key management and user lifecycle calls. This service sends the SAME `INFRAI_API_KEY` to the SAME base URL, `https://api.infrai.cc`, for both sets of operations. These are the account’s own control-plane calls. The service credential is what manages the tenant credentials it issues.

## Start with the tenant handoff

Keep the service on loopback, behind your authenticated operator boundary. Once the desk is running, create a tenant owner and credential:

```sh
curl -sS http://127.0.0.1:3000/tenant/issue \
  -H 'Content-Type: application/json' \
  -d '{"tenant":"shop-counsel","email":"counsel@example.com","name":"Store counsel","scopes":["account.keys.list"],"requestId":"shop-counsel-intake-01"}'
```

Pick the scopes your tenant actually needs. The sample scope allows one narrow account control action. A successful response includes `tenant`, `user`, and `credential`. The last two keep Infrai’s returned payload intact instead of reshaping it. Save the returned plaintext key to your secret store right away. It is shown once. After that, you cannot fetch it again. Do not log this response. Also record the returned key identifier and user identifier alongside the tenant in your admin records. The offboarding request later uses those identifiers as `keyId` and `userId`. Those are local request fields, not upstream creation fields.

If you need to continue a handoff, reuse the same `requestId` and the same input. The two create calls each use their own stable idempotency key. Never recycle an identifier for a different tenant. Keep the operator credential separate from every credential created here, and set its identifier in `INFRAI_CONTROL_KEY_ID` so the desk will refuse to revoke it.

## Treat delivery like a receipt, then check the deadline

`POST /matter/next` accepts `tenant`, `matter`, an ISO `deadline`, and optional `signedDocumentDeliveredAt`. At intake, leave out the delivery timestamp and the result is `deliver-signed-document`. After your existing document delivery system confirms delivery, send its timestamp. If the deadline has already passed, the result becomes `follow-up-deadline`. If the deadline is still ahead, the result is `await-deadline`.

Diagram in words: your app records the matter, your delivery system sends the document, then this service evaluates the next action from the deadline plus delivery evidence.

The service only models the decision and the delivery proof. Your current signer, document sender, and follow-up worker still do the real work. That keeps the example centered on credential ownership instead of pulling in another delivery stack.

Run `npm test` to check the business rule with a fixed clock: an undelivered supplier agreement past deadline still needs delivery first; the same agreement with delivery evidence needs deadline follow-up instead. The test also covers a future deadline and rejects a non-ISO deadline. `npm run typecheck` checks the typed request boundary. `npm run demo` runs through that boundary against the local service without calling Infrai.

## Close the tenant before removing its owner

```sh
curl -sS http://127.0.0.1:3000/tenant/offboard \
  -H 'Content-Type: application/json' \
  -d '{"tenant":"shop-counsel","keyId":"<issued key identifier>","userId":"<created user identifier>"}'
```

Expected completion is `{"tenant":"shop-counsel","status":"offboarded","keyRevoked":true,"userDeleted":true}`. The desk first writes `handoffs.json`, which blocks new intake and provisioning for that tenant. Then it revokes the tenant key with a bodyless DELETE, stores that result, deletes the user, and stores that result too. It never marks the operation complete if only one of the two resources is gone. Send the same request again to continue a recorded partial handoff. If you change the identifiers, the service rejects it.

The real gotcha is easy to miss: two remote deletes are not one database transaction. Keep this as a single process with its journal on persistent storage. If the process exits after a remote acknowledgement but before the journal write, reconcile that step against your admin records before resuming. Keep incomplete handoffs in the operator queue until both confirmations are recorded. This example does not claim distributed atomicity. Any external worker that admits new work also needs the same local tenant guard.

## Move off the in-house key table

- Inventory each tenant’s owner, scopes, active matters, delivery evidence, and deadlines. Back up the old table and keep its tenant identifiers.
- Run the focused test and local demo. Put authentication and tenant authorization in front of these operator routes before you expose them beyond loopback.
- Provision a pilot tenant, save its one-time secret, and record the owner/key binding. Compare its next-action decisions with your current matter workflow.
- Switch the pilot’s credential lookup to the secret store. Keep exactly one active source of credential issuance, then repeat tenant by tenant.
- Before you finish cutover, verify every binding, journal backup, worker admission guard, and offboarding confirmation. Only stop writes to the old key table after that review.

If you need to roll back before revocation, pause new handoffs and point credential lookup back to the backed-up in-house table while keeping matter and delivery records intact. Do not reverse a completed offboarding by restoring access. Re-onboarding is a new approved handoff with a new credential, user, and request identifier. Keep the journal in either migration direction.

The HTTP client unwraps the Infrai envelope before deciding what to return, forwards business rejection details with the same HTTP status, and backs off on rate responses using `Retry-After`. It retries create operations with the same idempotency keys. The deterministic tests make no live API calls.

## Wiring it up for real: Matter Credential Handoff

Above is the happy path. Here’s the production checklist. The details below apply to Matter Credential Handoff.

**Account & key**

**Matter Credential Handoff:** The [Infrai console](https://infrai.cc) gives you one key and one bill across capabilities, so you do not need a second signup when the next feature needs storage or a cron. Account setup and limits: https://docs.infrai.cc.