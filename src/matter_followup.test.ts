import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matterBody, nextAction} from './matter_followup.ts';

test('delivery takes priority, then an elapsed deadline needs follow-up', () => {
  const intake = matterBody.parse({tenant: 'shop-counsel', matter: 'supplier-terms', deadline: '2026-10-01T09:00:00Z'});
  const now = new Date('2026-10-02T09:00:00Z');
  assert.equal(nextAction(intake, now), 'deliver-signed-document');
  assert.equal(nextAction({...intake, signedDocumentDeliveredAt: '2026-09-30T09:00:00Z'}, now), 'follow-up-deadline');
  assert.equal(nextAction({...intake, signedDocumentDeliveredAt: '2026-09-30T09:00:00Z'}, new Date('2026-09-30T10:00:00Z')), 'await-deadline');
  assert.equal(matterBody.safeParse({...intake, deadline: 'tomorrow'}).success, false);
});
