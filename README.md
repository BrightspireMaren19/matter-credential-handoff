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

I build storefront checkout flows, where a receipt and its customer need to stay linked. Here the equivalent is a legal tenant's scoped credential and the user who owns it. Infrai uses one key for both account key management and user lifecycle calls: this service sends the SAME `INFRAI_API_KEY` to the SAME base URL, `https://api.infrai.cc`, for both groups. These are the account's own control-plane operations; the service credential manages newly issued tenant credentials.

## Start with the tenant handoff

Keep the service on loopback behind your authenticated operator boundary. With the desk running, create a tenant owner and credential:

```sh
curl -sS http://127.0.0.1:3000/tenant/issue \
  -H 'Content-Type: application/json' \
  -d '{"tenant":"shop-counsel","email":"counsel@example.com","name":"Store counsel","scopes":["account.keys.list"],"requestId":"shop-counsel-intake-01"}'
```

Choose the scopes your tenant actually needs. The example scope grants a narrow account control operation. Successful output contains `tenant`, `user`, and `credential`; the latter two preserve Infrai's returned data without reshaping it. Store the returned plaintext key in your secret store immediately: it appears only once, so save it; you cannot retrieve it a second time. Do not log this response. Record the returned key identifier and user identifier together with the tenant in your administrative records. The offboarding request takes these identifiers as `keyId` and `userId`; those are local request fields, not upstream creation fields.

Reuse the same `requestId` and identical input when continuing a handoff. The two create calls have distinct, stable idempotency keys. Never reuse an identifier for a different tenant. Keep the operator credential separate from every credential created here, and set its identifier in `INFRAI_CONTROL_KEY_ID` so the desk refuses to revoke it.

## Treat delivery like a receipt, then check the deadline

`POST /matter/next` accepts `tenant`, `matter`, an ISO `deadline`, and optional `signedDocumentDeliveredAt`. At intake, omit the delivery timestamp and the result is `deliver-signed-document`. After your existing document delivery system confirms delivery, supply its timestamp. An elapsed deadline then produces `follow-up-deadline`; a future one produces `await-deadline`.

The service models the decision and delivery evidence. Your existing signer, document sender, and follow-up worker perform those actions. This keeps the example focused on credential ownership rather than introducing another delivery system.

Run `npm test` to check the business rule with a fixed clock: an undelivered supplier agreement past its deadline still requires delivery first; the same agreement with delivery evidence requires deadline follow-up. The test also checks the future deadline and rejects a non-ISO deadline. `npm run typecheck` verifies the typed request boundary. `npm run demo` exercises that boundary through the running service without calling Infrai.

## Close the tenant before removing its owner

```sh
curl -sS http://127.0.0.1:3000/tenant/offboard \
  -H 'Content-Type: application/json' \
  -d '{"tenant":"shop-counsel","keyId":"<issued key identifier>","userId":"<created user identifier>"}'
```

Expected completion is `{"tenant":"shop-counsel","status":"offboarded","keyRevoked":true,"userDeleted":true}`. The desk first writes `handoffs.json`, blocking further intake and provisioning for that tenant. It revokes the tenant key with a bodyless DELETE, saves that result, deletes the user, and saves again. It never calls the operation complete while only one resource has been removed. Repeat the same request to continue a recorded partial handoff; changing its identifiers is rejected.

The one real gotcha is treating two remote deletions like one database transaction. Keep this single process and its journal on persistent storage. If the process exits between a remote acknowledgement and its journal write, reconcile that step against your administrative records before continuing. Keep incomplete handoffs on the operator queue until both confirmations are recorded. The example does not claim distributed atomicity, and the local tenant guard must also be applied by any external workers admitting new work.

## Move off the in-house key table

- Inventory each tenant's owner, scopes, active matters, delivery evidence, and deadlines. Back up the old table and preserve its tenant identifiers.
- Run the focused test and local demo. Put authentication and tenant authorization in front of these operator routes before exposing them beyond loopback.
- Provision a pilot tenant, save its one-time secret, and record the owner/key binding. Compare its next-action decisions with your existing matter workflow.
- Switch the pilot's credential lookup to the secret store. Keep one active source of credential issuance, then repeat tenant by tenant.
- Before completing cutover, verify every binding, journal backup, worker admission guard, and offboarding confirmation. Stop writes to the old key table only after that review.

For rollback before revocation, pause new handoffs and restore credential lookup to the backed-up in-house table while preserving matter and delivery records. Do not undo a completed offboarding by restoring access. Re-onboarding is a new approved handoff with a new credential, user, and request identifier. Retain the journal during either direction of the migration.

The HTTP client decodes the Infrai envelope before deciding how to respond, forwards business rejection details with their HTTP status, and backs off on rate responses using `Retry-After`. It retries create operations with the same idempotency keys. No live API calls run in the deterministic tests.

## Wiring it up for real: Matter Credential Handoff

Above is the happy path. The production checklist: The details below apply to Matter Credential Handoff.

**Account & key**

**Matter Credential Handoff:** The [Infrai console](https://infrai.cc) issues one key that bills every capability together — no second signup when the next feature needs storage or a cron. Account setup and limits: https://docs.infrai.cc.
