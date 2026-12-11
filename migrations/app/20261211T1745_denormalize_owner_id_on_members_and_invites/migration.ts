#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/0c0756c599d97a1c2c3825c0f7715a38a62b8ef1b22723fd6e7ab954a6da31fe/contract';
import startContract from '../../snapshots/0c0756c599d97a1c2c3825c0f7715a38a62b8ef1b22723fd6e7ab954a6da31fe/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/73481e1082b7d553fa38147bd64819ed6b28964936eee9c13958a334e3675beb/contract';
import endContract from '../../snapshots/73481e1082b7d553fa38147bd64819ed6b28964936eee9c13958a334e3675beb/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, rawSql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'household_invites',
        column: col('ownerId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      rawSql({
        id: 'data_migration.backfill-household_invites-ownerId',
        label: 'Backfill "household_invites"."ownerId" from "households"."ownerId"',
        operationClass: 'data',
        target: {
          id: 'postgres',
          details: { schema: 'public', objectType: 'table', name: 'household_invites' },
        },
        precheck: [
          {
            description: 'ensure column "ownerId" exists on "household_invites"',
            sql: `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'household_invites' AND column_name = 'ownerId') AS "result"`,
          },
        ],
        execute: [
          {
            description: 'backfill household_invites.ownerId from households.ownerId',
            sql: 'UPDATE "public"."household_invites" hi SET "ownerId" = h."ownerId" FROM "public"."households" h WHERE hi."householdId" = h."id" AND hi."ownerId" IS NULL',
          },
        ],
        postcheck: [
          {
            description: 'verify no null ownerId remains on household_invites',
            sql: 'SELECT NOT EXISTS (SELECT 1 FROM "public"."household_invites" WHERE "ownerId" IS NULL) AS "result"',
          },
        ],
      }),
      this.setNotNull({ schema: 'public', table: 'household_invites', column: 'ownerId' }),
      this.addColumn({
        schema: 'public',
        table: 'household_members',
        column: col('ownerId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      rawSql({
        id: 'data_migration.backfill-household_members-ownerId',
        label: 'Backfill "household_members"."ownerId" from "households"."ownerId"',
        operationClass: 'data',
        target: {
          id: 'postgres',
          details: { schema: 'public', objectType: 'table', name: 'household_members' },
        },
        precheck: [
          {
            description: 'ensure column "ownerId" exists on "household_members"',
            sql: `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'household_members' AND column_name = 'ownerId') AS "result"`,
          },
        ],
        execute: [
          {
            description: 'backfill household_members.ownerId from households.ownerId',
            sql: 'UPDATE "public"."household_members" hm SET "ownerId" = h."ownerId" FROM "public"."households" h WHERE hm."householdId" = h."id" AND hm."ownerId" IS NULL',
          },
        ],
        postcheck: [
          {
            description: 'verify no null ownerId remains on household_members',
            sql: 'SELECT NOT EXISTS (SELECT 1 FROM "public"."household_members" WHERE "ownerId" IS NULL) AS "result"',
          },
        ],
      }),
      this.setNotNull({ schema: 'public', table: 'household_members', column: 'ownerId' }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'household_invites',
        policy: {
          naming: { kind: 'wire', prefix: 'household_invite_owner_insert', hash: '8a15c663' },
          tableName: 'household_invites',
          namespaceId: 'public',
          operation: 'insert',
          roles: [],
          withCheck:
            "\"createdBy\" = NULLIF(current_setting('app.user_id', true), '') AND \"updatedBy\" = current_setting('app.user_id', true) AND \"ownerId\" = current_setting('app.user_id', true) AND EXISTS (SELECT 1 FROM public.households h WHERE h.id = household_invites.\"householdId\" AND h.\"ownerId\" = NULLIF(current_setting('app.user_id', true), ''))",
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'household_members',
        policy: {
          naming: { kind: 'wire', prefix: 'household_member_insert', hash: '9b235414' },
          tableName: 'household_members',
          namespaceId: 'public',
          operation: 'insert',
          roles: [],
          withCheck:
            '"createdBy" = NULLIF(current_setting(\'app.user_id\', true), \'\') AND "updatedBy" = current_setting(\'app.user_id\', true) AND (("ownerId" = NULLIF(current_setting(\'app.user_id\', true), \'\') AND EXISTS (SELECT 1 FROM public.households h WHERE h.id = household_members."householdId" AND h."ownerId" = NULLIF(current_setting(\'app.user_id\', true), \'\'))) OR ("userId" = NULLIF(current_setting(\'app.user_id\', true), \'\') AND "inviteId" IS NOT NULL AND EXISTS (SELECT 1 FROM public.household_invites hi WHERE hi.id = household_members."inviteId" AND hi."householdId" = household_members."householdId" AND hi."ownerId" = household_members."ownerId" AND hi."expiresAt" > now())))',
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
            hash: 'f0009a5a',
          },
          tableName: 'household_members',
          namespaceId: 'public',
          operation: 'delete',
          roles: [],
          using:
            "\"userId\" = NULLIF(current_setting('app.user_id', true), '') OR \"ownerId\" = NULLIF(current_setting('app.user_id', true), '')",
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
            hash: 'ea7bbc8a',
          },
          tableName: 'household_members',
          namespaceId: 'public',
          operation: 'select',
          roles: [],
          using:
            "\"userId\" = NULLIF(current_setting('app.user_id', true), '') OR \"ownerId\" = NULLIF(current_setting('app.user_id', true), '')",
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'household_members',
        policy: {
          naming: { kind: 'wire', prefix: 'household_member_owner_update', hash: 'fee212b2' },
          tableName: 'household_members',
          namespaceId: 'public',
          operation: 'update',
          roles: [],
          using: "\"ownerId\" = NULLIF(current_setting('app.user_id', true), '')",
          withCheck: '"ownerId" IS NOT NULL',
          permissive: true,
        },
      }),
      this.dropRlsPolicy({
        schema: 'public',
        table: 'household_invites',
        policy: 'household_invite_owner_insert_b45317a0',
      }),
      this.dropRlsPolicy({
        schema: 'public',
        table: 'household_members',
        policy: 'household_member_insert_b06b2c65',
      }),
      this.dropRlsPolicy({
        schema: 'public',
        table: 'household_members',
        policy: 'household_member_own_or_owner_delete_d176ef6a',
      }),
      this.dropRlsPolicy({
        schema: 'public',
        table: 'household_members',
        policy: 'household_member_own_or_owner_select_8054e5f1',
      }),
      this.dropRlsPolicy({
        schema: 'public',
        table: 'household_members',
        policy: 'household_member_owner_update_7954c606',
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
