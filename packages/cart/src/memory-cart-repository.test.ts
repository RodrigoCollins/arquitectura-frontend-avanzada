import { memoryCartRepository } from './memory-cart-repository';
import { cartRepositoryContract } from './testing';

cartRepositoryContract('memoryCartRepository', () => memoryCartRepository());
