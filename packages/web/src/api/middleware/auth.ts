import { ORPCError } from '@orpc/server';
import { base } from '../__core/app';
import { auth, ALLOWED_EMAIL } from '../auth';

export const authed = base.use(async ({ context, next }) => {
  const session = await auth.api.getSession({ headers: context.headers });
  if (!session || session.user.email.toLowerCase() !== ALLOWED_EMAIL) throw new ORPCError('UNAUTHORIZED');
  return next({ context: { user: session.user, session: session.session } });
});