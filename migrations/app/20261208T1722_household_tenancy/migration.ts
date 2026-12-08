#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/16df9b92f802a3747711da3b60f15d71841c22425e53684f7d752eef93d6e4e3/contract';
import startContract from '../../snapshots/16df9b92f802a3747711da3b60f15d71841c22425e53684f7d752eef93d6e4e3/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/bb0b05602491420ce733af658bca2121234f2b0dcaa3a2ce14055846f011967c/contract';
import endContract from '../../snapshots/bb0b05602491420ce733af658bca2121234f2b0dcaa3a2ce14055846f011967c/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  col,
  fn,
  lit,
  primaryKey,
} from '@prisma/orm-postgres/migration';
import postgres from '@prisma/orm-postgres/runtime';

const DEFAULT_HOUSEHOLD_ID = '00000000-0000-4000-8000-000000000001';
const DEFAULT_MEMBER_ID = '00000000-0000-4000-8000-000000000002';
const STUB_USER_ID = 'stub_24601';

const { sql: db, contract } = postgres<End>({ contractJson: endContract });

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropConstraint({
        schema: 'public',
        table: 'pantry_items',
        constraint: 'pantry_items_name_key',
      }),
      this.createTable({
        schema: 'public',
        table: 'household_members',
        columns: [
          col('createdAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-string@1' },
          }),
          col('createdBy', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('householdId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-string@1' },
          }),
          col('updatedBy', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'households',
        columns: [
          col('createdAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-string@1' },
          }),
          col('createdBy', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', {
            notNull: true,
            default: lit('My Household'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('updatedAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-string@1' },
          }),
          col('updatedBy', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.dataTransform(contract, 'seed-default-household', {
        run: [
          () =>
            db.public.households.insert([
              {
                id: DEFAULT_HOUSEHOLD_ID,
                name: 'My Household',
                createdBy: STUB_USER_ID,
                updatedBy: STUB_USER_ID,
              },
            ]),
          () =>
            db.public.household_members.insert([
              {
                id: DEFAULT_MEMBER_ID,
                householdId: DEFAULT_HOUSEHOLD_ID,
                userId: STUB_USER_ID,
                createdBy: STUB_USER_ID,
                updatedBy: STUB_USER_ID,
              },
            ]),
        ],
      }),
      this.addColumn({
        schema: 'public',
        table: 'pantry_items',
        column: col('createdBy', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.dataTransform(contract, 'backfill-pantry_items-createdBy', {
        check: () =>
          db.public.pantry_items
            .select('id')
            .where((f, fns) => fns.eq(f.createdBy, null))
            .limit(1),
        run: () =>
          db.public.pantry_items
            .update({ createdBy: STUB_USER_ID })
            .where((f, fns) => fns.eq(f.createdBy, null)),
      }),
      this.setNotNull({ schema: 'public', table: 'pantry_items', column: 'createdBy' }),
      this.addColumn({
        schema: 'public',
        table: 'pantry_items',
        column: col('householdId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.dataTransform(contract, 'backfill-pantry_items-householdId', {
        check: () =>
          db.public.pantry_items
            .select('id')
            .where((f, fns) => fns.eq(f.householdId, null))
            .limit(1),
        run: () =>
          db.public.pantry_items
            .update({ householdId: DEFAULT_HOUSEHOLD_ID })
            .where((f, fns) => fns.eq(f.householdId, null)),
      }),
      this.setNotNull({ schema: 'public', table: 'pantry_items', column: 'householdId' }),
      this.addColumn({
        schema: 'public',
        table: 'pantry_items',
        column: col('updatedBy', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.dataTransform(contract, 'backfill-pantry_items-updatedBy', {
        check: () =>
          db.public.pantry_items
            .select('id')
            .where((f, fns) => fns.eq(f.updatedBy, null))
            .limit(1),
        run: () =>
          db.public.pantry_items
            .update({ updatedBy: STUB_USER_ID })
            .where((f, fns) => fns.eq(f.updatedBy, null)),
      }),
      this.setNotNull({ schema: 'public', table: 'pantry_items', column: 'updatedBy' }),
      this.addUnique({
        schema: 'public',
        table: 'household_members',
        constraint: 'household_members_householdId_userId_key',
        columns: ['householdId', 'userId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'pantry_items',
        constraint: 'pantry_items_householdId_name_key',
        columns: ['householdId', 'name'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'household_members',
        index: 'household_members_householdId_idx_fb33d798',
        columns: ['householdId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'household_members',
        index: 'household_members_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'pantry_items',
        index: 'pantry_items_householdId_idx_fb33d798',
        columns: ['householdId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'household_members',
        foreignKey: {
          name: 'household_members_householdId_fkey',
          columns: ['householdId'],
          references: { schema: 'public', table: 'households', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'pantry_items',
        foreignKey: {
          name: 'pantry_items_householdId_fkey',
          columns: ['householdId'],
          references: { schema: 'public', table: 'households', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
