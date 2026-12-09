import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const receipts = sqliteTable('receipts', {
  id: text('id').primaryKey(),
  owner: text('owner').notNull(),
  bill: text('bill').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  version: integer('version').notNull(),
}, table => [index('receipts_owner_updated').on(table.owner, table.updatedAt)]);
