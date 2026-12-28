import { tr } from './lang';

/** Pages on zestwell.app, in the app's language. */
export const termsUrl = () => process.env.EXPO_PUBLIC_TERMS_URL ?? tr('https://zestwell.app/terms', 'https://zestwell.app/noteikumi');
export const privacyUrl = () => process.env.EXPO_PUBLIC_PRIVACY_URL ?? tr('https://zestwell.app/privacy', 'https://zestwell.app/privatums');
export const supportUrl = () => tr('https://zestwell.app/support', 'https://zestwell.app/atbalsts');
