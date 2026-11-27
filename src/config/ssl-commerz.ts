import { appConfig } from "./app-config";

export const sslCommerzConfig = (type: 'live' | 'sandbox' = 'sandbox') => {
  return {
    live: {
      store_id: process.env.SSLCOMMERZ_LIVE_STORE_ID || '',
      store_password: process.env.SSLCOMMERZ_LIVE_STORE_PASSWORD || '',
      ssl_url: 'https://securepay.sslcommerz.com',
      isLive: true,
      validationApiUrl: `https://securepay.sslcommerz.com/validator/api/validationserverAPI.php`,
    },
    sandbox: {
      store_id: appConfig.sslCommerz.storeId || '',
      store_password: appConfig.sslCommerz.storePassword || '',
      ssl_url: appConfig.sslCommerz.apiUrl,
      validationApiUrl: `https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php`,
      isLive: false,
    },
  }[type];
};
