#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/73481e1082b7d553fa38147bd64819ed6b28964936eee9c13958a334e3675beb/contract';
import startContract from '../../snapshots/73481e1082b7d553fa38147bd64819ed6b28964936eee9c13958a334e3675beb/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/7ccf273233bf983744070bb5782d5a32fffa422307adb93f5b1a5a074610cfd3/contract';
import endContract from '../../snapshots/7ccf273233bf983744070bb5782d5a32fffa422307adb93f5b1a5a074610cfd3/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'onboarding_completions',
        columns: [
          col('completedAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-string@1' },
          }),
          col('createdBy', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('householdId', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('scope', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('screenId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('userId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addUnique({
        schema: 'public',
        table: 'onboarding_completions',
        constraint: 'onboarding_completions_userId_screenId_key',
        columns: ['userId', 'screenId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'onboarding_completions',
        constraint: 'onboarding_completions_householdId_screenId_key',
        columns: ['householdId', 'screenId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'onboarding_completions',
        index: 'onboarding_completions_householdId_idx_fb33d798',
        columns: ['householdId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'onboarding_completions',
        index: 'onboarding_completions_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'onboarding_completions',
        foreignKey: {
          name: 'onboarding_completions_householdId_fkey',
          columns: ['householdId'],
          references: { schema: 'public', table: 'households', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'onboarding_completions' }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'onboarding_completions',
        policy: {
          naming: { kind: 'wire', prefix: 'onboarding_completion_insert', hash: '9525d8d9' },
          tableName: 'onboarding_completions',
          namespaceId: 'public',
          operation: 'insert',
          roles: [],
          withCheck:
            '"createdBy" = NULLIF(current_setting(\'app.user_id\', true), \'\') AND (("scope" = \'user\' AND "userId" = NULLIF(current_setting(\'app.user_id\', true), \'\') AND "householdId" IS NULL) OR ("scope" = \'household\' AND "userId" IS NULL AND "householdId" IS NOT NULL AND EXISTS (SELECT 1 FROM public.household_members hm WHERE hm."householdId" = onboarding_completions."householdId" AND hm."userId" = NULLIF(current_setting(\'app.user_id\', true), \'\'))))',
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'onboarding_completions',
        policy: {
          naming: { kind: 'wire', prefix: 'onboarding_completion_select', hash: '4d10db88' },
          tableName: 'onboarding_completions',
          namespaceId: 'public',
          operation: 'select',
          roles: [],
          using:
            '("scope" = \'user\' AND "userId" = NULLIF(current_setting(\'app.user_id\', true), \'\')) OR ("scope" = \'household\' AND "householdId" IS NOT NULL AND EXISTS (SELECT 1 FROM public.household_members hm WHERE hm."householdId" = onboarding_completions."householdId" AND hm."userId" = NULLIF(current_setting(\'app.user_id\', true), \'\')))',
          permissive: true,
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
