#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/d4357838475bbd3c4f8696c0ffbd59c2a2d752f38bd947795e21c3da6775cdbb/contract';
import endContract from '../../snapshots/d4357838475bbd3c4f8696c0ffbd59c2a2d752f38bd947795e21c3da6775cdbb/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/ffe5f71616ebe57cdfd1d72268771a402b9241f72b817025aedb69c74efe47b6/contract';
import startContract from '../../snapshots/ffe5f71616ebe57cdfd1d72268771a402b9241f72b817025aedb69c74efe47b6/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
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
      this.dropRlsPolicy({
        schema: 'public',
        table: 'household_members',
        policy: 'household_member_self_insert_96565cc7',
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
