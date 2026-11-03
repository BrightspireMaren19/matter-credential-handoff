const response = await fetch('http://127.0.0.1:3000/matter/next', {
  method: 'POST', headers: {'Content-Type': 'application/json'},
  body: JSON.stringify({tenant: 'shop-counsel', matter: 'supplier-terms',
    deadline: '2020-10-01T09:00:00Z', signedDocumentDeliveredAt: '2020-09-30T09:00:00Z'})
});
const result: unknown = await response.json();
if (!response.ok) throw new Error(JSON.stringify(result));
console.log(JSON.stringify(result));
export {};
