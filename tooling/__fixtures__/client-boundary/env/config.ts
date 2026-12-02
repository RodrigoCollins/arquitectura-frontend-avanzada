// process.env.IN_A_COMMENT is not a read.
// @ts-expect-error: the repository reads with brackets, but most code writes dots; both count.
export const apiKey = process.env.API_KEY;
export const database = process.env['DATABASE_URL'];
export const publicToo = process.env['NEXT_PUBLIC_FLAG'];
const { SESSION_SECRET } = process.env;
export const all = { SESSION_SECRET };
