import { staticPriceList } from './static-price-list';
import { priceListContract } from './testing';

priceListContract('staticPriceList', (prices) => staticPriceList(prices));
