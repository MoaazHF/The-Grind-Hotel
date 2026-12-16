const PAGE_SIZE = 50;

/** find() options for one page. Pages start at 1. */
export const pageOptions = (page: number) => ({
  take: PAGE_SIZE,
  skip: PAGE_SIZE * (Math.max(page, 1) - 1),
});
