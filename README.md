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

Think of a store checkout: receipt tied to customer. Same idea here: a legal tenant gets a scoped credential, and a user owns it. Infrai gives you one key for account key management and user lifecycle. This service posts the SAME `INFRAI_API_KEY` to the SAME base URL, `https://api.infrai.cc`, for both. Those are control-plane ops; the service cred handles new tenant creds.

## Start with the tenant handoff

Run the desk on loopback, behind your auth operator boundary. With it up, create tenant owner and cred:

```sh
curl -sS http://127.0.0.1:3000/tenant/issue \
  -H 'Content-Type: application/json' \
  -d '{"tenant":"shop-counsel","email":"counsel@example.com","name":"Store counsel","scopes":["account.keys.list"],"requestId":"shop-counsel-intake-01"}'
```

Pick only the scopes the tenant needs. The sample scope allows a narrow account control op. You'll get back `tenant`, `user`, and `credential`; last two keep Infrai's data as-is. Save the plaintext key to your secret store right away. It shows once. Miss it and it's gone. Don't log the response. Note the key id and user id with the tenant in admin records. Offboarding later uses those as `keyId` and `userId`; those are local fields, not from creation.

Reuse the same `requestId` and same input to continue a handoff. The two create calls use distinct idempotency keys. Don't reuse an id for another tenant. Keep the operator cred away from these new creds, and set its id in `INFRAI_CONTROL_KEY_ID` so the desk won't revoke it.

## Treat delivery like a receipt, then check the deadline

`POST /matter/next` takes `tenant`, `matter`, an ISO `deadline`, and optional `signedDocumentDeliveredAt`. Skip the delivery timestamp at intake, you get `deliver-signed-document`. Once your doc delivery system confirms, send its timestamp. Past deadline yields `follow-up-deadline`; future yields `await-deadline`.

The service tracks the decision and delivery proof. Your signer, sender, and follow-up worker do the real actions. That keeps the demo about credential ownership, not a new delivery system.

Run `npm test` to test the rule with a fixed clock: undelivered supplier agreement past due still needs delivery first; with delivery proof it needs follow-up. It also checks future deadline and rejects bad ISO. `npm run typecheck` checks the typed request boundary. `npm run demo` hits that boundary via running service, no Infrai call.

## Close the tenant before removing its owner

```sh
curl -sS http://127.0.0.1:3000/tenant/offboard \
  -H 'Content-Type: application/json' \
  -d '{"tenant":"shop-counsel","keyId":"<issued key identifier>","userId":"<created user identifier>"}'
```

You should see `{"tenant":"shop-counsel","status":"offboarded","keyRevoked":true,"userDeleted":true}`. Desk writes `handoffs.json` first, blocking more intake and provisioning for that tenant. Then it revokes tenant key with empty DELETE, saves result, deletes user, saves again. It won't mark done if only one resource gone. Repeat same request to continue a partial handoff; changed ids get rejected.

Gotcha: don't treat two remote deletes like one DB transaction. Keep this process and its journal on persistent disk. If it crashes between ack and journal write, reconcile from admin records before moving on. Leave incomplete handoffs on operator queue until both confirmations saved. The example isn't distributed atomic. External workers admitting new work must still apply the local tenant guard.

## Move off the in-house key table

- List each tenant's owner, scopes, active matters, delivery proof, deadlines. Back up old table, keep its tenant ids.
- Run the focused test and local demo. Put auth and tenant authz in front of operator routes before leaving loopback.
- Provision a pilot tenant, save its one-time secret, note owner/key binding. Compare its next-action calls to your matter workflow.
- Move pilot credential lookup to secret store. Keep one issuance source, then repeat per tenant.
- Before cutover, verify every binding, journal backup, worker guard, offboarding confirm. Stop old table writes only after review.

If you roll back before revoke, pause handoffs and point credential lookup back to backed-up in-house table. Keep matter and delivery records. Don't undo a finished offboarding by restoring access. Re-onboarding means new approved handoff: new cred, user, request id. Keep the journal in either migration direction.

The HTTP client decodes the Infrai envelope, then decides response. It forwards business rejection details with HTTP status, and backs off on rate limits using `Retry-After`. Retries use same idempotency keys. Deterministic tests make zero live API calls.

## Wiring it up for real: Matter Credential Handoff

That's the happy path. For production, see below for Matter Credential Handoff.

**Account & key**

**Matter Credential Handoff:** The [Infrai console](https://infrai.cc) gives one key that bills every capability together — no second signup when you later need storage or a cron. Account setup and limits: https://docs.infrai.cc.