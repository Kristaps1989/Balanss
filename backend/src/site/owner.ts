import type { Lang } from '../../../shared/i18n';

/**
 * Who publishes ZestWell (the GDPR data controller). Shown on the privacy policy, terms and footer.
 * The company is being registered: once the Enterprise Register (Uzņēmumu reģistrs) entry exists,
 * fill in the legal form in `company` (e.g. 'SIA "Zestwell"'), `regNo` and `address`. Until then the
 * pages say "reģistrācija procesā" / "registration in progress" and leave the number and address out.
 */
export const OWNER: { company: string; regNo: string | null; address: string | null; email: string } = {
  company: 'Zestwell',
  regNo: null,
  address: null,
  /** Real inbox for support and privacy requests (Cloudflare Email Routing → own mailbox). */
  email: 'support@zestwell.app',
};

/** "Zestwell, reģ. nr. …, address" or "Zestwell (reģistrācija procesā)"; in English "reg. no." / "(registration in progress)". */
export function ownerLine(lang: Lang): string {
  if (lang === 'lv') {
    if (!OWNER.regNo) return `${OWNER.company} (reģistrācija procesā)`;
    return [OWNER.company, `reģ. nr. ${OWNER.regNo}`, OWNER.address].filter(Boolean).join(', ');
  }
  if (!OWNER.regNo) return `${OWNER.company} (registration in progress)`;
  return [OWNER.company, `reg. no. ${OWNER.regNo}`, OWNER.address].filter(Boolean).join(', ');
}

/** Date the current privacy policy and terms take effect (shown on both pages), written out per language. */
export const POLICY_DATE: Record<Lang, string> = {
  en: '11 November 2026',
  lv: '2026. gada 11. novembris',
};
