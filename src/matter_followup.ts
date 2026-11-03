import {z} from 'zod';

export const matterBody = z.object({
  tenant: z.string().min(1), matter: z.string().min(1),
  deadline: z.string().datetime(),
  signedDocumentDeliveredAt: z.string().datetime().optional()
}).strict();

export function nextAction(input: z.infer<typeof matterBody>, now: Date) {
  if (!input.signedDocumentDeliveredAt) return 'deliver-signed-document';
  return Date.parse(input.deadline) <= now.getTime() ? 'follow-up-deadline' : 'await-deadline';
}
