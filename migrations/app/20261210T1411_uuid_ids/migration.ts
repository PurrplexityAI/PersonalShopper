#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/8149f69b1fc865461c49bbbd1cc871ad7d6a18f73ff7fa94b6b64f90764dfc58/contract';
import startContract from '../../snapshots/8149f69b1fc865461c49bbbd1cc871ad7d6a18f73ff7fa94b6b64f90764dfc58/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/9c4a222e0327fb12767600faa5b8649477430c4df9d0bffce4ef429ac9da3ee1/contract';
import endContract from '../../snapshots/9c4a222e0327fb12767600faa5b8649477430c4df9d0bffce4ef429ac9da3ee1/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      // Drop RLS policies that reference id / householdId before altering column types
      this.dropRlsPolicy({
        schema: 'public',
        table: 'pantry_items',
        policy: 'pantry_item_household_member_all_32351117',
      }),
      this.dropRlsPolicy({
        schema: 'public',
        table: 'household_members',
        policy: 'household_member_self_insert_f35208b9',
      }),
      this.dropRlsPolicy({
        schema: 'public',
        table: 'households',
        policy: 'household_member_select_b3a5f0e4',
      }),
      this.dropRlsPolicy({
        schema: 'public',
        table: 'households',
        policy: 'household_member_update_bcf5d5ba',
      }),

      // Drop foreign keys referencing households(id) before altering column types
      this.dropConstraint({
        schema: 'public',
        table: 'household_members',
        constraint: 'household_members_householdId_fkey',
        kind: 'foreignKey',
      }),
      this.dropConstraint({
        schema: 'public',
        table: 'pantry_items',
        constraint: 'pantry_items_householdId_fkey',
        kind: 'foreignKey',
      }),

      // Alter id and householdId columns from text to uuid
      this.alterColumnType({
        schema: 'public',
        table: 'household_members',
        column: 'householdId',
        options: {
          qualifiedTargetType: 'uuid',
          formatTypeExpected: 'uuid',
          rawTargetTypeForLabel: 'uuid',
        },
      }),
      this.alterColumnType({
        schema: 'public',
        table: 'household_members',
        column: 'id',
        options: {
          qualifiedTargetType: 'uuid',
          formatTypeExpected: 'uuid',
          rawTargetTypeForLabel: 'uuid',
        },
      }),
      this.alterColumnType({
        schema: 'public',
        table: 'households',
        column: 'id',
        options: {
          qualifiedTargetType: 'uuid',
          formatTypeExpected: 'uuid',
          rawTargetTypeForLabel: 'uuid',
        },
      }),
      this.alterColumnType({
        schema: 'public',
        table: 'pantry_items',
        column: 'householdId',
        options: {
          qualifiedTargetType: 'uuid',
          formatTypeExpected: 'uuid',
          rawTargetTypeForLabel: 'uuid',
        },
      }),
      this.alterColumnType({
        schema: 'public',
        table: 'pantry_items',
        column: 'id',
        options: {
          qualifiedTargetType: 'uuid',
          formatTypeExpected: 'uuid',
          rawTargetTypeForLabel: 'uuid',
        },
      }),

      // Re-create foreign keys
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

      // Re-create RLS policies
      this.createRlsPolicy({
        schema: 'public',
        table: 'households',
        policy: {
          naming: { kind: 'wire', prefix: 'household_member_select', hash: 'b3a5f0e4' },
          tableName: 'households',
          namespaceId: 'public',
          operation: 'select',
          roles: [],
          using:
            'EXISTS (SELECT 1 FROM public.household_members hm WHERE hm."householdId" = households.id AND hm."userId" = NULLIF(current_setting(\'app.user_id\', true), \'\')) OR ("createdBy" = NULLIF(current_setting(\'app.user_id\', true), \'\') AND NOT EXISTS (SELECT 1 FROM public.household_members hm WHERE hm."householdId" = households.id))',
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'households',
        policy: {
          naming: { kind: 'wire', prefix: 'household_member_update', hash: 'bcf5d5ba' },
          tableName: 'households',
          namespaceId: 'public',
          operation: 'update',
          roles: [],
          using:
            'EXISTS (SELECT 1 FROM public.household_members hm WHERE hm."householdId" = households.id AND hm."userId" = NULLIF(current_setting(\'app.user_id\', true), \'\'))',
          withCheck:
            'EXISTS (SELECT 1 FROM public.household_members hm WHERE hm."householdId" = households.id AND hm."userId" = NULLIF(current_setting(\'app.user_id\', true), \'\'))',
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'household_members',
        policy: {
          naming: { kind: 'wire', prefix: 'household_member_self_insert', hash: 'f35208b9' },
          tableName: 'household_members',
          namespaceId: 'public',
          operation: 'insert',
          roles: [],
          withCheck:
            '"userId" = NULLIF(current_setting(\'app.user_id\', true), \'\') AND "createdBy" = current_setting(\'app.user_id\', true) AND "updatedBy" = current_setting(\'app.user_id\', true) AND EXISTS (SELECT 1 FROM public.households h WHERE h.id = household_members."householdId" AND h."createdBy" = current_setting(\'app.user_id\', true))',
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'pantry_items',
        policy: {
          naming: { kind: 'wire', prefix: 'pantry_item_household_member_all', hash: '32351117' },
          tableName: 'pantry_items',
          namespaceId: 'public',
          operation: 'all',
          roles: [],
          using:
            'EXISTS (SELECT 1 FROM public.household_members hm WHERE hm."householdId" = pantry_items."householdId" AND hm."userId" = NULLIF(current_setting(\'app.user_id\', true), \'\'))',
          withCheck:
            'EXISTS (SELECT 1 FROM public.household_members hm WHERE hm."householdId" = pantry_items."householdId" AND hm."userId" = NULLIF(current_setting(\'app.user_id\', true), \'\'))',
          permissive: true,
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
