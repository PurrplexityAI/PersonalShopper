#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/7112bfb1416086a89b7d0168429a21938d0f1f7dd5750027394fe8f70cf2e68f/contract';
import endContract from '../../snapshots/7112bfb1416086a89b7d0168429a21938d0f1f7dd5750027394fe8f70cf2e68f/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/cc8c8c10ce0241bd5dfec44327fc47307a402281da187a2d1e701de181946b90/contract';
import startContract from '../../snapshots/cc8c8c10ce0241bd5dfec44327fc47307a402281da187a2d1e701de181946b90/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  fn,
  primaryKey,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'feature_usage',
        columns: [
          col('billingUserId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('consumingUserId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('cost', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('createdAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-string@1' },
          }),
          col('feature', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('householdId', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('plan', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'feature_usage_feature_check_eeb981bd',
            "\"feature\" IN ('image_recognition', 'auto_completion')",
          ),
          checkExpression('feature_usage_plan_check_1d8f09ee', '"plan" IN (\'subscriber\')'),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'subscriptions',
        columns: [
          col('createdAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-string@1' },
          }),
          col('currentPeriodEnd', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-string@1' },
          }),
          col('plan', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('stripeCustomerId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('stripeSubscriptionId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-string@1' },
          }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['userId']),
          checkExpression('subscriptions_plan_check_1d8f09ee', '"plan" IN (\'subscriber\')'),
        ],
      }),
      this.addUnique({
        schema: 'public',
        table: 'subscriptions',
        constraint: 'subscriptions_stripeCustomerId_key',
        columns: ['stripeCustomerId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'subscriptions',
        constraint: 'subscriptions_stripeSubscriptionId_key',
        columns: ['stripeSubscriptionId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'feature_usage',
        index: 'feature_usage_billingUserId_idx_d8662082',
        columns: ['billingUserId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'feature_usage',
        index: 'feature_usage_consumingUserId_idx_ccad5d6e',
        columns: ['consumingUserId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'feature_usage',
        index: 'feature_usage_householdId_idx_fb33d798',
        columns: ['householdId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'feature_usage',
        foreignKey: {
          name: 'feature_usage_householdId_fkey',
          columns: ['householdId'],
          references: { schema: 'public', table: 'households', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'feature_usage' }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'subscriptions' }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'feature_usage',
        policy: {
          naming: {
            kind: 'wire',
            prefix: 'feature_usage_billing_or_consumer_select',
            hash: '1b0fe64f',
          },
          tableName: 'feature_usage',
          namespaceId: 'public',
          operation: 'select',
          roles: [],
          using:
            "\"billingUserId\" = NULLIF(current_setting('app.user_id', true), '') OR \"consumingUserId\" = NULLIF(current_setting('app.user_id', true), '')",
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'feature_usage',
        policy: {
          naming: { kind: 'wire', prefix: 'feature_usage_consumer_insert', hash: '991016d9' },
          tableName: 'feature_usage',
          namespaceId: 'public',
          operation: 'insert',
          roles: [],
          withCheck:
            '"consumingUserId" = NULLIF(current_setting(\'app.user_id\', true), \'\') AND (("householdId" IS NULL AND "billingUserId" = NULLIF(current_setting(\'app.user_id\', true), \'\')) OR ("householdId" IS NOT NULL AND EXISTS (SELECT 1 FROM public.households h JOIN public.household_members hm ON hm."householdId" = h.id WHERE h.id = feature_usage."householdId" AND h."ownerId" = feature_usage."billingUserId" AND hm."userId" = NULLIF(current_setting(\'app.user_id\', true), \'\'))))',
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'subscriptions',
        policy: {
          naming: {
            kind: 'wire',
            prefix: 'subscription_own_or_household_owner_free_insert',
            hash: '3a9e47f9',
          },
          tableName: 'subscriptions',
          namespaceId: 'public',
          operation: 'insert',
          roles: [],
          withCheck:
            'NULLIF(current_setting(\'app.user_id\', true), \'\') IS NOT NULL AND "plan" IS NULL AND ("userId" = NULLIF(current_setting(\'app.user_id\', true), \'\') OR EXISTS (SELECT 1 FROM public.households h JOIN public.household_members hm ON hm."householdId" = h.id WHERE h."ownerId" = subscriptions."userId" AND hm."userId" = NULLIF(current_setting(\'app.user_id\', true), \'\')))',
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'subscriptions',
        policy: {
          naming: {
            kind: 'wire',
            prefix: 'subscription_own_or_household_owner_select',
            hash: 'dcc7f9f8',
          },
          tableName: 'subscriptions',
          namespaceId: 'public',
          operation: 'select',
          roles: [],
          using:
            '"userId" = NULLIF(current_setting(\'app.user_id\', true), \'\') OR EXISTS (SELECT 1 FROM public.households h JOIN public.household_members hm ON hm."householdId" = h.id WHERE h."ownerId" = subscriptions."userId" AND hm."userId" = NULLIF(current_setting(\'app.user_id\', true), \'\'))',
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'subscriptions',
        policy: {
          naming: { kind: 'wire', prefix: 'subscription_own_update', hash: 'c07d6133' },
          tableName: 'subscriptions',
          namespaceId: 'public',
          operation: 'update',
          roles: [],
          using: "\"userId\" = NULLIF(current_setting('app.user_id', true), '')",
          withCheck: "\"userId\" = NULLIF(current_setting('app.user_id', true), '')",
          permissive: true,
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
