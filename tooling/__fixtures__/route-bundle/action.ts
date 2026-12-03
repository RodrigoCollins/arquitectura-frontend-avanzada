'use server';

const SECRET = 'SERVER_ONLY_MARKER';

export async function save(form: FormData) {
  return `${SECRET}:${String(form.get('id'))}`;
}

export const remove = async (id: string) => `${SECRET}:${id}`;
