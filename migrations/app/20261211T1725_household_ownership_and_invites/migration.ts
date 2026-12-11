#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/0c0756c599d97a1c2c3825c0f7715a38a62b8ef1b22723fd6e7ab954a6da31fe/contract';
import endContract from '../../snapshots/0c0756c599d97a1c2c3825c0f7715a38a62b8ef1b22723fd6e7ab954a6da31fe/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/9c4a222e0327fb12767600faa5b8649477430c4df9d0bffce4ef429ac9da3ee1/contract';
import startContract from '../../snapshots/9c4a222e0327fb12767600faa5b8649477430c4df9d0bffce4ef429ac9da3ee1/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  col,
  fn,
  primaryKey,
} from '@prisma/orm-postgres/migration';
import postgres from '@prisma/orm-postgres/runtime';

const { sql: db, contract } = postgres<End>({ contractJson: endContract });

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'household_invites',
        columns: [
          col('createdAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-string@1' },
          }),
          col('createdBy', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('expiresAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-string@1' },
          }),
          col('householdId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('householdName', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('updatedAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-string@1' },
          }),
          col('updatedBy', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'household_members',
        column: col('inviteId', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'households',
        column: col('ownerId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.dataTransform(contract, 'backfill-households-ownerId', {
        check: () =>
          db.public.households
            .select('id')
            .where((f, fns) => fns.eq(f.ownerId, null))
            .limit(1),
        run: () =>
          db.public.households
            .update((f) => ({ ownerId: f.createdBy }))
            .where((f, fns) => fns.eq(f.ownerId, null)),
      }),
      this.setNotNull({ schema: 'public', table: 'households', column: 'ownerId' }),
      this.createIndex({
        schema: 'public',
        table: 'household_invites',
        index: 'household_invites_householdId_idx_fb33d798',
        columns: ['householdId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'household_members',
        index: 'household_members_inviteId_idx_70e012c3',
        columns: ['inviteId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'household_invites',
        foreignKey: {
          name: 'household_invites_householdId_fkey',
          columns: ['householdId'],
          references: { schema: 'public', table: 'households', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'household_members',
        foreignKey: {
          name: 'household_members_inviteId_fkey',
          columns: ['inviteId'],
          references: { schema: 'public', table: 'household_invites', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'household_invites' }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'household_invites',
        policy: {
          naming: { kind: 'wire', prefix: 'household_invite_owner_insert', hash: 'b45317a0' },
          tableName: 'household_invites',
          namespaceId: 'public',
          operation: 'insert',
          roles: [],
          withCheck:
            "\"createdBy\" = NULLIF(current_setting('app.user_id', true), '') AND \"updatedBy\" = current_setting('app.user_id', true) AND EXISTS (SELECT 1 FROM public.households h WHERE h.id = household_invites.\"householdId\" AND h.\"ownerId\" = NULLIF(current_setting('app.user_id', true), ''))",
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'household_invites',
        policy: {
          naming: { kind: 'wire', prefix: 'household_invite_owner_update', hash: 'c14fc3aa' },
          tableName: 'household_invites',
          namespaceId: 'public',
          operation: 'update',
          roles: [],
          using:
            'EXISTS (SELECT 1 FROM public.households h WHERE h.id = household_invites."householdId" AND h."ownerId" = NULLIF(current_setting(\'app.user_id\', true), \'\'))',
          withCheck:
            'EXISTS (SELECT 1 FROM public.households h WHERE h.id = household_invites."householdId" AND h."ownerId" = NULLIF(current_setting(\'app.user_id\', true), \'\'))',
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'household_invites',
        policy: {
          naming: { kind: 'wire', prefix: 'household_invite_public_select', hash: 'dbc82c49' },
          tableName: 'household_invites',
          namespaceId: 'public',
          operation: 'select',
          roles: [],
          using: 'true',
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'household_members',
        policy: {
          naming: { kind: 'wire', prefix: 'household_member_insert', hash: 'b06b2c65' },
          tableName: 'household_members',
          namespaceId: 'public',
          operation: 'insert',
          roles: [],
          withCheck:
            '"createdBy" = NULLIF(current_setting(\'app.user_id\', true), \'\') AND "updatedBy" = current_setting(\'app.user_id\', true) AND (EXISTS (SELECT 1 FROM public.households h WHERE h.id = household_members."householdId" AND h."ownerId" = NULLIF(current_setting(\'app.user_id\', true), \'\')) OR ("userId" = NULLIF(current_setting(\'app.user_id\', true), \'\') AND "inviteId" IS NOT NULL AND EXISTS (SELECT 1 FROM public.household_invites hi WHERE hi.id = household_members."inviteId" AND hi."householdId" = household_members."householdId" AND hi."expiresAt" > now())))',
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'household_members',
        policy: {
          naming: {
            kind: 'wire',
            prefix: 'household_member_own_or_owner_delete',
            hash: 'd176ef6a',
          },
          tableName: 'household_members',
          namespaceId: 'public',
          operation: 'delete',
          roles: [],
          using:
            "\"userId\" = NULLIF(current_setting('app.user_id', true), '') OR EXISTS (SELECT 1 FROM public.households h WHERE h.id = household_members.\"householdId\" AND h.\"ownerId\" = NULLIF(current_setting('app.user_id', true), ''))",
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'household_members',
        policy: {
          naming: {
            kind: 'wire',
            prefix: 'household_member_own_or_owner_select',
            hash: '8054e5f1',
          },
          tableName: 'household_members',
          namespaceId: 'public',
          operation: 'select',
          roles: [],
          using:
            "\"userId\" = NULLIF(current_setting('app.user_id', true), '') OR EXISTS (SELECT 1 FROM public.households h WHERE h.id = household_members.\"householdId\" AND h.\"ownerId\" = NULLIF(current_setting('app.user_id', true), ''))",
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'household_members',
        policy: {
          naming: { kind: 'wire', prefix: 'household_member_owner_update', hash: '7954c606' },
          tableName: 'household_members',
          namespaceId: 'public',
          operation: 'update',
          roles: [],
          using:
            'EXISTS (SELECT 1 FROM public.households h WHERE h.id = household_members."householdId" AND h."ownerId" = NULLIF(current_setting(\'app.user_id\', true), \'\'))',
          withCheck:
            'EXISTS (SELECT 1 FROM public.households h WHERE h.id = household_members."householdId" AND h."ownerId" = NULLIF(current_setting(\'app.user_id\', true), \'\'))',
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'households',
        policy: {
          naming: { kind: 'wire', prefix: 'household_authenticated_insert', hash: '7424f11e' },
          tableName: 'households',
          namespaceId: 'public',
          operation: 'insert',
          roles: [],
          withCheck:
            "NULLIF(current_setting('app.user_id', true), '') IS NOT NULL AND \"createdBy\" = current_setting('app.user_id', true) AND \"updatedBy\" = current_setting('app.user_id', true) AND \"ownerId\" = current_setting('app.user_id', true)",
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'households',
        policy: {
          naming: { kind: 'wire', prefix: 'household_member_select', hash: '05abef5c' },
          tableName: 'households',
          namespaceId: 'public',
          operation: 'select',
          roles: [],
          using:
            "\"ownerId\" = NULLIF(current_setting('app.user_id', true), '') OR EXISTS (SELECT 1 FROM public.household_members hm WHERE hm.\"householdId\" = households.id AND hm.\"userId\" = NULLIF(current_setting('app.user_id', true), ''))",
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'households',
        policy: {
          naming: { kind: 'wire', prefix: 'household_owner_delete', hash: '334311c6' },
          tableName: 'households',
          namespaceId: 'public',
          operation: 'delete',
          roles: [],
          using: "\"ownerId\" = NULLIF(current_setting('app.user_id', true), '')",
          permissive: true,
        },
      }),
      this.dropRlsPolicy({
        schema: 'public',
        table: 'household_members',
        policy: 'household_member_own_select_c2e6f4bf',
      }),
      this.dropRlsPolicy({
        schema: 'public',
        table: 'household_members',
        policy: 'household_member_self_insert_f35208b9',
      }),
      this.dropRlsPolicy({
        schema: 'public',
        table: 'households',
        policy: 'household_authenticated_insert_74f62896',
      }),
      this.dropRlsPolicy({
        schema: 'public',
        table: 'households',
        policy: 'household_member_select_b3a5f0e4',
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
