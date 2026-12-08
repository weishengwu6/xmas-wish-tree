// Public browser configuration. Never place secret/service-role keys here.
export const config = Object.freeze({
  url: 'https://goargvudunptbdesqqyi.supabase.co',
  publishableKey: 'sb_publishable_HcLQh6N_4AZ9rpxS2oPxGQ_QWAdaptX',
  turnstileSiteKey: '0x4AAAAAAGkbbGlY_en5aTPj', // Public key; configure its secret only in Supabase Auth.
  verificationUrl: '', // Production: isolated HTTPS verification host; never the app origin.
});
