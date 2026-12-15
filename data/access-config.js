/* Lucca Academy — paid access settings.
   This is the only file to edit for prices and payment numbers.
   Nothing secret lives here: the code check happens in the Cloudflare Worker. */
window.LUCA_ACCESS_CONFIG = {
  // The Worker that checks codes. See worker-access/README.md.
  endpoint: 'https://lucca-access.lucca-academy.workers.dev',

  // Free for everyone: this whole unit, these lessons wherever they sit,
  // and the glossary (the glossary is not gated at all).
  freeUnit: 'A1',
  freeLessons: ['M1-0'],

  // What a code buys. seats = how many different devices may use one code.
  plans: {
    individual: { seats: 1, price: 'PLACEHOLDER_PRICE_INDIVIDUAL' },
    cafe: { seats: 5, price: 'PLACEHOLDER_PRICE_CAFE' }
  },
  currency: 'ج.م',

  // Where the money goes. Replace each PLACEHOLDER with the real value.
  pay: {
    instapay: 'PLACEHOLDER_INSTAPAY_NUMBER',
    vodafone: 'PLACEHOLDER_VODAFONE_CASH_NUMBER',
    whatsapp: 'PLACEHOLDER_WHATSAPP_NUMBER'
  }
};
