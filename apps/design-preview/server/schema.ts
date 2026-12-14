import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const documents = sqliteTable('documents', {
  owner: text('owner').notNull(),
  kind: text('kind').notNull(),
  revision: integer('revision').notNull(),
  data: text('data').notNull(),
  updated: integer('updated').notNull(),
}, table => [primaryKey({ columns: [table.owner, table.kind] })]);

export const images = sqliteTable('images', {
  owner: text('owner').notNull(),
  hash: text('hash').notNull(),
  objectKey: text('object_key').notNull().default(''),
  bytes: integer('bytes').notNull(),
  created: integer('created').notNull(),
}, table => [primaryKey({ columns: [table.owner, table.hash] })]);
