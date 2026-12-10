#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/bb0b05602491420ce733af658bca2121234f2b0dcaa3a2ce14055846f011967c/contract';
import startContract from '../../snapshots/bb0b05602491420ce733af658bca2121234f2b0dcaa3a2ce14055846f011967c/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/ffe5f71616ebe57cdfd1d72268771a402b9241f72b817025aedb69c74efe47b6/contract';
import endContract from '../../snapshots/ffe5f71616ebe57cdfd1d72268771a402b9241f72b817025aedb69c74efe47b6/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.enableRowLevelSecurity({ schema: 'public', table: 'household_members' }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'households' }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'pantry_items' }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'household_members',
        policy: {
          naming: { kind: 'wire', prefix: 'household_member_own_select', hash: 'c2e6f4bf' },
          tableName: 'household_members',
          namespaceId: 'public',
          operation: 'select',
          roles: [],
          using: "\"userId\" = NULLIF(current_setting('app.user_id', true), '')",
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'household_members',
        policy: {
          naming: { kind: 'wire', prefix: 'household_member_self_insert', hash: '96565cc7' },
          tableName: 'household_members',
          namespaceId: 'public',
          operation: 'insert',
          roles: [],
          withCheck:
            "\"userId\" = NULLIF(current_setting('app.user_id', true), '') AND \"createdBy\" = current_setting('app.user_id', true) AND \"updatedBy\" = current_setting('app.user_id', true)",
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'households',
        policy: {
          naming: { kind: 'wire', prefix: 'household_authenticated_insert', hash: '74f62896' },
          tableName: 'households',
          namespaceId: 'public',
          operation: 'insert',
          roles: [],
          withCheck:
            "NULLIF(current_setting('app.user_id', true), '') IS NOT NULL AND \"createdBy\" = current_setting('app.user_id', true) AND \"updatedBy\" = current_setting('app.user_id', true)",
          permissive: true,
        },
      }),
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
        table: 'pantry_items',
        policy: {
          naming: { kind: 'wire', prefix: 'pantry_item_household_member_all', hash: '6e4a8ddc' },
          tableName: 'pantry_items',
          namespaceId: 'public',
          operation: 'all',
          roles: [],
          using:
            "EXISTS (SELECT 1 FROM public.household_members hm WHERE hm.\"householdId\" = pantry_items.\"householdId\" AND hm.\"userId\" = NULLIF(current_setting('app.user_id', true), '')) AND (NULLIF(current_setting('app.household_id', true), '') IS NULL OR pantry_items.\"householdId\" = current_setting('app.household_id', true))",
          withCheck:
            "EXISTS (SELECT 1 FROM public.household_members hm WHERE hm.\"householdId\" = pantry_items.\"householdId\" AND hm.\"userId\" = NULLIF(current_setting('app.user_id', true), '')) AND (NULLIF(current_setting('app.household_id', true), '') IS NULL OR pantry_items.\"householdId\" = current_setting('app.household_id', true))",
          permissive: true,
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
