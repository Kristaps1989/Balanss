import { and, eq, ne } from 'drizzle-orm';

import { langFromHeader, type Lang } from '../../../shared/i18n';
import type { Db } from '../db/client';
import { users } from '../db/schema';

/**
 * The language the server writes in for a user (tips, questions, summaries, recipes,
 * reminders) is the language of their app, sent as `Accept-Language` on every request.
 * A request without the header comes from an app version before English existed, which
 * is Latvian only — so the stored value (default 'lv') is left alone.
 *
 * Returns the new language when it changed, else null. The caller then drops the copy
 * that was generated in the old language (see `clearGeneratedCopy` in services/copy.ts).
 */
export async function syncLang(db: Db, userId: string, header: string | undefined): Promise<Lang | null> {
  const lang = langFromHeader(header);
  if (!lang) return null;
  const changed = await db
    .update(users)
    .set({ lang })
    .where(and(eq(users.id, userId), ne(users.lang, lang)))
    .returning({ id: users.id });
  return changed.length ? lang : null;
}
