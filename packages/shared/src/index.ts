/**
 * Pure, framework-free rules shared by the web app, the Express API and the
 * Python service (which mirrors this contract). Nothing here touches the
 * network, the database or the browser.
 */
export {
  MONEY_SCALE,
  MoneyError,
  addMoney,
  compareMoney,
  formatMoney,
  isPositive,
  isZero,
  money,
  parseCurrency,
  subtractMoney,
  sumMoney,
} from './money.js';
export type { CurrencyCode, Money, MoneyErrorCode } from './money.js';
