/* Lucca Academy — tutor configuration.
   The model runs behind a Cloudflare Worker that holds the key.
   `endpoint` is the only thing that connects the page to it. */
window.LUCA_TUTOR_CONFIG = {
  enabled: true,
  provider: 'worker',
  endpoint: 'https://lucca-tutor.lucca-academy.workers.dev',
  language: 'ar',
  maxHistory: 6,
};
