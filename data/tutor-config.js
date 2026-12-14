/* Lucca Academy — tutor configuration.
   One setting turns the tutor on: paste the Cloudflare Worker URL into
   `endpoint` and set `enabled: true`. Nothing is sent anywhere before that. */
window.LUCA_TUTOR_CONFIG = {
  enabled: false,
  provider: 'worker',   // 'worker' = Cloudflare Worker holding the key
  endpoint: '',         // e.g. 'https://luca-tutor.<account>.workers.dev'
  language: 'ar',
  maxHistory: 6,
};
