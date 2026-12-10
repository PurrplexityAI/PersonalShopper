#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/9a130817961425786239dc29837c13c0437fedeeb8a32cc8cf94f09deed0fa44/contract';
import endContract from '../../snapshots/9a130817961425786239dc29837c13c0437fedeeb8a32cc8cf94f09deed0fa44/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/d4357838475bbd3c4f8696c0ffbd59c2a2d752f38bd947795e21c3da6775cdbb/contract';
import startContract from '../../snapshots/d4357838475bbd3c4f8696c0ffbd59c2a2d752f38bd947795e21c3da6775cdbb/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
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
      this.dropRlsPolicy({
        schema: 'public',
        table: 'pantry_items',
        policy: 'pantry_item_household_member_all_6e4a8ddc',
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
