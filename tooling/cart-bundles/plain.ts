import { cartCommands, memoryCartRepository } from '@afa/cart';

/** The plain composition: a function that takes its ports. */
const commands = cartCommands({ carts: memoryCartRepository() });

export const add = (id: string, sku: string, quantity: number) => commands.add(id, sku, quantity);
