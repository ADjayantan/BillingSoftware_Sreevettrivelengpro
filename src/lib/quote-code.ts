/** Shared by the quote screen and the invoice conversion without loading Zod in the browser. */
export const quoteCode = (no: number): string => `Q${String(no).padStart(4, '0')}`;
